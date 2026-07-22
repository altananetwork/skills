"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { site } from "@/lib/site";

export function Nav() {
  const pathname = usePathname();
  return (
    <header>
      <div className="wrap nav">
        <Link href="/" className="logo" aria-label="Altana home">
          <img src="/assets/logo-dark.svg" alt="Altana" />
        </Link>
        <nav className="nav-links">
          <Link href="/" className={pathname === "/" ? "active" : undefined}>
            Skills
          </Link>
          <a href={site.docsUrl}>Docs</a>
          <a href={site.explorerUrl}>Explorer</a>
          <a href={site.githubUrl}>GitHub</a>
        </nav>
        <div className="nav-cta">
          <Link href="/submit" className="btn btn-ghost btn-sm">
            Submit a skill
          </Link>
          <a href={site.docsUrl} className="btn btn-primary btn-sm">
            Start building
          </a>
        </div>
      </div>
    </header>
  );
}
