import type { MetadataRoute } from "next";
export const dynamic = "force-dynamic";
export default function robots(): MetadataRoute.Robots {
  return {
    sitemap: process.env.APP_URL
      ? new URL("/sitemap.xml", process.env.APP_URL).href
      : undefined,
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/account",
        "/admin",
        "/track-order",
        "/wishlist",
        "/cart",
        "/checkout",
        "/login",
        "/reset-password",
        "/api/",
      ],
    },
  };
}
