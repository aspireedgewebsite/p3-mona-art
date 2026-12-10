import type { Metadata } from "next";
import Link from "next/link";
import Nav from "./nav";
import "./style.css";
export const metadata: Metadata = {
  title: {
    default: "Mona Art | Where Emotions Become Art",
    template: "%s | Mona Art",
  },
  description:
    "Discover original artwork and commission a personal creation at Mona Art.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="skip">
          Skip to content
        </a>
        <Nav />
        <main id="main">{children}</main>
        <footer>
          <div className="shell foot">
            <div>
              <Link className="wordmark" href="/">
                Mona<span>Art</span>
                <i>✦</i>
              </Link>
              <p>Where Emotions Become Art.</p>
            </div>
            <div>
              <Link href="/gallery">Gallery</Link>
              <Link href="/commission">Commissions</Link>
              <Link href="/contact">Contact</Link>
            </div>
            <div>
              <Link href="/faq">FAQ</Link>
              <Link href="/privacy-policy">Privacy</Link>
              <Link href="/terms">Terms</Link>
            </div>
          </div>
          <div className="shell copyright">
            © {new Date().getFullYear()} Mona Art
          </div>
        </footer>
      </body>
    </html>
  );
}
