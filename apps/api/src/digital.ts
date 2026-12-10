import { Router } from "express";
import { SignJWT, jwtVerify } from "jose";
import { z } from "zod";
import { actor, db, env, HttpError, requireValue } from "./core.js";
import { attachment, photo } from "./commissions.js";
import { notify } from "./notifications.js";

export const digital = Router();
const uuid = z.uuid();
const signKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const audience = "mona-digital-download";
const allowed = ["PAID", "DISPATCHED", "DELIVERED"];
const extension: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const eligible = (details: unknown, status: string) =>
  z.object({ delivery: z.literal("DIGITAL") }).safeParse(details).success &&
  allowed.includes(status);
digital.post("/custom-requests/:id/final-file", async (req, res) => {
  const admin = await actor(req, true);
  const requestId = uuid.parse(req.params.id);
  const input = z
    .object({
      image: photo,
      limit: z.number().int().min(1).max(30).default(10),
    })
    .parse(req.body);
  const result = await db.$transaction(async (tx) => {
    const request = requireValue(
      await tx.customArtworkRequest.findUnique({ where: { id: requestId } }),
    );
    if (!eligible(request.details, request.status))
      throw new HttpError(
        409,
        "Digital delivery requires a fully paid digital commission",
      );
    const product = await tx.digitalProduct.create({
      data: { requestId, ...attachment(input.image), limit: input.limit },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        action: "commission.digital.release",
        actorId: admin.id,
        target: requestId,
      },
    });
    await notify(
      tx,
      request.userId,
      "Your digital artwork is ready · " + request.title,
      "/account",
    );
    return product;
  });
  res.status(201).json(result);
});
digital.post("/digital-downloads/:id", async (req, res) => {
  const user = await actor(req);
  const productId = uuid.parse(req.params.id);
  const product = requireValue(
    await db.digitalProduct.findFirst({
      where: { id: productId, request: { userId: user.id } },
      select: {
        id: true,
        request: { select: { details: true, status: true } },
      },
    }),
  );
  if (!eligible(product.request.details, product.request.status))
    throw new HttpError(409, "The artwork is unavailable for download");
  const expiresAt = new Date(Date.now() + 300000);
  const download = await db.digitalDownload.create({
    data: { productId, userId: user.id, expiresAt },
  });
  const token = await new SignJWT({ productId })
    .setProtectedHeader({ alg: "HS256" })
    .setAudience(audience)
    .setSubject(user.id)
    .setJti(download.id)
    .setExpirationTime(Math.floor(expiresAt.getTime() / 1000))
    .sign(signKey);
  res.json({ url: "/api/v1/digital-downloads/file/" + token });
});
digital.get("/digital-downloads/file/:token", async (req, res) => {
  const user = await actor(req);
  const claims = await jwtVerify(String(req.params.token), signKey, {
    audience,
    algorithms: ["HS256"],
  }).catch(() => null);
  if (!claims || claims.payload.sub !== user.id || !claims.payload.jti)
    throw new HttpError(404, "This download link is unavailable");
  const productId = uuid.parse(claims.payload.productId);
  const id = uuid.parse(claims.payload.jti);
  const file = await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "DigitalProduct" WHERE id = ${productId}::uuid FOR UPDATE`;
    const product = requireValue(
      await tx.digitalProduct.findFirst({
        where: { id: productId, request: { userId: user.id } },
        include: { request: { select: { details: true, status: true } } },
      }),
    );
    if (!eligible(product.request.details, product.request.status))
      throw new HttpError(404, "This artwork is unavailable");
    const count = await tx.digitalDownload.count({
      where: { productId, usedAt: { not: null } },
    });
    if (count >= product.limit)
      throw new HttpError(409, "Download limit reached");
    const changed = await tx.digitalDownload.updateMany({
      where: {
        id,
        productId,
        userId: user.id,
        expiresAt: { gt: new Date() },
        usedAt: null,
      },
      data: { usedAt: new Date() },
    });
    if (!changed.count)
      throw new HttpError(404, "This download link has expired or been used");
    return product;
  });
  res
    .set("Cache-Control", "private, no-store")
    .attachment("mona-art-" + productId + "." + extension[file.mime])
    .type(file.mime)
    .send(Buffer.from(file.bytes));
});
