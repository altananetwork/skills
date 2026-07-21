import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { CopyButton } from "../components/CopyButton";
import { ClaudeIcon, CursorIcon, GeminiIcon, OpenAIIcon } from "../components/AgentIcons";
import { parseSkill, PLAY_ICONS, type ParsedSkill } from "../lib/parseSkill";
import {
  chainLabel,
  fetchRegistry,
  fetchSkillMd,
  formatDate,
  hash8,
  logoUrl,
  REPO_URL,
  type Entry,
} from "../lib/registry";

const TABS: { key: string; label: string; icon: () => JSX.Element; cmd: string }[] = [
  { key: "claude", label: "Claude Code", icon: () => <ClaudeIcon />, cmd: "claude mcp add altana -- bunx @altananetwork/mcp" },
  { key: "cursor", label: "Cursor", icon: () => <CursorIcon />, cmd: "cursor: add MCP server @altananetwork/mcp (Settings, MCP)" },
  { key: "codex", label: "Codex", icon: () => <OpenAIIcon />, cmd: "codex mcp add altana -- bunx @altananetwork/mcp" },
  { key: "gemini", label: "Gemini CLI", icon: () => <GeminiIcon />, cmd: "gemini mcp add altana -- bunx @altananetwork/mcp" },
];

export function SkillDetail() {
  const { id = "" } = useParams();
  const [entry, setEntry] = useState<Entry | null>(null);
  const [parsed, setParsed] = useState<ParsedSkill | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "notfound">("loading");
  const [tab, setTab] = useState(0);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const entries = await fetchRegistry();
        const found = entries.find((e) => e.id === id) || null;
        if (!alive) return;
        if (!found) {
          setStatus("notfound");
          return;
        }
        setEntry(found);
        const md = await fetchSkillMd(id);
        if (!alive) return;
        setParsed(parseSkill(md));
        setStatus("ready");
      } catch {
        if (alive) setStatus("notfound");
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  if (status === "loading") {
    return (
      <div className="wrap">
        <div className="state">Loading skill…</div>
      </div>
    );
  }
  if (status === "notfound" || !entry) {
    return (
      <div className="wrap">
        <div className="state">
          That skill was not found. <Link to="/">Back to all skills</Link>
        </div>
      </div>
    );
  }

  const { url, square } = logoUrl(entry.id);
  const name = entry.name || parsed?.name || entry.id;
  const chain = chainLabel(entry.chain || "");
  const category = entry.category || "Skills";
  const may = entry.display?.may || [];
  const mayNot = entry.display?.mayNot || [];
  const exampleAsk = entry.display?.exampleAsk || `use ${name.toLowerCase()} for me`;
  const learns =
    parsed?.referenceIntro ||
    entry.description ||
    "What this skill teaches your agent is being finalized. Check back shortly.";
  const plays = parsed?.plays || [];
  const verifiedDate = formatDate(entry.verified?.date);

  return (
    <div className="wrap">
      <div className="crumb">
        <Link to="/">Skills</Link> / <Link to="/">{category}</Link> / <b>{name}</b>
      </div>

      <div className="head">
        <img className={square ? "plogo-lg sq" : "plogo-lg"} src={url} alt={name} />
        <div>
          <div className="d-title">{name}</div>
          <div className="d-sub">
            {chain}
            {entry.version ? ` · ${entry.version}` : ""}
          </div>
          <div className="pill-row">
            <span className="tag t-author">
              <img src="/assets/icon.svg" alt="" /> by {entry.publisher || "Altana"}
            </span>
          </div>
        </div>
      </div>

      <div className="layout">
        <div className="main">
          <div className="use-block" id="use">
            <div className="use-title">Use this skill</div>

            <div className="use-step-label">Step 1. Add Altana to your agent</div>
            <div className="tabs">
              {TABS.map((t, i) => (
                <button
                  key={t.key}
                  type="button"
                  className={i === tab ? "tab on" : "tab"}
                  onClick={() => setTab(i)}
                  title={t.label}
                  aria-label={t.label}
                >
                  {t.icon()}
                </button>
              ))}
            </div>
            <div className="cmd">
              <span className="cmd-text">{TABS[tab].cmd}</span>
              <CopyButton text={TABS[tab].cmd} />
            </div>

            <div className="use-step-label">Step 2. Then just ask</div>
            <div className="cmd">
              <span className="cmd-text">{exampleAsk}</span>
              <CopyButton text={exampleAsk} />
            </div>

            <div className="use-note">
              Your agent finds and verifies this skill by itself. Nothing to download.
            </div>
          </div>

          <div className="section-t">What your agent learns</div>
          <div className="ref-box">{learns}</div>

          <div className="section-t">Ready made plays it can run</div>
          {plays.length === 0 ? (
            <div className="ref-box">Plays for this skill are being finalized. Check back shortly.</div>
          ) : (
            plays.map((p, i) => (
              <div className="play" key={p.name + i}>
                <span className="play-ic">{PLAY_ICONS[i % PLAY_ICONS.length]}</span>
                <div>
                  <div className="play-name">{p.name}</div>
                  <div className="play-desc">{p.desc}</div>
                </div>
                {p.time ? <span className="play-time">{p.time}</span> : null}
              </div>
            ))
          )}
        </div>

        <div className="rail">
          <div className="panel">
            <div className="panel-t">What this skill may do</div>
            <ul className="scope-list">
              {may.map((m, i) => (
                <li key={"y" + i}>
                  <span className="ok"></span> {m}
                </li>
              ))}
              {mayNot.map((m, i) => (
                <li key={"n" + i}>
                  <span className="no">✕</span> {m}
                </li>
              ))}
            </ul>
            <div className="panel-note">
              Enforced by your Altana session, not by trust. Revoke any time with one click.
            </div>
          </div>

          <div className="panel">
            <div className="panel-t">Verification</div>
            <div className="verify-text">
              Every listed skill is tested by Altana on a fork of BNB mainnet before it appears here.
              {verifiedDate ? ` This version passed on ${verifiedDate}.` : ""}
            </div>
            <div className="signrow">
              Content hash<span className="v">{hash8(entry)}…</span>
            </div>
            {entry.path ? (
              <a
                className="gh-link"
                href={`${REPO_URL}/blob/main/${entry.path}`}
                target="_blank"
                rel="noreferrer"
              >
                View source on GitHub →
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
