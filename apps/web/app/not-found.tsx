import Link from "next/link";
export default function NotFound() {
  return (
    <section className="shell page">
      <h1 className="pageTitle">Page not found</h1>
      <Link className="button" href="/gallery">
        Browse the gallery
      </Link>
    </section>
  );
}
