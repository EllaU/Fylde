import type { Money, Order, OrderLine, Product } from "../types";

/** A single pen keeps the lower price if it's reordered within this many days. */
export const PRICE_LOCK_DAYS = 25;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * When the customer's most recent single-pen order was dispatched, or null if
 * they have never had one dispatched.
 */
export function lastSinglePenDispatch(
  orders: Order[],
  products: Product[],
): Date | null {
  const singlePenIds = new Set(
    products.filter((p) => p.singlePen).map((p) => p.id),
  );
  let latest: Date | null = null;
  for (const o of orders) {
    if (o.dispatchedAt === null) continue;
    if (!o.lines.some((l) => singlePenIds.has(l.productId))) continue;
    if (!latest || o.dispatchedAt > latest) latest = o.dispatchedAt;
  }
  return latest;
}

/**
 * Price-lock rule: the lock lasts exactly 25 days (25 x 24 hours) from the
 * moment the last single pen was dispatched. Ordering at any point before
 * that moment gets the lock price; at or after it, the standard price.
 */
export function isPriceLockActive(
  lastDispatch: Date | null,
  now: Date,
): boolean {
  if (!lastDispatch) return false;
  return now.getTime() - lastDispatch.getTime() < PRICE_LOCK_DAYS * DAY_MS;
}

/** The price a customer pays for one unit of `product` right now. */
export function unitPriceFor(product: Product, lockActive: boolean): Money {
  if (product.singlePen && lockActive && product.lockPrice) {
    return product.lockPrice;
  }
  return product.standardPrice;
}

/**
 * Prices the requested lines. The lock covers only the customer's NEXT single
 * pen, so at most one unit across the whole order gets the lock price; any
 * further pens are charged the standard price (on a separate line).
 */
export function priceLines(
  requested: { productId: number; quantity: number }[],
  products: Product[],
  lockActive: boolean,
): OrderLine[] {
  let lockAvailable = lockActive;
  const lines: OrderLine[] = [];
  for (const r of requested) {
    const product = products.find((p) => p.id === r.productId);
    if (!product) throw new Error(`Unknown product ${r.productId}`);
    const lockedPrice = unitPriceFor(product, lockAvailable);
    if (lockedPrice !== product.standardPrice) {
      lockAvailable = false;
      lines.push({ productId: product.id, quantity: 1, unitPrice: lockedPrice });
      if (r.quantity > 1) {
        lines.push({
          productId: product.id,
          quantity: r.quantity - 1,
          unitPrice: product.standardPrice,
        });
      }
      continue;
    }
    lines.push({
      productId: product.id,
      quantity: r.quantity,
      unitPrice: product.standardPrice,
    });
  }
  return lines;
}

const toPence = (m: Money): number => Math.round(Number(m) * 100);
const fromPence = (p: number): Money => (p / 100).toFixed(2);

export type Totals = {
  subtotal: Money;
  vat: Money;
  delivery: Money;
  total: Money;
};

/**
 * Order totals. All prices INCLUDE VAT (UK retail), so `vat` is the VAT
 * contained in the subtotal, for the invoice - it is not added on top.
 * total = subtotal + delivery. Every value is a string with 2 decimals.
 */
export function computeTotals(
  lines: OrderLine[],
  products: Product[],
  delivery: Money,
): Totals {
  // Work in integer pence so floats never drift and strings never concatenate.
  let subtotal = 0;
  let vat = 0;
  for (const line of lines) {
    const product = products.find((p) => p.id === line.productId);
    if (!product) throw new Error(`Unknown product ${line.productId}`);
    const lineTotal = toPence(line.unitPrice) * line.quantity;
    subtotal += lineTotal;
    // VAT already included in a VAT-inclusive price: gross * rate / (100 + rate)
    vat += Math.round((lineTotal * product.vatRate) / (100 + product.vatRate));
  }
  const deliveryPence = toPence(delivery);
  return {
    subtotal: fromPence(subtotal),
    vat: fromPence(vat),
    delivery: fromPence(deliveryPence),
    total: fromPence(subtotal + deliveryPence),
  };
}
