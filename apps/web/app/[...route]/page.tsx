import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { read, samples, type Artwork, money } from "../data";
import { Dashboard } from "../dashboard";
import { ContactForm } from "../operations";
import { ArtGrid } from "../public";
import {
  AddArtwork,
  AuthForm,
  Bag,
  CommissionForm,
  Wishlist,
} from "../workflows";
export const dynamic = "force-dynamic";
const names: Record<string, string> = {
  about: "About Mona Art",
  artist: "The Artist",
  contact: "Contact the Studio",
  faq: "Frequently Asked Questions",
  blog: "Studio Journal",
  exhibitions: "Exhibitions",
  "privacy-policy": "Privacy Policy",
  terms: "Terms of Service",
  "shipping-policy": "Shipping Policy",
  "refund-policy": "Refund Policy",
  "custom-art-policy": "Commission Policy",
  unauthorized: "Access Required",
  maintenance: "Studio Maintenance",
};
const authRoutes = [
  "login",
  "register",
  "verify-email",
  "forgot-password",
  "reset-password",
];
export async function generateMetadata({
  params,
}: {
  params: Promise<{ route: string[] }>;
}): Promise<Metadata> {
  const {
    route: [route, slug],
  } = await params;
  if (
    [
      "admin",
      "account",
      "track-order",
      "cart",
      "checkout",
      "wishlist",
      ...authRoutes,
    ].includes(route)
  )
    return { robots: { index: false, follow: false } };
  if (route === "artwork" && slug) {
    const artwork =
      (await read<Artwork>("/artworks/" + encodeURIComponent(slug))) ||
      samples.find((item) => item.slug === slug);
    if (artwork)
      return {
        title: artwork.title,
        description: artwork.description,
        openGraph: { title: artwork.title, description: artwork.description },
        robots: { index: artwork.id.length === 36 },
      };
  }
  return {
    title:
      names[route] ||
      route
        .replaceAll("-", " ")
        .replace(/^./, (character) => character.toUpperCase()),
  };
}
export default async function Content({
  params,
  searchParams,
}: {
  params: Promise<{ route: string[] }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const {
    route: [route, slug, ...rest],
  } = await params;
  const query = await searchParams;
  if (
    rest.length ||
    (slug && !["collections", "artwork", "blog"].includes(route)) ||
    (route === "artwork" && !slug)
  )
    notFound();
  let title = names[route] || "";
  let children: React.ReactNode;
  if (
    ["gallery", "shop", "collections", "gifts", "digital-art"].includes(route)
  ) {
    title = {
      gallery: "The Gallery",
      shop: "Shop Artwork",
      collections: slug ? slug.replaceAll("-", " ") : "Collections",
      gifts: "Artwork for Gifting",
      "digital-art": "Digital Art",
    }[route]!;
    const params = new URLSearchParams();
    for (const key of ["q", "category", "sort", "page"])
      if (query[key]) params.set(key, query[key]!);
    if (route === "shop") params.set("shop", "true");
    if (route === "gifts") params.set("category", "Personalized Gifts");
    if (route === "digital-art") params.set("category", "Digital Art");
    if (slug) params.set("category", slug);
    const data = await read<{ items: Artwork[]; total: number; page: number }>(
      "/artworks?" + params,
    );
    const sampleCollection =
      route === "gallery" &&
      (!data || !data.total) &&
      !query.q &&
      !query.category;
    const items = sampleCollection ? samples : data?.items || [];
    const next = (page: number) => {
      const nextParams = new URLSearchParams(params);
      nextParams.set("page", String(page));
      return "?" + nextParams;
    };
    children = (
      <>
        <form className="form inline" id="search">
          <label>
            Search
            <input type="search" name="q" defaultValue={query.q} />
          </label>
          <label>
            Category
            <input name="category" defaultValue={query.category} />
          </label>
          <label>
            Sort
            <select name="sort" defaultValue={query.sort || "recent"}>
              <option value="recent">Recently added</option>
              <option value="price">Price: low to high</option>
            </select>
          </label>
          <button className="button">Filter artwork</button>
        </form>
        {sampleCollection && (
          <p className="sampleNote">Illustrative sample collection</p>
        )}
        <ArtGrid items={items} />
        {data && (
          <div className="flow">
            {data.page > 1 && (
              <Link className="button outline" href={next(data.page - 1)}>
                Previous page
              </Link>
            )}
            {data.page * 24 < data.total && (
              <Link className="button outline" href={next(data.page + 1)}>
                Next page
              </Link>
            )}
          </div>
        )}
      </>
    );
  } else if (route === "artwork") {
    const item =
      (await read<Artwork>("/artworks/" + encodeURIComponent(slug))) ||
      samples.find((v) => v.slug === slug);
    if (!item) notFound();
    return (
      <section className="shell page detail">
        <a
          href={item.image}
          className="artImage"
          aria-label="Open full-size artwork"
        >
          <Image
            src={item.image}
            alt={item.alt}
            fill
            sizes="(max-width:760px) 95vw, 50vw"
            unoptimized={
              item.image.startsWith("https:") || item.image.startsWith("/api/")
            }
          />
        </a>
        <div>
          <p className="eyebrow">
            <span />
            {item.category.toUpperCase()}
          </p>
          <h1 className="pageTitle">{item.title}</h1>
          <p>{item.description}</p>
          <p>
            {item.medium} · {item.dimensions}
          </p>
          {item.portfolio ? (
            <p className="quiet">Portfolio artwork</p>
          ) : (
            <p>
              {money(item.price)} · {item.stock ? "In stock" : "Sold out"}
            </p>
          )}
          <AddArtwork item={item} />
        </div>
      </section>
    );
  } else if (["commission", "custom-art", "how-it-works"].includes(route)) {
    title =
      route === "commission"
        ? "Commission an Artwork"
        : route === "custom-art"
          ? "Custom Art"
          : "How Commissions Work";
    children =
      route === "commission" ? (
        <CommissionForm reference={query.reference} />
      ) : (
        <>
          <p className="pageLead">
            Share your idea and reference photos. The studio will send a
            personalized quote. Once the advance is paid, follow the artwork’s
            progress and approve the final preview before paying the balance.
          </p>
          <Link className="button" href="/commission">
            Start a commission
          </Link>
        </>
      );
  } else if (authRoutes.includes(route)) {
    title = {
      login: "Welcome Back",
      register: "Create an Account",
      "verify-email": "Verify Your Email",
      "forgot-password": "Request a Reset Code",
      "reset-password": "Reset Your Password",
    }[route]!;
    children = <AuthForm mode={route} email={query.email} />;
  } else if (["cart", "checkout"].includes(route)) {
    title = route === "checkout" ? "Checkout" : "Shopping Bag";
    children = <Bag checkout={route === "checkout"} />;
  } else if (["admin", "account", "track-order"].includes(route)) {
    title =
      route === "admin"
        ? "Mona Art Studio"
        : route === "account"
          ? "Your Account"
          : "Order Tracking";
    children = (
      <Dashboard
        studio={route === "admin"}
        ordersOnly={route === "track-order"}
      />
    );
  } else if (route === "wishlist") {
    title = "Your Wishlist";
    children = <Wishlist />;
  } else if (title || route === "reviews") {
    const content = await read<{ title: string; body: string }>(
      "/cms/" + (slug ? "blog-" + slug : route),
    );
    if (slug && !content) notFound();
    title = content?.title || title || "Reviews";
    children = (
      <>
        {content ? (
          <p className="pageLead pre">{content.body}</p>
        ) : (
          route !== "contact" && (
            <p className="empty">No published content is available yet.</p>
          )
        )}
        {route === "contact" && <ContactForm />}
      </>
    );
  } else notFound();
  return (
    <section className="shell page">
      <h1 className="pageTitle">{title}</h1>
      {children}
    </section>
  );
}
