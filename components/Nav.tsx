"use client";

import { useState } from "react";
import Link from "next/link";
import { site } from "@/lib/site";

const links = [
  { href: site.docsUrl, label: "Docs" },
  { href: site.explorerUrl, label: "Explorer" },
  { href: site.xpUrl, label: "XP" },
  { href: site.githubUrl, label: "GitHub" },
];

export function Nav() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header>
      {/* Brand accent, same three flat colors and ratio as the landing page. */}
      <div className="nav-accent" aria-hidden="true">
        <span style={{ flex: 6 }} />
        <span style={{ flex: 1.4 }} />
        <span style={{ flex: 1 }} />
      </div>
      <div className="wrap nav">
        <a href={site.parentUrl} className="logo" aria-label="Altana home">
          <img src="/assets/logo-dark.svg" alt="Altana" />
        </a>
        <button
          className="nav-toggle"
          aria-label="Open menu"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M3 12h18M3 18h18" />
          </svg>
        </button>
        <nav aria-label="Main" className={open ? "nav-links open" : "nav-links"}>
          {links.map((l) => (
            <a key={l.label} href={l.href} onClick={close}>
              {l.label}
            </a>
          ))}
          {/* Inside the link row rather than beside it, so it stacks into the
              menu panel on small screens instead of disappearing with it. */}
          <Link href="/submit" className="btn btn-primary btn-sm" onClick={close}>
            Submit a skill
          </Link>
        </nav>
      </div>
    </header>
  );
}
