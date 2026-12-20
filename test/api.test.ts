import { beforeEach, describe, expect, it } from "vitest";
import { app, WEBHOOK_SECRET } from "../src/app";
import { db, resetDb } from "../src/db";
import type { Order } from "../src/types";

beforeEach(() => resetDb());

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const get = (path: string, headers: Record<string, string> = {}) =>
  app.request(path, { headers });

const placeOrder = async (userId: string, lines = [{ productId: 1, quantity: 1 }]) => {
  const res = await post("/orders", { lines }, { "x-user-id": userId });
  return ((await res.json()) as { data: Order }).data;
};

const paidWebhook = (orderId: number, paymentId = `pay_${orderId}`) =>
  post(
    "/webhooks/payment",
    { orderId, paymentId, status: "paid" },
    { "x-webhook-secret": WEBHOOK_SECRET },
  );

const DAY = 24 * 60 * 60 * 1000;
const seedDispatchedPen = (userId: string, daysAgo: number) => {
  db.orders.push({
    id: db.nextOrderId++,
    userId,
    status: "dispatched",
    lines: [{ productId: 1, quantity: 1, unitPrice: "149.00" }],
    subtotal: "149.00",
    vat: "0.00",
    delivery: "4.99",
    total: "153.99",
    createdAt: new Date(Date.now() - (daysAgo + 2) * DAY),
    dispatchedAt: new Date(Date.now() - daysAgo * DAY),
    paymentId: "pay_old",
  });
};

const credit = (userId: string) => db.users.find((u) => u.id === userId)?.credit;

describe("API", () => {
  it("lists products", async () => {
    const res = await app.request("/products");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { data: unknown[] };
    expect(json.data.length).toBe(4);
  });

  it("refuses to place an order without a user", async () => {
    const res = await post("/orders", { lines: [{ productId: 1, quantity: 1 }] });
    expect(res.status).toBe(401);
  });

  it("places an order at the standard price for a first-time customer", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 1, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(201);
    const json = (await res.json()) as { data: { total: string; status: string } };
    expect(json.data.status).toBe("pending");
    expect(json.data.total).toBe("153.99");
  });

  it("rejects an unknown product", async () => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 999, quantity: 1 }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(400);
  });

  it.each([0, -1, 1.5])("rejects quantity %s", async (quantity) => {
    const res = await post(
      "/orders",
      { lines: [{ productId: 1, quantity }] },
      { "x-user-id": "u_alice" },
    );
    expect(res.status).toBe(400);
  });

  it("charges the lock price for a pen reordered within 25 days", async () => {
    seedDispatchedPen("u_alice", 10);
    expect((await placeOrder("u_alice")).total).toBe("113.99");
  });

  it("charges the standard price once the lock has expired", async () => {
    seedDispatchedPen("u_alice", 26);
    expect((await placeOrder("u_alice")).total).toBe("153.99");
  });

  it("locks only one pen when several are ordered", async () => {
    seedDispatchedPen("u_alice", 10);
    // 109 + 2 x 149 + 4.99
    expect((await placeOrder("u_alice", [{ productId: 1, quantity: 3 }])).total).toBe("411.99");
  });
});

describe("Order privacy", () => {
  it("lets a customer view their own order", async () => {
    const order = await placeOrder("u_bob");
    const res = await get(`/orders/${order.id}`, { "x-user-id": "u_bob" });
    expect(res.status).toBe(200);
  });

  it("hides another customer's order", async () => {
    const order = await placeOrder("u_alice");
    const res = await get(`/orders/${order.id}`, { "x-user-id": "u_bob" });
    expect(res.status).toBe(404);
  });
});

describe("Payment webhook", () => {
  it("credits the referrer once when the same webhook arrives twice", async () => {
    const order = await placeOrder("u_bob");
    expect((await paidWebhook(order.id)).status).toBe(200);
    expect((await paidWebhook(order.id)).status).toBe(200);
    expect(credit("u_alice")).toBe("5.00");
  });

  it("only rewards the referral on the friend's first paid order", async () => {
    const first = await placeOrder("u_bob");
    await paidWebhook(first.id);
    const second = await placeOrder("u_bob");
    await paidWebhook(second.id);
    expect(credit("u_alice")).toBe("5.00");
    expect(db.orders.find((o) => o.id === second.id)?.status).toBe("paid");
  });

  it("does not move a dispatched order back to paid on a late retry", async () => {
    const order = await placeOrder("u_alice");
    await paidWebhook(order.id);
    const stored = db.orders.find((o) => o.id === order.id)!;
    stored.status = "dispatched";
    await paidWebhook(order.id);
    expect(stored.status).toBe("dispatched");
  });
});
