import { Router } from "express";
import { z } from "zod";
import { notify, notifyStudio } from "./notifications.js";
import { actor, db, HttpError, requireValue } from "./core.js";

export const orders = Router();
const uuid = z.uuid();
const orderInclude = {
  items: true,
  history: { orderBy: { createdAt: "asc" as const } },
  payment: true,
};
const statuses: Record<string, string> = {
  CONFIRMED: "PROCESSING",
  PROCESSING: "READY_FOR_DISPATCH",
  READY_FOR_DISPATCH: "SHIPPED",
  SHIPPED: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};
orders.get("/orders", async (req, res) => {
  const user = await actor(req);
  res.json(
    await db.order.findMany({
      where: { userId: user.id },
      include: orderInclude,
      orderBy: { createdAt: "desc" },
    }),
  );
});
orders.get("/admin/orders", async (req, res) => {
  await actor(req, true);
  res.json(
    await db.order.findMany({
      include: orderInclude,
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
  );
});
orders.post("/orders", async (req, res) => {
  const user = await actor(req);
  const input = z
    .object({
      checkoutKey: uuid,
      items: z
        .array(
          z.object({ id: uuid, quantity: z.number().int().min(1).max(20) }),
        )
        .min(1)
        .max(30),
      address: z.object({
        name: z.string().min(2).max(100),
        line: z.string().min(4).max(300),
        city: z.string().min(2).max(100),
        state: z.string().min(2).max(100),
        pin: z.string().regex(/^[1-9]\d{5}$/),
      }),
    })
    .refine(
      (v) => new Set(v.items.map((item) => item.id)).size === v.items.length,
      "Duplicate artwork",
    )
    .parse(req.body);
  const order = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id}::uuid FOR UPDATE`;
    const existing = await tx.order.findUnique({
      where: {
        userId_checkoutKey: { userId: user.id, checkoutKey: input.checkoutKey },
      },
      include: orderInclude,
    });
    if (existing) return existing;
    const lines = [];
    let subtotal = 0;
    for (const item of input.items.sort((a, b) => a.id.localeCompare(b.id))) {
      const reserved = await tx.artwork.updateMany({
        where: {
          id: item.id,
          published: true,
          portfolio: false,
          stock: { gte: item.quantity },
        },
        data: { stock: { decrement: item.quantity } },
      });
      if (!reserved.count)
        throw new HttpError(
          409,
          "Artwork is unavailable in the requested quantity",
        );
      const art = requireValue(
        await tx.artwork.findUnique({ where: { id: item.id } }),
      );
      subtotal += art.price * item.quantity;
      if (subtotal > 100000000)
        throw new HttpError(400, "Order exceeds checkout limit");
      lines.push({
        artworkId: art.id,
        title: art.title,
        unitPrice: art.price,
        quantity: item.quantity,
      });
    }
    const shipping = subtotal >= 500000 ? 0 : 15000;
    const total = subtotal + shipping;
    const reserved = await tx.order.create({
      data: {
        userId: user.id,
        checkoutKey: input.checkoutKey,
        address: input.address,
        total,
        shipping,
        items: { create: lines },
        history: { create: { status: "PENDING_PAYMENT" } },
        payment: { create: { stage: "ORDER", amount: total } },
      },
      include: orderInclude,
    });
    await notifyStudio(tx, "New order reserved");
    return reserved;
  });
  res.status(201).json(order);
});

async function releaseReservation(id: string, ownerId?: string) {
  return db.$transaction(async (tx) => {
    const order = await tx.order.findFirst({
      where: { id, userId: ownerId },
      include: orderInclude,
    });
    if (!order || order.status !== "PENDING_PAYMENT" || !order.payment)
      return false;
    const payment = order.payment;
    const available = await tx.payment.updateMany({
      where: { id: payment.id, providerOrder: null, paidAt: null },
      data: { providerOrder: "cancelled:" + payment.id },
    });
    if (!available.count) return false;
    await tx.order.update({
      where: { id },
      data: {
        status: "CANCELLED",
        history: { create: { status: "CANCELLED" } },
      },
    });
    for (const item of order.items.sort((a, b) =>
      a.artworkId.localeCompare(b.artworkId),
    )) {
      await tx.artwork.update({
        where: { id: item.artworkId },
        data: { stock: { increment: item.quantity } },
      });
    }
    await notify(
      tx,
      order.userId,
      ownerId
        ? "Order reservation cancelled"
        : "Unpaid order reservation expired",
      "/track-order",
    );
    return true;
  });
}
export async function expireReservations(now = new Date()) {
  const candidates = await db.order.findMany({
    where: {
      status: "PENDING_PAYMENT",
      createdAt: { lt: new Date(now.getTime() - 1_800_000) },
      payment: { providerOrder: null, paidAt: null },
    },
    select: { id: true },
    take: 50,
    orderBy: { createdAt: "asc" },
  });
  for (const candidate of candidates) await releaseReservation(candidate.id);
}
orders.post("/orders/:id/cancel", async (req, res) => {
  const user = await actor(req);
  const id = uuid.parse(req.params.id);
  requireValue(
    await db.order.findFirst({
      where: { id, userId: user.id },
      select: { id: true },
    }),
  );
  if (!(await releaseReservation(id, user.id)))
    throw new HttpError(
      409,
      "This reservation cannot be cancelled. Contact the studio if checkout already started.",
    );
  res.json({ ok: true });
});
orders.post("/admin/orders/:id/status", async (req, res) => {
  const user = await actor(req, true);
  const id = uuid.parse(req.params.id);
  const input = z
    .object({
      status: z.string(),
      tracking: z.string().trim().max(200).optional(),
    })
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const order = requireValue(await tx.order.findUnique({ where: { id } }));
    if (statuses[order.status] !== input.status)
      throw new HttpError(409, "Invalid order transition");
    const changed = await tx.order.updateMany({
      where: { id, status: order.status },
      data: { status: input.status, tracking: input.tracking || undefined },
    });
    if (!changed.count)
      throw new HttpError(409, "Order changed. Refresh and try again.");
    await tx.orderStatusHistory.create({
      data: { orderId: id, status: input.status },
    });
    await notify(
      tx,
      order.userId,
      "Order update · " + input.status.toLowerCase().replaceAll("_", " "),
      "/track-order",
    );
    await tx.auditLog.create({
      data: { actorId: user.id, action: "order." + input.status, target: id },
    });
  });
  res.json({ ok: true });
});
