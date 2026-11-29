"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const navLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#day-1-30", label: "Day 1–30" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/login", label: "Roblox login" },
];

/** Brand mark shared across the site. */
export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <svg viewBox="0 0 40 40" role="img">
        <defs>
          <linearGradient id="ropulseBrandGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#5B8CFF" />
            <stop offset="0.52" stopColor="#3FD8E8" />
            <stop offset="1" stopColor="#34D399" />
          </linearGradient>
        </defs>
        <rect x="1" y="1" width="38" height="38" rx="11" fill="#11131C" stroke="#232736" />
        <path
          d="M7 21h5.5l3-8 5 15 4-10 3 3H33"
          fill="none"
          stroke="url(#ropulseBrandGrad)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  return (
    <header className={`site-header${scrolled ? " is-scrolled" : ""}`} id="site-header">
      <nav className="nav container" aria-label="Main navigation">
        <Link className="brand" href="/" aria-label="RoPulse AI home">
          <BrandMark />
          <span className="brand-name">
            RoPulse <span>AI</span>
          </span>
        </Link>

        <div className={`nav-links${open ? " is-open" : ""}`} id="nav-links">
          {navLinks.map((link) => (
            <Link key={link.href} href={link.href}>
              {link.label}
            </Link>
          ))}
          <Link className="nav-mobile-auth" href="/login">
            Sign in with Roblox
          </Link>
        </div>

        <div className="nav-actions">
          <Link className="btn btn-secondary btn-sm" href="/login">
            <svg className="btn-arrow btn-arrow--back" viewBox="0 0 20 20" aria-hidden="true">
              <path
                d="M4 10h11m-4.5-4.5L15 10l-4.5 4.5"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.7"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            Sign in with Roblox
          </Link>
          <button
            className="nav-toggle"
            type="button"
            aria-controls="nav-links"
            aria-expanded={open}
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((value) => !value)}
          >
            <span />
            <span />
            <span />
          </button>
        </div>
      </nav>
    </header>
  );
}
