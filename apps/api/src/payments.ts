import { createHmac, timingSafeEqual } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { actor, db, env, HttpError, production, requireValue } from "./core.js";
import { notify } from "./notifications.js";
import { transition } from "./commissions.js";

export const payments = Router();
const adminDisabled = () =>
  production || env.ENABLE_DEV_PAYMENT_SIMULATOR !== "true";
const paymentInclude = {
  order: true,
  quotation: { include: { request: true } },
};
async function payable(req: Request) {
  const user = await actor(req);
  const payment = requireValue(
    await db.payment.findFirst({
      where: {
        id: z.uuid().parse(req.params.id),
        OR: [
          { order: { userId: user.id } },
          { quotation: { request: { userId: user.id } } },
        ],
      },
      include: paymentInclude,
    }),
  );
  const state = payment.order?.status ?? payment.quotation?.request.status;
  const expected = {
    ORDER: "PENDING_PAYMENT",
    ADVANCE: "ADVANCE_DUE",
    BALANCE: "BALANCE_DUE",
  }[payment.stage];
  if (
    payment.paidAt ||
    state !== expected ||
    payment.providerOrder?.startsWith("cancelled:")
  )
    throw new HttpError(409, "Payment is unavailable at this stage");
  return payment;
}
payments.post("/payments/:id/start", async (req, res) => {
  const payment = await payable(req);
  if (!adminDisabled()) {
    if (payment.providerOrder)
      throw new HttpError(409, "A gateway payment session already exists");
    res.json({ simulated: true });
    return;
  }
  if (
    !env.RAZORPAY_KEY_ID ||
    !env.RAZORPAY_KEY_SECRET ||
    !env.RAZORPAY_WEBHOOK_SECRET
  )
    throw new HttpError(503, "Payment gateway is unavailable");
  const providerOrder = await db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id}::uuid FOR UPDATE`;
      const current = requireValue(
        await tx.payment.findUnique({ where: { id: payment.id } }),
      );
      if (current.paidAt || current.providerOrder?.startsWith("cancelled:"))
        throw new HttpError(409, "Payment is unavailable");
      if (current.providerOrder) return current.providerOrder;
      const auth = Buffer.from(
        env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET,
      ).toString("base64");
      const response = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: {
          Authorization: "Basic " + auth,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount: payment.amount,
          currency: "INR",
          receipt: payment.id,
        }),
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok)
        throw new HttpError(
          502,
          "The payment gateway did not accept the order",
        );
      const created = z
        .object({ id: z.string().startsWith("order_") })
        .parse(await response.json());
      await tx.payment.update({
        where: { id: payment.id },
        data: { providerOrder: created.id },
      });
      return created.id;
    },
    { timeout: 9000 },
  );
  res.json({
    simulated: false,
    key: env.RAZORPAY_KEY_ID,
    orderId: providerOrder,
    amount: payment.amount,
    currency: "INR",
  });
});
async function settle(
  id: string,
  amount: number,
  captureId: string,
  simulated = false,
) {
  await db.$transaction(async (tx) => {
    const payment = requireValue(
      await tx.payment.findUnique({ where: { id }, include: paymentInclude }),
    );
    if (payment.amount !== amount)
      throw new HttpError(409, "Payment amount does not match");
    if (payment.paidAt) {
      if (payment.captureId === captureId) return;
      throw new HttpError(
        409,
        "Payment already captured with a different reference",
      );
    }
    const changed = await tx.payment.updateMany({
      where: {
        id,
        paidAt: null,
        providerOrder: simulated ? null : payment.providerOrder,
      },
      data: { paidAt: new Date(), captureId },
    });
    if (!changed.count) {
      const current = await tx.payment.findUnique({ where: { id } });
      if (current?.captureId === captureId) return;
      throw new HttpError(409, "Payment changed");
    }
    if (payment.order) {
      const updated = await tx.order.updateMany({
        where: { id: payment.order.id, status: "PENDING_PAYMENT" },
        data: { status: "CONFIRMED" },
      });
      if (!updated.count)
        throw new HttpError(409, "Order is no longer payable");
      await tx.orderStatusHistory.create({
        data: { orderId: payment.order.id, status: "CONFIRMED" },
      });
      await notify(
        tx,
        payment.order.userId,
        "Artwork order payment received",
        "/track-order",
      );
    }
    if (payment.quotation)
      await transition(
        tx,
        payment.quotation.requestId,
        payment.stage === "ADVANCE" ? "ADVANCE_DUE" : "BALANCE_DUE",
        payment.stage === "ADVANCE" ? "IN_PRODUCTION" : "PAID",
      );
  });
}
payments.post("/payments/:id/simulate", async (req, res) => {
  if (adminDisabled()) throw new HttpError(404, "Not found");
  const payment = await payable(req);
  await settle(payment.id, payment.amount, "dev:" + payment.id, true);
  res.json({ ok: true });
});
export function validSignature(raw: Buffer, signature: string, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(raw).digest(),
    Buffer.from(signature, "hex"),
  );
}
export async function webhook(req: Request, res: Response) {
  const secret = env.RAZORPAY_WEBHOOK_SECRET;
  if (
    !secret ||
    !Buffer.isBuffer(req.body) ||
    !validSignature(req.body, req.get("x-razorpay-signature") ?? "", secret)
  )
    throw new HttpError(401, "Invalid webhook signature");
  const event = z
    .object({ event: z.string(), payload: z.unknown() })
    .parse(JSON.parse(req.body.toString("utf8")));
  if (event.event === "payment.captured") {
    const {
      payment: { entity },
    } = z
      .object({
        payment: z.object({
          entity: z.object({
            id: z.string().startsWith("pay_"),
            order_id: z.string().startsWith("order_"),
            amount: z.number().int().positive(),
            currency: z.literal("INR"),
            status: z.literal("captured"),
          }),
        }),
      })
      .parse(event.payload);
    const payment = requireValue(
      await db.payment.findUnique({
        where: { providerOrder: entity.order_id },
      }),
    );
    await settle(payment.id, entity.amount, entity.id);
  }
  res.json({ ok: true });
}
