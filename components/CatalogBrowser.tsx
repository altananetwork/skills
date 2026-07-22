"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AgentRow, SearchIcon } from "./AgentIcons";
import { categoriesOf, chainLabel, logoUrl, matches, type Entry } from "@/lib/registry";

function Card({ entry }: { entry: Entry }) {
  const { url, square } = logoUrl(entry.id);
  const router = useRouter();
  const href = `/skill/${entry.id}`;
  return (
    <div
      className="card"
      role="link"
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) return;
        router.push(href);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") router.push(href);
      }}
    >
      <div className="card-top">
        <img
          className={square ? "plogo sq" : "plogo"}
          src={url}
          alt={entry.name || entry.id}
        />
        <div>
          <div className="card-name">{entry.name || entry.id}</div>
          <div className="card-chain">{chainLabel(entry.chain || "")}</div>
        </div>
      </div>
      <div className="desc">{entry.description || ""}</div>
      <div className="pill-row">
        <span className="tag t-author">
          <img src="/assets/icon.svg" alt="" /> by {entry.publisher || "Altana"}
        </span>
      </div>
      <div className="card-foot">
        <Link href={href}>View skill →</Link>
        <Link className="use" href={`${href}#use`}>
          Use skill
        </Link>
      </div>
    </div>
  );
}

/**
 * The search and filter island. Every card is server rendered into the HTML
 * before this hydrates, so a crawler sees the full catalog; the state here only
 * ever hides rows.
 */
export function CatalogBrowser({ entries }: { entries: Entry[] }) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");

  const cats = useMemo(() => categoriesOf(entries), [entries]);
  const filtered = useMemo(
    () => entries.filter((e) => matches(e, query, cat)),
    [entries, query, cat],
  );

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>
            Skills your agent
            <br />
            can trust
          </h1>
          <p className="intro">
            Protocol know-how for AI agents, tested by Altana on forks of mainnet, always
            running inside limits you set.
          </p>
          <div className="mcp-search">
            <SearchIcon />
            <input
              className="fn"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="swap tokens on BNB"
              aria-label="Search skills"
            />
            <span className="hint">your agent searches this catalog by itself</span>
          </div>
          <AgentRow />
        </div>
      </section>

      <section className="shelf">
        <div className="wrap">
          <div className="filters">
            {cats.map((c) => (
              <button
                key={c}
                type="button"
                className={c === cat ? "chip on" : "chip"}
                onClick={() => setCat(c)}
              >
                {c}
              </button>
            ))}
          </div>

          {filtered.length === 0 ? (
            <div className="empty">No skills match your search yet.</div>
          ) : (
            <div className="grid">
              {filtered.map((e) => (
                <Card key={e.id} entry={e} />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
