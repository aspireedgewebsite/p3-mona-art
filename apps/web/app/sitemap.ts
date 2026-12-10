import type { MetadataRoute } from "next";
import { read, type Artwork } from "./data";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const configured = process.env.APP_URL;
  if (!configured) return [];
  const origin = new URL(configured).origin;
  const pages = [
    "",
    "/about",
    "/artist",
    "/gallery",
    "/shop",
    "/collections",
    "/custom-art",
    "/how-it-works",
    "/gifts",
    "/digital-art",
    "/blog",
    "/exhibitions",
    "/contact",
    "/faq",
  ];
  const entries: MetadataRoute.Sitemap = pages.map((path) => ({
    url: origin + path,
  }));
  const first = await read<{ items: Artwork[]; total: number }>("/artworks");
  if (!first) return entries;
  const add = (items: Artwork[]) =>
    entries.push(
      ...items.map((art) => ({ url: origin + "/artwork/" + art.slug })),
    );
  add(first.items);
  for (
    let page = 2;
    page <= Math.min(50, Math.ceil(first.total / 24));
    page++
  ) {
    const batch = await read<{ items: Artwork[] }>("/artworks?page=" + page);
    if (batch) add(batch.items);
  }
  return entries;
}
