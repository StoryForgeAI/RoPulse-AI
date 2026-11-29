import Link from "next/link";
import { BrandMark } from "@/components/SiteHeader";
import { NON_AFFILIATION } from "@/lib/site";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-bottom">
          <Link className="brand brand--footer" href="/" aria-label="RoPulse AI home">
            <BrandMark />
            <span className="brand-name">
              RoPulse <span>AI</span>
            </span>
          </Link>
          <p className="copyright">
            © {new Date().getFullYear()} RoPulse AI. Built for Roblox developers.
          </p>
          <nav className="footer-links" aria-label="Legal and contact">
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/tos">Terms of Service</Link>
            <Link href="/login">Roblox Login</Link>
          </nav>
        </div>
        <p className="non-affiliation">
          {NON_AFFILIATION} 100% ToS-safe analytics &amp; daily tracking. Read-only access only.
        </p>
      </div>
    </footer>
  );
}
