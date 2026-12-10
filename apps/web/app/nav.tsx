"use client";
import { useState } from "react";
import Link from "next/link";
import { Heart, Menu, Search, ShoppingBag, UserRound, X } from "lucide-react";

const links = [
  ["Home", "/"],
  ["Gallery", "/gallery"],
  ["Shop", "/shop"],
  ["Custom Art", "/custom-art"],
  ["About", "/about"],
  ["Contact", "/contact"],
];
export default function Nav() {
  const [open, setOpen] = useState(false);
  return (
    <header className="masthead">
      <div className="nav shell">
        <Link className="wordmark" href="/" aria-label="Mona Art home">
          Mona<span>Art</span>
          <i>✦</i>
        </Link>
        <button
          className="menu"
          aria-expanded={open}
          aria-label={open ? "Close menu" : "Open menu"}
          onClick={() => setOpen(!open)}
        >
          {open ? <X /> : <Menu />}
        </button>
        <nav className={open ? "open" : ""} aria-label="Main navigation">
          {links.map(([name, path]) => (
            <Link key={path} href={path} onClick={() => setOpen(false)}>
              {name}
            </Link>
          ))}
        </nav>
        <div className="icons">
          <Link href="/gallery#search" aria-label="Search artworks">
            <Search />
          </Link>
          <Link href="/wishlist" aria-label="Wishlist">
            <Heart />
          </Link>
          <Link href="/cart" aria-label="Shopping bag">
            <ShoppingBag />
          </Link>
          <Link href="/account" aria-label="Account">
            <UserRound />
          </Link>
        </div>
      </div>
    </header>
  );
}
