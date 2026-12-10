export interface Artwork {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  medium: string;
  dimensions: string;
  image: string;
  alt: string;
  price: number;
  stock: number;
  published: boolean;
  portfolio: boolean;
  featured: boolean;
  updatedAt?: string;
}
export const samples: Artwork[] = [
  {
    id: "garden",
    slug: "the-quiet-garden",
    title: "The Quiet Garden",
    description:
      "Soft morning light falls across a loose arrangement of garden flowers.",
    category: "Botanical",
    medium: "Oil on canvas",
    dimensions: "30 × 40 cm",
    image: "/garden.webp",
    alt: "Oil painting of amber flowers in a ceramic vase",
    price: 0,
    stock: 0,
    published: true,
    portfolio: true,
    featured: true,
  },
  {
    id: "river",
    slug: "where-the-river-rests",
    title: "Where the River Rests",
    description:
      "A still stretch of river reflects the muted greens of the forest.",
    category: "Landscapes",
    medium: "Oil on canvas",
    dimensions: "30 × 40 cm",
    image: "/river.webp",
    alt: "Muted blue-green river winding through a forest",
    price: 0,
    stock: 0,
    published: true,
    portfolio: true,
    featured: true,
  },
  {
    id: "portrait",
    slug: "a-moment-held",
    title: "A Moment Held",
    description: "A softly lit profile painted in warm, understated tones.",
    category: "Portraits",
    medium: "Oil on canvas",
    dimensions: "30 × 40 cm",
    image: "/portrait.webp",
    alt: "Oil portrait of a woman in profile",
    price: 0,
    stock: 0,
    published: true,
    portfolio: true,
    featured: true,
  },
];
export const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value / 100);
export async function read<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(
      (process.env.API_URL || "http://localhost:4000") + "/api/v1" + path,
      { cache: "no-store", signal: AbortSignal.timeout(2500) },
    );
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}
let refreshing: Promise<Response> | undefined;
export async function refreshSession() {
  refreshing ??= fetch("/api/v1/auth/refresh", { method: "POST" }).finally(
    () => {
      refreshing = undefined;
    },
  );
  return refreshing;
}
export async function send<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const sendRequest = () =>
    fetch("/api/v1" + path, {
      method,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
    });
  let res = await sendRequest();
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const refresh = await refreshSession();
    if (refresh.ok) res = await sendRequest();
  }
  const data = await res.json().catch(() => null);
  if (!res.ok)
    throw new Error(data?.error || "The studio is temporarily unavailable");
  return data as T;
}
