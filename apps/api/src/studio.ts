import { Router } from "express";
import { z } from "zod";
import { actor, db, email, HttpError } from "./core.js";

export const studio = Router();
const expense = z.object({
  category: z.enum([
    "Art materials",
    "Canvas",
    "Frames",
    "Packaging",
    "Courier",
    "Marketing",
    "Equipment",
    "Other expenses",
  ]),
  description: z.string().trim().min(2).max(250),
  amount: z.number().int().positive().max(1000000000),
});
const allowAdmin = async (
  req: import("express").Request,
  _res: import("express").Response,
  next: import("express").NextFunction,
) => {
  await actor(req, true);
  next();
};
studio.get("/admin/customers", allowAdmin, async (_req, res) => {
  res.json(
    await db.user.findMany({
      where: { admin: false },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        verified: true,
        createdAt: true,
        _count: { select: { orders: true, requests: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  );
});
studio.get("/admin/expenses", allowAdmin, async (_req, res) => {
  res.json(
    await db.expense.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
  );
});
studio.post("/admin/expenses", async (req, res) => {
  const admin = await actor(req, true);
  const data = expense.parse(req.body);
  const saved = await db.$transaction(async (tx) => {
    const entry = await tx.expense.create({ data });
    await tx.auditLog.create({
      data: { actorId: admin.id, action: "expense.create", target: entry.id },
    });
    return entry;
  });
  res.status(201).json(saved);
});
studio.get("/admin/analytics", allowAdmin, async (_req, res) => {
  const [paid, expenses, unpaidOrders, unpaidCommissions] = await Promise.all([
    db.payment.aggregate({
      where: { paidAt: { not: null } },
      _sum: { amount: true },
    }),
    db.expense.aggregate({ _sum: { amount: true } }),
    db.payment.aggregate({
      where: { paidAt: null, order: { status: "PENDING_PAYMENT" } },
      _sum: { amount: true },
    }),
    db.payment.aggregate({
      where: { paidAt: null, quotation: { status: "ACCEPTED" } },
      _sum: { amount: true },
    }),
  ]);
  const revenue = paid._sum.amount ?? 0;
  const cost = expenses._sum.amount ?? 0;
  res.json({
    revenue,
    expenses: cost,
    estimatedProfit: revenue - cost,
    pending:
      (unpaidOrders._sum.amount ?? 0) + (unpaidCommissions._sum.amount ?? 0),
  });
});
studio.get("/admin/expenses.csv", allowAdmin, async (_req, res) => {
  const entries = await db.expense.findMany({ orderBy: { createdAt: "desc" } });
  const csv = (value: string) =>
    '"' +
    (/^[=+\-@\t\r\n]/.test(value) ? "'" : "") +
    value.replaceAll('"', '""') +
    '"';
  const rows = entries.map((row) =>
    [
      row.createdAt.toISOString(),
      csv(row.category),
      csv(row.description),
      (row.amount / 100).toFixed(2),
    ].join(","),
  );
  res
    .attachment("mona-art-expenses.csv")
    .type("text/csv")
    .send(["Date,Category,Description,INR", ...rows].join("\r\n"));
});
studio.post("/contact", async (req, res) => {
  const input = z
    .object({
      name: z.string().trim().min(2).max(100),
      email: z.email(),
      message: z.string().trim().min(10).max(4000),
    })
    .parse(req.body);
  const recipient = process.env.STUDIO_CONTACT_EMAIL;
  if (!recipient)
    throw new HttpError(503, "The studio has not enabled contact messages yet");
  await email(
    recipient,
    "Mona Art website enquiry",
    input.name + " <" + input.email + ">\n\n" + input.message,
  );
  res.status(202).json({ ok: true });
});
