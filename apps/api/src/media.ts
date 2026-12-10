import { Router } from "express";
import { z } from "zod";
import { actor, db, HttpError, requireValue } from "./core.js";
import { attachment, photo } from "./commissions.js";
export const media = Router();
media.post("/admin/media", async (req, res) => {
  await actor(req, true);
  const data = attachment(photo.parse(req.body));
  const asset = await db.publicMedia.create({ data });
  res.status(201).json({ image: "/api/v1/media/" + asset.id });
});
media.get("/media/:id", async (req, res) => {
  const id = z.uuid().parse(req.params.id);
  const publicPath = "/api/v1/media/" + id;
  const published = await db.artwork.findFirst({
    where: { image: publicPath, published: true },
    select: { id: true },
  });
  if (!published)
    await actor(req, true).catch(() => {
      throw new HttpError(404, "Artwork image unavailable");
    });
  const asset = requireValue(
    await db.publicMedia.findUnique({
      where: { id },
    }),
  );
  res
    .set(
      "Cache-Control",
      published ? "public, max-age=60" : "private, no-store",
    )
    .type(asset.mime)
    .send(Buffer.from(asset.bytes));
});
