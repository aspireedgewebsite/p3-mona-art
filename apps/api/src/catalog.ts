import { Router } from "express";
import { z } from "zod";
import { actor, db, HttpError, requireValue } from "./core.js";

export const catalog = Router();
const id = z.uuid();
const artwork = z
  .object({
    title: z.string().trim().min(2).max(140),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(120),
    description: z.string().min(1).max(10000),
    category: z.string().min(1).max(100),
    medium: z.string().max(100),
    dimensions: z.string().max(100),
    image: z
      .string()
      .max(500)
      .refine((v) => /^https:\/\//.test(v) || /^\/[a-zA-Z0-9/_\-.]+$/.test(v)),
    alt: z.string().min(1).max(200),
    price: z.number().int().min(0).max(100000000),
    stock: z.number().int().min(0).max(10000),
    published: z.boolean(),
    portfolio: z.boolean(),
    featured: z.boolean(),
    version: z.iso.datetime().optional(),
  })
  .refine((v) => v.portfolio || v.price > 0, "Sale artwork requires a price");
catalog.get("/artworks", async (req, res) => {
  const filters = z
    .object({
      q: z.string().max(100).optional(),
      category: z.string().max(100).optional(),
      shop: z.enum(["true", "false"]).optional(),
      page: z.coerce.number().int().min(1).max(1000).default(1),
      sort: z.enum(["recent", "price"]).default("recent"),
    })
    .parse(req.query);
  const where = {
    published: true,
    category: filters.category,
    portfolio: filters.shop === "true" ? false : undefined,
    ...(filters.q
      ? {
          OR: [
            { title: { contains: filters.q, mode: "insensitive" as const } },
            { medium: { contains: filters.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    db.artwork.findMany({
      where,
      skip: (filters.page - 1) * 24,
      take: 24,
      orderBy:
        filters.sort === "price"
          ? [{ price: "asc" }, { id: "asc" }]
          : [{ featured: "desc" }, { createdAt: "desc" }, { id: "asc" }],
    }),
    db.artwork.count({ where }),
  ]);
  res.json({ items, total, page: filters.page });
});
catalog.get("/artworks/:slug", async (req, res) =>
  res.json(
    requireValue(
      await db.artwork.findFirst({
        where: { slug: req.params.slug, published: true },
      }),
    ),
  ),
);
catalog.get("/admin/artworks", async (req, res) => {
  await actor(req, true);
  res.json(
    await db.artwork.findMany({ orderBy: { updatedAt: "desc" }, take: 200 }),
  );
});
catalog.put("/admin/artworks/:id", async (req, res) => {
  const user = await actor(req, true);
  const { version, ...data } = artwork.parse(req.body);
  if (req.params.id !== "new" && !version)
    throw new HttpError(409, "Reload this artwork before editing.");
  const record = await db.$transaction(async (tx) => {
    const item =
      req.params.id === "new"
        ? await tx.artwork.create({ data })
        : await tx.artwork.update({
            where: {
              id: id.parse(req.params.id),
              updatedAt: new Date(version!),
            },
            data,
          });
    await tx.auditLog.create({
      data: { actorId: user.id, action: "artwork.save", target: item.id },
    });
    return item;
  });
  res.json(record);
});
catalog.get("/wishlist", async (req, res) => {
  const user = await actor(req);
  res.json(
    await db.artwork.findMany({
      where: { published: true, wishlist: { some: { userId: user.id } } },
    }),
  );
});
catalog.put("/wishlist/:id", async (req, res) => {
  const user = await actor(req);
  const artworkId = id.parse(req.params.id);
  const save = z.boolean().parse(req.body.save);
  if (save) {
    requireValue(
      await db.artwork.findFirst({ where: { id: artworkId, published: true } }),
    );
    await db.wishlistItem.upsert({
      where: { userId_artworkId: { userId: user.id, artworkId } },
      update: {},
      create: { userId: user.id, artworkId },
    });
  } else
    await db.wishlistItem.deleteMany({ where: { userId: user.id, artworkId } });
  res.json({ ok: true });
});
const content = z.object({
  title: z.string().max(140),
  body: z.string().max(12000),
  image: z.string().max(500).optional(),
});
const key = z.string().regex(/^[a-z0-9-]{1,80}$/);
catalog.get("/cms/:key", async (req, res) =>
  res.json(
    (
      await db.websiteSetting.findUnique({
        where: { key: key.parse(req.params.key) },
      })
    )?.value ?? null,
  ),
);
catalog.put("/admin/cms/:key", async (req, res) => {
  const user = await actor(req, true);
  const name = key.parse(req.params.key);
  const value = content.parse(req.body);
  await db.$transaction([
    db.websiteSetting.upsert({
      where: { key: name },
      update: { value },
      create: { key: name, value },
    }),
    db.auditLog.create({
      data: { actorId: user.id, action: "cms.publish", target: name },
    }),
  ]);
  res.json(value);
});
