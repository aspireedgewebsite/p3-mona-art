import { Router } from "express";
import { z } from "zod";
import type { Prisma } from "@prisma/client";
import { notify, notifyStudio } from "./notifications.js";
import { actor, db, HttpError, requireValue } from "./core.js";

export const commissions = Router();
const uuid = z.uuid();
const short = z.string().trim().max(250);
export const photo = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp"]),
  data: z.string().max(2800000),
});
export function attachment(input: z.infer<typeof photo>) {
  const bytes = Buffer.from(input.data, "base64");
  const valid = {
    "image/jpeg": bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    "image/png": bytes
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/webp":
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP",
  }[input.mime];
  if (!valid || bytes.length > 2_000_000)
    throw new HttpError(400, "Upload a JPEG, PNG or WebP image under 2 MB");
  return { mime: input.mime, bytes };
}
const include = {
  finalArtwork: { select: { id: true } },
  attachments: { select: { id: true, mime: true } },
  quotations: {
    include: { payments: true },
    orderBy: { createdAt: "desc" as const },
  },
  messages: { orderBy: { createdAt: "asc" as const } },
  progress: { orderBy: { createdAt: "asc" as const } },
  history: { orderBy: { createdAt: "asc" as const } },
};
async function owned(
  tx: Prisma.TransactionClient,
  id: string,
  user: { id: string; admin: boolean },
) {
  return requireValue(
    await tx.customArtworkRequest.findFirst({
      where: { id, userId: user.admin ? undefined : user.id },
    }),
  );
}
export async function transition(
  tx: Prisma.TransactionClient,
  id: string,
  previous: string,
  status: string,
) {
  const changed = await tx.customArtworkRequest.updateMany({
    where: { id, status: previous },
    data: { status },
  });
  if (!changed.count)
    throw new HttpError(409, "Request changed. Refresh and try again.");
  await tx.customRequestStatusHistory.create({
    data: { requestId: id, status },
  });
  const request = await tx.customArtworkRequest.findUniqueOrThrow({
    where: { id },
    select: { userId: true, title: true },
  });
  await notify(
    tx,
    request.userId,
    request.title + " · " + status.toLowerCase().replaceAll("_", " "),
    "/account",
  );
}
commissions.get("/custom-requests", async (req, res) => {
  const user = await actor(req);
  res.json(
    await db.customArtworkRequest.findMany({
      where: { userId: user.admin ? undefined : user.id },
      include,
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  );
});
commissions.post("/custom-requests", async (req, res) => {
  const user = await actor(req);
  const input = z
    .object({
      title: short.min(2),
      type: short.min(2),
      description: z.string().trim().min(10).max(8000),
      style: short.optional(),
      colors: short.optional(),
      size: short.optional(),
      subjects: short.optional(),
      materials: short.optional(),
      frame: short.optional(),
      orientation: short.optional(),
      instructions: short.optional(),
      referenceNotes: short.optional(),
      budget: short.optional(),
      completion: short.optional(),
      deliveryDate: short.optional(),
      occasion: short.optional(),
      urgent: z.boolean().default(false),
      delivery: z.enum(["PHYSICAL", "DIGITAL"]),
      address: short.optional(),
      recipient: short.optional(),
      giftMessage: short.optional(),
      giftWrap: z.boolean().default(false),
      consent: z.boolean().default(false),
      images: z.array(photo).max(4).default([]),
    })
    .refine(
      (v) => v.delivery === "DIGITAL" || !!v.address,
      "Enter a delivery address for physical artwork",
    )
    .parse(req.body);
  const { images, title, ...details } = input;
  const created = await db.$transaction(async (tx) => {
    const saved = await tx.customArtworkRequest.create({
      data: {
        userId: user.id,
        title,
        details,
        attachments: { create: images.map(attachment) },
        history: { create: { status: "SUBMITTED" } },
      },
      include,
    });
    await notifyStudio(tx, "New commission · " + title);
    await notify(tx, user.id, "Commission received · " + title, "/account");
    return saved;
  });
  res.status(201).json(created);
});
commissions.get("/custom-requests/:id/files/:file", async (req, res) => {
  const user = await actor(req);
  const id = uuid.parse(req.params.id);
  await owned(db, id, user);
  const media = requireValue(
    await db.customRequestAttachment.findFirst({
      where: { id: uuid.parse(req.params.file), requestId: id },
    }),
  );
  res
    .set("Cache-Control", "private, no-store")
    .type(media.mime)
    .send(Buffer.from(media.bytes));
});
commissions.post("/custom-requests/:id/messages", async (req, res) => {
  const user = await actor(req);
  const request = await owned(db, uuid.parse(req.params.id), user);
  const body = z.string().trim().min(1).max(4000).parse(req.body.body);
  const message = await db.$transaction(async (tx) => {
    const saved = await tx.message.create({
      data: { requestId: request.id, body, studio: user.admin },
    });
    if (user.admin)
      await notify(
        tx,
        request.userId,
        "New studio message · " + request.title,
        "/account",
      );
    else await notifyStudio(tx, "New customer message · " + request.title);
    return saved;
  });
  res.status(201).json(message);
});
commissions.post("/custom-requests/:id/quotations", async (req, res) => {
  const user = await actor(req, true);
  const input = z
    .object({
      description: z.string().min(3).max(6000),
      total: z.number().int().min(2).max(100000000),
      advance: z.number().int().min(1),
      revisions: z.number().int().min(0).max(20),
      expiresAt: z.iso.datetime(),
    })
    .refine(
      (v) => v.total > v.advance && Date.parse(v.expiresAt) > Date.now(),
      "Provide a valid advance and future expiry",
    )
    .parse(req.body);
  const result = await db.$transaction(async (tx) => {
    const request = await owned(tx, uuid.parse(req.params.id), user);
    if (
      !["SUBMITTED", "QUOTED", "CHANGES_REQUESTED", "DECLINED"].includes(
        request.status,
      )
    )
      throw new HttpError(409, "Quotation cannot be changed at this stage");
    await transition(tx, request.id, request.status, "QUOTED");
    await tx.quotation.updateMany({
      where: { requestId: request.id, status: "SENT" },
      data: { status: "SUPERSEDED" },
    });
    return tx.quotation.create({
      data: {
        requestId: request.id,
        ...input,
        expiresAt: new Date(input.expiresAt),
      },
    });
  });
  res.status(201).json(result);
});
commissions.post("/quotations/:id/decision", async (req, res) => {
  const user = await actor(req);
  const decision = z
    .enum(["ACCEPTED", "DECLINED", "CHANGES_REQUESTED"])
    .parse(req.body.decision);
  const result = await db.$transaction(async (tx) => {
    const quote = requireValue(
      await tx.quotation.findFirst({
        where: { id: uuid.parse(req.params.id), request: { userId: user.id } },
      }),
    );
    if (quote.status !== "SENT" || quote.expiresAt <= new Date())
      throw new HttpError(409, "Quotation is no longer open");
    await transition(
      tx,
      quote.requestId,
      "QUOTED",
      decision === "ACCEPTED" ? "ADVANCE_DUE" : decision,
    );
    return tx.quotation.update({
      where: { id: quote.id, status: "SENT", expiresAt: { gt: new Date() } },
      include: { payments: true },
      data: {
        status: decision,
        payments:
          decision === "ACCEPTED"
            ? {
                create: [
                  { stage: "ADVANCE", amount: quote.advance },
                  { stage: "BALANCE", amount: quote.total - quote.advance },
                ],
              }
            : undefined,
      },
    });
  });
  res.json(result);
});
commissions.post("/custom-requests/:id/progress", async (req, res) => {
  const user = await actor(req, true);
  const input = z
    .object({
      note: z.string().trim().min(2).max(4000),
      image: photo.optional(),
      preview: z.boolean(),
    })
    .parse(req.body);
  const result = await db.$transaction(async (tx) => {
    const request = await owned(tx, uuid.parse(req.params.id), user);
    if (
      !["IN_PRODUCTION", "REVISION_REQUESTED", "PREVIEW_READY"].includes(
        request.status,
      )
    )
      throw new HttpError(409, "Progress cannot be posted at this stage");
    await transition(
      tx,
      request.id,
      request.status,
      input.preview ? "PREVIEW_READY" : "IN_PRODUCTION",
    );
    const media = input.image
      ? await tx.customRequestAttachment.create({
          data: { requestId: request.id, ...attachment(input.image) },
        })
      : null;
    return tx.artworkProgress.create({
      data: {
        requestId: request.id,
        note: input.note,
        attachmentId: media?.id,
      },
    });
  });
  res.status(201).json(result);
});
commissions.post("/custom-requests/:id/approval", async (req, res) => {
  const user = await actor(req);
  const input = z
    .object({
      approve: z.boolean(),
      note: z.string().trim().max(4000).default(""),
    })
    .parse(req.body);
  await db.$transaction(async (tx) => {
    const request = requireValue(
      await tx.customArtworkRequest.findFirst({
        where: { id: uuid.parse(req.params.id), userId: user.id },
      }),
    );
    await transition(
      tx,
      request.id,
      "PREVIEW_READY",
      input.approve ? "BALANCE_DUE" : "REVISION_REQUESTED",
    );
    if (!input.approve) {
      const quote = requireValue(
        await tx.quotation.findFirst({
          where: { requestId: request.id, status: "ACCEPTED" },
        }),
      );
      const used = await tx.customRequestStatusHistory.count({
        where: { requestId: request.id, status: "REVISION_REQUESTED" },
      });
      if (used > quote.revisions || !input.note)
        throw new HttpError(
          409,
          "Revision limit reached or revision description missing",
        );
      await tx.message.create({
        data: { requestId: request.id, body: input.note, studio: false },
      });
    }
  });
  res.json({ ok: true });
});
commissions.post("/custom-requests/:id/delivery", async (req, res) => {
  const user = await actor(req, true);
  const status = z.enum(["DISPATCHED", "DELIVERED"]).parse(req.body.status);
  await db.$transaction(async (tx) => {
    const request = await owned(tx, uuid.parse(req.params.id), user);
    if (
      (status === "DISPATCHED" && request.status !== "PAID") ||
      (status === "DELIVERED" &&
        !["PAID", "DISPATCHED"].includes(request.status))
    )
      throw new HttpError(409, "Invalid delivery transition");
    await transition(tx, request.id, request.status, status);
  });
  res.json({ ok: true });
});
