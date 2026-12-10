import type { Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { actor, db } from "./core.js";
export const notifications = Router();
export async function notify(
  tx: Prisma.TransactionClient,
  userId: string,
  title: string,
  href: string,
) {
  await tx.notification.create({ data: { userId, title, href } });
}
export async function notifyStudio(
  tx: Prisma.TransactionClient,
  title: string,
) {
  const users = await tx.user.findMany({
    where: { admin: true },
    select: { id: true },
  });
  if (users.length)
    await tx.notification.createMany({
      data: users.map((user) => ({ userId: user.id, title, href: "/admin" })),
    });
}
notifications.get("/notifications", async (req, res) => {
  const user = await actor(req);
  res.json(
    await db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
  );
});
notifications.post("/notifications/:id/read", async (req, res) => {
  const user = await actor(req);
  await db.notification.updateMany({
    where: { userId: user.id, id: z.uuid().parse(req.params.id), readAt: null },
    data: { readAt: new Date() },
  });
  res.json({ ok: true });
});
