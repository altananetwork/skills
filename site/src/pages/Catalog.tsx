import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AgentRow, SearchIcon } from "../components/AgentIcons";
import { chainLabel, fetchRegistry, logoUrl, type Entry } from "../lib/registry";

function AuthorTag({ entry }: { entry: Entry }) {
  return (
    <span className="tag t-author">
      <img src="/assets/icon.svg" alt="" /> by {entry.publisher || "Altana"}
    </span>
  );
}

function Card({ entry }: { entry: Entry }) {
  const { url, square } = logoUrl(entry.id);
  const navigate = useNavigate();
  return (
    <div
      className="card"
      role="link"
      tabIndex={0}
      onClick={(e) => {
        if ((e.target as HTMLElement).closest("a")) return;
        navigate(`/skill/${entry.id}`);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") navigate(`/skill/${entry.id}`);
      }}
    >
      <div className="card-top">
        <img className={square ? "plogo sq" : "plogo"} src={url} alt={entry.name || entry.id} />
        <div>
          <div className="card-name">{entry.name || entry.id}</div>
          <div className="card-chain">{chainLabel(entry.chain || "")}</div>
        </div>
      </div>
      <div className="desc">{entry.description || ""}</div>
      <div className="pill-row">
        <AuthorTag entry={entry} />
      </div>
      <div className="card-foot">
        <Link to={`/skill/${entry.id}`}>View skill →</Link>
        <Link className="use" to={`/skill/${entry.id}#use`}>
          Use skill
        </Link>
      </div>
    </div>
  );
}

export function Catalog() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");

  useEffect(() => {
    fetchRegistry().then(setEntries).catch(() => setError(true));
  }, []);

  const cats = useMemo(() => {
    const seen: string[] = [];
    for (const e of entries || []) {
      const c = e.category?.trim();
      if (c && !seen.includes(c)) seen.push(c);
    }
    return ["All", ...seen];
  }, [entries]);

  const filtered = useMemo(() => {
    if (!entries) return [];
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (cat !== "All" && (e.category || "") !== cat) return false;
      if (!q) return true;
      const hay = [e.name || "", e.description || "", ...(e.tags || [])].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [entries, query, cat]);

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
            Protocol know-how for AI agents, tested by Altana on forks of mainnet, always running
            inside limits you set.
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

          {error ? (
            <div className="empty">Could not load the catalog. Please refresh.</div>
          ) : !entries ? (
            <div className="empty">Loading skills…</div>
          ) : filtered.length === 0 ? (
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

      <section className="band">
        <div className="wrap">
          <div className="band-inner">
            <div>
              <h2>Publish your protocol's skill</h2>
              <p>
                One file. We test it with real agents, list it with its results, and show you the
                volume it drives.
              </p>
              <Link to="/submit" className="btn btn-primary">
                Submit a skill
              </Link>
            </div>
            <div className="band-steps">
              <div className="step">
                <span className="n">1</span>
                <b>Write it</b>
                <span>One SKILL.md with your protocol's know-how and plays</span>
              </div>
              <div className="step">
                <span className="n">2</span>
                <b>We test it</b>
                <span>Real agents trade with it on a private copy of the chain</span>
              </div>
              <div className="step">
                <span className="n">3</span>
                <b>It's live</b>
                <span>Every AI agent can find and use it, safely</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
