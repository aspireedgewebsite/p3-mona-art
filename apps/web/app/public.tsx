import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight } from "lucide-react";
import { money, type Artwork } from "./data";
export function ArtGrid({ items }: { items: Artwork[] }) {
  if (!items.length)
    return <p className="empty">No artwork matches your selection.</p>;
  return (
    <div className="artGrid">
      {items.map((item) => (
        <article key={item.id}>
          <Link href={"/artwork/" + item.slug}>
            <div className="artImage">
              <Image
                src={item.image}
                alt={item.alt}
                fill
                sizes="(max-width:650px) 90vw, 32vw"
                unoptimized={
                  item.image.startsWith("https:") ||
                  item.image.startsWith("/api/")
                }
              />
            </div>
            <div className="artInfo">
              <div>
                <h3>{item.title}</h3>
                <p>
                  {item.medium}
                  {!item.portfolio && " · " + money(item.price)}
                </p>
              </div>
              <ArrowUpRight size={18} />
            </div>
          </Link>
        </article>
      ))}
    </div>
  );
}
