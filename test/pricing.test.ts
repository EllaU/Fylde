import { describe, expect, it } from "vitest";
import { db, resetDb } from "../src/db";
import {
  computeTotals,
  isPriceLockActive,
  lastSinglePenDispatch,
  priceLines,
} from "../src/lib/pricing";
import type { Order } from "../src/types";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-01-20T10:00:00Z");

describe("isPriceLockActive", () => {
  it("is off when there was no previous single pen", () => {
    expect(isPriceLockActive(null, now)).toBe(false);
  });
  it("is on 24 days after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 24 * DAY), now)).toBe(true);
  });
  it("is off 25 days and 1 hour after dispatch", () => {
    const dispatched = new Date(now.getTime() - 25 * DAY - 60 * 60 * 1000);
    expect(isPriceLockActive(dispatched, now)).toBe(false);
  });
  it("is off at exactly 25 days after dispatch", () => {
    expect(isPriceLockActive(new Date(now.getTime() - 25 * DAY), now)).toBe(false);
  });
  it("is on 24 days and 23 hours after dispatch", () => {
    const dispatched = new Date(now.getTime() - 25 * DAY + 60 * 60 * 1000);
    expect(isPriceLockActive(dispatched, now)).toBe(true);
  });
});

describe("lastSinglePenDispatch", () => {
  resetDb();
  const order = (id: number, dispatchedAt: Date | null, productId = 1): Order => ({
    id,
    userId: "u_alice",
    status: dispatchedAt ? "dispatched" : "paid",
    lines: [{ productId, quantity: 1, unitPrice: "149.00" }],
    subtotal: "149.00",
    vat: "0.00",
    delivery: "4.99",
    total: "153.99",
    createdAt: new Date(0),
    dispatchedAt,
    paymentId: "pay",
  });

  it("returns the most recent single-pen dispatch, not the first", () => {
    const older = new Date(now.getTime() - 40 * DAY);
    const newer = new Date(now.getTime() - 5 * DAY);
    expect(lastSinglePenDispatch([order(1, older), order(2, newer)], db.products)).toEqual(newer);
  });
  it("ignores undispatched orders and non-pen orders", () => {
    const pen = new Date(now.getTime() - 30 * DAY);
    const vitamins = new Date(now.getTime() - 2 * DAY);
    expect(
      lastSinglePenDispatch([order(1, pen), order(2, null), order(3, vitamins, 3)], db.products),
    ).toEqual(pen);
  });
});

describe("priceLines", () => {
  resetDb();

  it("gives the lock price to only one pen when ordering several", () => {
    expect(priceLines([{ productId: 1, quantity: 3 }], db.products, true)).toEqual([
      { productId: 1, quantity: 1, unitPrice: "109.00" },
      { productId: 1, quantity: 2, unitPrice: "149.00" },
    ]);
  });
  it("gives the lock price to only the first pen line", () => {
    expect(
      priceLines(
        [
          { productId: 3, quantity: 1 },
          { productId: 1, quantity: 1 },
          { productId: 2, quantity: 1 },
        ],
        db.products,
        true,
      ),
    ).toEqual([
      { productId: 3, quantity: 1, unitPrice: "12.00" },
      { productId: 1, quantity: 1, unitPrice: "109.00" },
      { productId: 2, quantity: 1, unitPrice: "199.00" },
    ]);
  });
  it("uses standard prices when the lock is not active", () => {
    expect(priceLines([{ productId: 1, quantity: 2 }], db.products, false)).toEqual([
      { productId: 1, quantity: 2, unitPrice: "149.00" },
    ]);
  });
});

describe("computeTotals", () => {
  resetDb();

  it("adds delivery to a zero-VAT order", () => {
    const t = computeTotals(
      [{ productId: 1, quantity: 1, unitPrice: "109.00" }],
      db.products,
      "4.99",
    );
    expect(t).toEqual({
      subtotal: "109.00",
      vat: "0.00",
      delivery: "4.99",
      total: "113.99",
    });
  });

  it("works out the VAT included in a 20% item", () => {
    const t = computeTotals(
      [{ productId: 3, quantity: 1, unitPrice: "12.00" }],
      db.products,
      "4.99",
    );
    expect(t.vat).toBe("2.00");
    expect(t.total).toBe("16.99");
  });

  it("totals a mixed-VAT basket to exact pennies", () => {
    const t = computeTotals(
      [
        { productId: 1, quantity: 1, unitPrice: "149.00" },
        { productId: 3, quantity: 2, unitPrice: "12.00" },
        { productId: 4, quantity: 3, unitPrice: "3.50" },
      ],
      db.products,
      "4.99",
    );
    // VAT inside 24.00 + 10.50 at 20% = 4.00 + 1.75
    expect(t).toEqual({
      subtotal: "183.50",
      vat: "5.75",
      delivery: "4.99",
      total: "188.49",
    });
  });
});
