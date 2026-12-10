import { db, production } from "./core.js";
try {
  if (production) throw new Error("Sample data is for local development only");
  const art = [
    ["the-quiet-garden", "The Quiet Garden", "Botanical", "garden", 125000],
    [
      "where-the-river-rests",
      "Where the River Rests",
      "Landscapes",
      "river",
      240000,
    ],
    ["a-moment-held", "A Moment Held", "Portraits", "portrait", 180000],
  ] as const;
  for (const [slug, title, category, asset, price] of art) {
    const data = {
      slug,
      title,
      category,
      price,
      description: "Development sample artwork.",
      medium: "Oil on canvas",
      dimensions: "30 × 40 cm",
      image: "/" + asset + ".webp",
      alt: title,
      published: true,
      portfolio: false,
      featured: true,
      stock: 1,
    };
    await db.artwork.upsert({ where: { slug }, create: data, update: {} });
  }
} finally {
  await db.$disconnect();
}
