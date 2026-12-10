import Link from "next/link";
import Image from "next/image";
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  Brush,
  Frame,
  Package,
} from "lucide-react";
import { read, samples, type Artwork } from "./data";
import { ArtGrid } from "./public";
export const dynamic = "force-dynamic";
export default async function Home() {
  const [catalog, hero] = await Promise.all([
    read<{ items: Artwork[] }>("/artworks"),
    read<{ title: string; body: string; image?: string }>("/cms/hero"),
  ]);
  const items = catalog?.items.length ? catalog.items.slice(0, 3) : samples;
  return (
    <>
      <section className="hero">
        <div className="shell heroInner">
          <div className="heroCopy">
            <p className="eyebrow">
              <span /> WHERE EMOTIONS BECOME ART
            </p>
            <h1>
              {hero?.title || (
                <>
                  Art That Speaks
                  <br />
                  <em>Beyond Words.</em>
                </>
              )}
            </h1>
            <p className="intro">
              {hero?.body ||
                "Transform your memories, imagination and emotions into timeless handcrafted creations."}
            </p>
            <div className="actions">
              <Link className="button" href="/gallery">
                Explore Artwork <ArrowRight size={17} />
              </Link>
              <Link className="button outline" href="/commission">
                Create Custom Art <ArrowUpRight size={17} />
              </Link>
            </div>
            <a className="discover" href="#featured">
              <ArrowDown size={15} /> Discover the collection
            </a>
          </div>
          <figure className="heroFrame">
            <Image
              src={hero?.image || "/studio-hero.webp"}
              alt="Framed oil painting of a woman among roses"
              fill
              priority
              sizes="(max-width:800px) 92vw, 55vw"
              unoptimized={!!hero?.image}
            />
            <figcaption>
              <span>From the studio</span>
              <em>In Full Bloom</em>
            </figcaption>
          </figure>
        </div>
      </section>
      <div className="values">
        <div className="shell">
          <span>
            <Brush size={17} /> Made by hand
          </span>
          <span>
            <Frame size={18} /> Original & commissioned artwork
          </span>
          <span>
            <Package size={18} /> Carefully packed
          </span>
        </div>
      </div>
      <section className="shell section" id="featured">
        <div className="sectionHeading">
          <div>
            <p className="eyebrow">
              <span /> THE GALLERY
            </p>
            <h2>
              Featured <em>Creations</em>
            </h2>
          </div>
          <Link className="textLink" href="/gallery">
            View gallery <ArrowUpRight size={17} />
          </Link>
        </div>
        {items === samples && (
          <p className="sampleNote">Illustrative sample collection</p>
        )}
        <ArtGrid items={items} />
      </section>
      <section className="commissionBanner">
        <div className="shell section">
          <p className="eyebrow">
            <span /> PERSONAL COMMISSIONS
          </p>
          <h2>
            Make a memory <em>tangible.</em>
          </h2>
          <p>
            Share a photograph, a story or an idea. We’ll discuss the details
            and prepare a personalized quotation.
          </p>
          <Link className="button" href="/commission">
            Start a commission <ArrowUpRight size={17} />
          </Link>
        </div>
      </section>
    </>
  );
}
