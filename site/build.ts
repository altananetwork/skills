#!/usr/bin/env bun
/**
 * Altana Skills catalog: static site generator.
 *
 *   bun site/build.ts
 *
 * Reads ../index.json (registry of published skills) and ../skills/<id>/SKILL.md,
 * emits a fully self-contained static site into site/dist/:
 *   - index.html            the catalog (shelf)
 *   - <skill-id>.html       one detail page per skill
 *   - vercel.json           { cleanUrls: true }
 *
 * Every image is inlined as a base64 data URI. The only external request is the
 * Google Fonts stylesheet for Inter Tight (allowed).
 *
 * Design is a 1:1 port of the two hand-built reference pages under
 * Altana-GTM/design/skills/. Brand rules (non-negotiable): no eyebrows, no
 * monospace, no em dashes.
 */

import { CryptoHasher } from "bun";

const ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, ""); // repo root
const SITE = `${ROOT}/site`;
const ASSETS = `${SITE}/assets`;
const DIST = `${SITE}/dist`;

// ----------------------------------------------------------------------------
// helpers
// ----------------------------------------------------------------------------

function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const _assetCache = new Map<string, string>();
function assetDataUri(file: string): string {
  if (_assetCache.has(file)) return _assetCache.get(file)!;
  const path = `${ASSETS}/${file}`;
  const bytes = require("fs").readFileSync(path);
  const b64 = Buffer.from(bytes).toString("base64");
  const mime = file.endsWith(".svg") ? "image/svg+xml" : file.endsWith(".png") ? "image/png" : "application/octet-stream";
  const uri = `data:${mime};base64,${b64}`;
  _assetCache.set(file, uri);
  return uri;
}

function readIfExists(path: string): string | null {
  try {
    return require("fs").readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

function sha256hex(input: string | Uint8Array): string {
  const h = new CryptoHasher("sha256");
  h.update(input);
  return h.digest("hex");
}

// Map a skill id to its logo asset. icon.svg is a square glyph and renders with
// softened corners rather than a full circle.
function chainLabel(c: string): string {
  const m: Record<string, string> = { bnb: "BNB Chain", multi: "Multi chain", eth: "Ethereum", base: "Base" };
  return m[c] ?? c;
}

function logoFor(id: string): { file: string; square: boolean } {
  if (id.startsWith("pancakeswap")) return { file: "cake.png", square: false };
  if (id.startsWith("four")) return { file: "fourmeme.png", square: false };
  if (id.startsWith("lista")) return { file: "lista.png", square: false };
  if (id.startsWith("aave")) return { file: "aave.png", square: false };
  if (id.startsWith("dexscreener")) return { file: "dexscreener.png", square: false };
  if (id.startsWith("venus")) return { file: "xvs.png", square: false };
  if (id.startsWith("aster")) return { file: "aster.png", square: false };
  if (id.startsWith("x402")) return { file: "icon.svg", square: true };
  if (id.startsWith("aveai")) return { file: "icon.svg", square: true };
  return { file: "icon.svg", square: true };
}

const PLAY_ICONS = ["↗", "↘", "⇄", "⏱", "◆", "●", "▲", "◇"];

// ----------------------------------------------------------------------------
// SKILL.md parsing (Agent Skills format, parsed defensively)
// ----------------------------------------------------------------------------

interface Play {
  name: string;
  desc: string;
  time: string | null;
}
interface ParsedSkill {
  name: string | null;
  description: string | null;
  referenceIntro: string | null;
  plays: Play[];
}

function parseSkill(md: string | null): ParsedSkill {
  const empty: ParsedSkill = { name: null, description: null, referenceIntro: null, plays: [] };
  if (!md) return empty;

  // frontmatter
  let name: string | null = null;
  let description: string | null = null;
  let body = md;
  const fm = md.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (fm) {
    body = md.slice(fm[0].length);
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^(\w[\w-]*):\s*(.*)$/);
      if (!m) continue;
      const key = m[1].toLowerCase();
      const val = m[2].trim().replace(/^["']|["']$/g, "");
      if (key === "name") name = val;
      else if (key === "description") description = val;
    }
  }

  // "## Reference" intro: first prose paragraph before any deeper heading/table.
  let referenceIntro: string | null = null;
  const refMatch = body.match(/^##\s+Reference\s*$/im);
  if (refMatch && refMatch.index !== undefined) {
    const after = body.slice(refMatch.index + refMatch[0].length);
    const stop = after.search(/^#{2,3}\s+/m);
    const block = stop === -1 ? after : after.slice(0, stop);
    const para: string[] = [];
    for (const raw of block.split("\n")) {
      const line = raw.trim();
      if (!line) {
        if (para.length) break; // end of first paragraph
        continue;
      }
      if (line.startsWith("#") || line.startsWith("|") || line.startsWith("-")) {
        if (para.length) break;
        continue;
      }
      para.push(line);
    }
    if (para.length) referenceIntro = para.join(" ");
  }

  // "## Playbook" -> "### Play: <name>" subsections.
  const plays: Play[] = [];
  const pbMatch = body.match(/^##\s+Playbook\s*$/im);
  if (pbMatch && pbMatch.index !== undefined) {
    let region = body.slice(pbMatch.index + pbMatch[0].length);
    const nextH2 = region.search(/^##\s+(?!#)/m);
    if (nextH2 !== -1) region = region.slice(0, nextH2);
    const chunks = region.split(/^###\s+Play:\s*/im).slice(1);
    for (const chunk of chunks) {
      const lines = chunk.split("\n");
      const playName = (lines.shift() || "").trim();
      if (!playName) continue;
      let desc = "";
      let time: string | null = null;
      const para: string[] = [];
      for (const raw of lines) {
        const line = raw.trim();
        const tm = line.match(/^\*\*Typical time:\*\*\s*(.+)$/i);
        if (tm) {
          time = tm[1].trim();
          continue;
        }
        if (!line) {
          if (para.length) break;
          continue;
        }
        if (/^\d+\.\s/.test(line) || line.startsWith("-") || line.startsWith("#") || line.startsWith("|")) {
          if (para.length) break;
          continue;
        }
        para.push(line);
      }
      desc = para.join(" ");
      plays.push({ name: playName, desc, time });
    }
  }

  return { name, description, referenceIntro, plays };
}

// ----------------------------------------------------------------------------
// registry entry -> resolved view model
// ----------------------------------------------------------------------------

interface Entry {
  id: string;
  name?: string;
  chain?: string;
  category?: string;
  description?: string;
  tags?: string[];
  publisher?: string;
  version?: string;
  path?: string;
  sha256?: string;
  scope?: { contracts?: string[]; spendCapSuggested?: string };
  verified?: { method?: string; date?: string };
  display?: { may?: string[]; mayNot?: string[]; exampleAsk?: string };
}

function authorTag(entry: Entry): string {
  const nm = entry.publisher || "Altana";
  return `<span class="tag t-author"><img src="${assetDataUri("icon.svg")}" alt=""> by ${esc(nm)}</span>`;
}

// "2026-07-21" -> "July 21, 2026"
function formatDate(iso?: string): string {
  if (!iso) return "";
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return iso;
  const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const [, y, mo, d] = m;
  return `${months[Number(mo) - 1]} ${Number(d)}, ${y}`;
}

// shared nav + footer
function navHtml(activeIsSkills: boolean, skillsHref: string): string {
  return `<header>
  <div class="wrap nav">
    <a href="${skillsHref}" class="logo" aria-label="Altana home"><img src="${assetDataUri("logo-dark.svg")}" alt="Altana"></a>
    <nav class="nav-links">
      <a href="${skillsHref}"${activeIsSkills ? ' class="active"' : ""}>Skills</a>
      <a href="#">Docs</a>
      <a href="#">Arena</a>
      <a href="#">Explorer</a>
    </nav>
    <div class="nav-cta">
      <a href="#" class="btn btn-ghost btn-sm">Submit a skill</a>
      <a href="#" class="btn btn-primary btn-sm">Open app</a>
    </div>
  </div>
</header>`;
}

function footerHtml(): string {
  return `<footer>
  <div class="wrap foot">
    <img src="${assetDataUri("logo-white.svg")}" alt="Altana">
    <nav>
      <a href="#">Docs</a><a href="#">GitHub</a><a href="#">X</a><a href="#">Privacy</a>
    </nav>
    <div class="copy">© 2026 Altana Network</div>
  </div>
</footer>`;
}

function headHtml(title: string, css: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(title)}</title>
<link rel="icon" href="${assetDataUri("icon.svg")}">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;500;600&display=swap" rel="stylesheet">
<style>
${css}
</style>
</head>
<body>`;
}

// ----------------------------------------------------------------------------
// CSS (ported verbatim from the reference pages)
// ----------------------------------------------------------------------------

const CSS_BASE = `  :root{
    --blue:#3665e4; --blue-soft:#cbd6f7; --blue-tint:#ebf0fc; --blue-deep:#2b53c4;
    --yellow:#f2cb45; --orange:#e2622e;
    --ink:#0a0a0a; --critical:#d62b34; --fog:#f3f4f6; --line:#e4e5e7;
    --muted:#8a8a85; --body:#3a3a37;
  }
  *{margin:0;padding:0;box-sizing:border-box}
  html{scroll-behavior:smooth}
  body{font-family:"Inter Tight",system-ui,sans-serif;font-weight:400;background:#fff;color:var(--ink);letter-spacing:-0.003em;-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
  a{text-decoration:none;color:inherit}
  .wrap{margin:0 auto;width:100%;max-width:1440px;padding:0 40px}
  @media(max-width:1024px){.wrap{padding:0 32px}}
  @media(max-width:640px){.wrap{padding:0 20px}}

  /* nav */
  header{position:sticky;top:0;z-index:50;border-bottom:1px solid var(--line);background:rgba(255,255,255,.9);backdrop-filter:blur(16px)}
  .nav{display:flex;height:72px;align-items:center;justify-content:space-between}
  .nav .logo img{height:24px;width:auto;display:block}
  .nav-links{display:flex;gap:28px;align-items:center}
  .nav-links a{font-size:15px;font-weight:500;color:var(--body);white-space:nowrap}
  .nav-links a:hover{color:var(--ink)}
  .nav-links a.active{color:var(--blue)}
  .nav-cta{display:flex;gap:10px;align-items:center}
  .btn{display:inline-flex;min-height:44px;align-items:center;gap:8px;border-radius:8px;border:1px solid transparent;padding:13px 24px;font-size:15px;font-weight:500;transition:all .15s}
  .btn-primary{background:var(--blue);color:#fff}
  .btn-primary:hover{background:var(--blue-deep)}
  .btn-ghost{border-color:var(--line);color:var(--ink)}
  .btn-ghost:hover{border-color:var(--ink)}
  .btn-sm{min-height:0;padding:8px 18px;font-size:14.5px}
  @media(max-width:640px){.nav-links{display:none}}`;

const CSS_FOOTER = `  /* footer */
  footer{border-top:1px solid #232320;background:var(--ink);color:#8a8a85}
  .foot{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:20px;padding:30px 0 34px}
  .foot img{height:18px;width:auto;display:block}
  .foot nav{display:flex;flex-wrap:wrap;gap:22px}
  .foot nav a{font-size:14px;color:#b9b9b4}
  .foot nav a:hover{color:#fff}
  .foot .copy{font-size:12.5px}`;

const CSS_INDEX = `${CSS_BASE}

  /* hero */
  .hero{padding:88px 0 56px}
  h1{font-size:clamp(40px,5.4vw,68px);font-weight:600;letter-spacing:-.03em;line-height:1.02}
  .intro{margin-top:14px;max-width:620px;font-size:17px;line-height:1.65;color:var(--body)}
  .mcp-search{margin-top:32px;display:flex;align-items:center;gap:12px;max-width:640px;background:#fff;border:1px solid var(--blue-soft);border-radius:12px;padding:15px 18px;box-shadow:0 1px 8px rgba(54,101,228,.08)}
  .mcp-search svg{width:17px;height:17px;flex:none;color:var(--blue)}
  .mcp-search .fn{font-size:15px;color:var(--ink)}
  .mcp-search .hint{margin-left:auto;font-size:12px;color:var(--muted);white-space:nowrap}
  @media(max-width:640px){.mcp-search .hint{display:none}}
  .agents{margin-top:30px;display:flex;align-items:center;gap:22px;flex-wrap:wrap}
  .agents-label{font-size:12.5px;color:var(--muted)}
  .agents-row{display:flex;align-items:center;gap:22px;flex-wrap:wrap}
  .agent{display:inline-flex;align-items:center;gap:8px;font-size:14px;font-weight:500;color:var(--body)}
  .agent svg{height:18px;width:18px;display:block}

  /* filters + grid */
  .shelf{border-top:1px solid var(--line);padding:44px 0 72px}
  .filters{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:28px}
  .chip{font-size:12.5px;font-weight:500;border:1px solid var(--line);border-radius:999px;padding:7px 15px;color:var(--body);cursor:pointer}
  .chip.on{background:var(--ink);border-color:var(--ink);color:#fff}
  .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
  @media(max-width:1024px){.grid{grid-template-columns:repeat(2,1fr)}}
  @media(max-width:640px){.grid{grid-template-columns:1fr}}
  .card{display:flex;flex-direction:column;gap:16px;border:1px solid var(--line);border-radius:12px;background:#fff;padding:30px;transition:border-color .15s}
  .card:hover{border-color:var(--ink)}
  .card-top{display:flex;align-items:center;gap:14px}
  .plogo{width:46px;height:46px;border-radius:50%;flex:none;display:block}
  .card-name{font-size:21px;font-weight:600;letter-spacing:-.02em;line-height:1.2}
  .card-chain{margin-top:3px;font-size:13px;color:var(--muted)}
  .desc{font-size:15.5px;line-height:1.6;color:var(--body);min-height:48px}
  .pill-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  .tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;letter-spacing:.02em;border-radius:999px;padding:6px 12px}
  .t-verified{background:var(--ink);color:#fff}
  .t-author{background:var(--fog);color:#6a6a64}
  .t-author img{width:15px;height:15px;border-radius:50%}
  .card-foot{margin-top:auto;display:flex;align-items:center;border-top:1px solid var(--line);padding-top:16px;font-size:14px;font-weight:500;color:var(--blue)}
  .card:hover .card-foot{color:var(--blue-deep)}

  /* publish band */
  .band{border-top:1px solid var(--line);padding:72px 0}
  .band-inner{display:flex;align-items:center;gap:40px;border:1px solid var(--blue-soft);background:var(--blue-tint);border-radius:12px;padding:40px 44px}
  .band h2{font-size:clamp(24px,2.6vw,32px);font-weight:600;letter-spacing:-.03em}
  .band p{margin-top:10px;max-width:480px;font-size:15.5px;line-height:1.6;color:var(--body)}
  .band .btn{margin-top:22px}
  .band-steps{margin-left:auto;display:flex;gap:16px}
  .step{width:170px;background:#fff;border:1px solid var(--line);border-radius:12px;padding:18px}
  .step .n{display:inline-flex;width:22px;height:22px;border-radius:6px;background:var(--blue);color:#fff;font-size:12px;font-weight:600;align-items:center;justify-content:center;margin-bottom:12px}
  .step b{display:block;font-size:14px;font-weight:600}
  .step span{display:block;margin-top:5px;font-size:12.5px;line-height:1.5;color:var(--muted)}
  @media(max-width:1024px){.band-inner{flex-direction:column;align-items:flex-start}.band-steps{margin-left:0}}
  @media(max-width:640px){.band-steps{flex-direction:column;width:100%}.step{width:100%}}

${CSS_FOOTER}`;

const CSS_DETAIL = `${CSS_BASE}

  .crumb{padding:26px 0 0;font-size:13px;color:var(--muted)}
  .crumb a:hover{color:var(--ink)}
  .crumb b{color:var(--ink);font-weight:500}

  .head{display:flex;align-items:center;gap:20px;padding:26px 0 34px}
  .plogo-lg{width:64px;height:64px;border-radius:50%;flex:none}
  .d-title{font-size:clamp(28px,3.4vw,40px);font-weight:600;letter-spacing:-.03em}
  .d-sub{margin-top:4px;font-size:13.5px;color:var(--muted)}
  .pill-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:12px}
  .tag{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;letter-spacing:.02em;border-radius:999px;padding:6px 12px}
  .t-verified{background:var(--ink);color:#fff}
  .t-author{background:var(--fog);color:#6a6a64}
  .t-author img{width:15px;height:15px;border-radius:50%}

  .layout{display:grid;grid-template-columns:1fr 400px;gap:48px;padding-bottom:72px}
  @media(max-width:1024px){.layout{grid-template-columns:1fr}}

  .section-t{font-size:21px;font-weight:600;letter-spacing:-.02em;color:var(--ink);margin:36px 0 14px}
  .main > .section-t:first-child{margin-top:0}
  .ref-box{border:1px solid var(--line);border-radius:12px;padding:24px;font-size:15.5px;line-height:1.65;color:var(--body)}

  .play{display:flex;align-items:center;gap:16px;border:1px solid var(--line);border-radius:12px;padding:17px 20px;margin-bottom:10px;background:#fff}
  .play-ic{width:36px;height:36px;border-radius:9px;background:var(--blue-tint);color:var(--blue-deep);display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:600;flex:none}
  .play-name{font-size:16px;font-weight:600;letter-spacing:-.01em}
  .play-desc{margin-top:2px;font-size:14px;line-height:1.5;color:var(--body)}
  .play-time{margin-left:auto;font-size:12px;font-weight:500;letter-spacing:.02em;color:var(--blue);background:var(--blue-tint);border-radius:999px;padding:5px 12px;white-space:nowrap}
  .play-tag{font-size:11px;font-weight:500;color:var(--ink);background:var(--yellow);border-radius:999px;padding:3px 9px;margin-left:8px;letter-spacing:.02em}

  .install{font-size:14.5px;background:var(--ink);color:#fff;border-radius:12px;padding:22px 24px;line-height:1.9}
  .install .c{color:#8a8a85}
  .install b{font-weight:500}

  .rail .panel{border:1px solid var(--line);border-radius:12px;padding:24px;margin-bottom:20px}
  .panel-t{font-size:16px;font-weight:600;letter-spacing:-.01em;color:var(--ink);margin-bottom:14px}
  .test-head b{display:block;font-size:18px;font-weight:600;letter-spacing:-.01em;color:var(--ink)}
  .test-head span{display:block;margin-top:6px;font-size:13.5px;line-height:1.6;color:var(--muted)}

  .scope-list{font-size:14.5px;color:var(--body)}
  .scope-list li{list-style:none;display:flex;gap:11px;padding:7px 0;align-items:baseline;line-height:1.5}
  .scope-list .ok{width:8px;height:8px;border-radius:50%;background:var(--blue);flex:none;position:relative;top:-1px}
  .scope-list .no{color:var(--critical);font-weight:600;flex:none}
  .panel-note{margin-top:12px;font-size:12.5px;color:var(--muted);line-height:1.55}
  .signrow{font-size:15px;font-weight:500}
  .signrow .v{color:var(--blue);font-weight:600;margin-left:6px}

${CSS_FOOTER}`;

// ----------------------------------------------------------------------------
// page renderers
// ----------------------------------------------------------------------------

function renderCard(entry: Entry): string {
  const { file, square } = logoFor(entry.id);
  const styleAttr = square ? ' style="border-radius:12px"' : "";
  const author = authorTag(entry);
  return `      <a class="card" href="${esc(entry.id)}.html">
        <div class="card-top">
          <img class="plogo" src="${assetDataUri(file)}" alt="${esc(entry.name || entry.id)}"${styleAttr}>
          <div><div class="card-name">${esc(entry.name || entry.id)}</div><div class="card-chain">${esc(chainLabel(entry.chain || ""))}</div></div>
        </div>
        <div class="desc">${esc(entry.description || "")}</div>
        <div class="pill-row">
          <span class="tag t-verified">✓ Tested</span>${author ? "\n          " + author : ""}
        </div>
        <div class="card-foot">View skill →</div>
      </a>`;
}

function renderIndex(entries: Entry[]): string {
  // filter chips derived from categories present, in first-seen order
  const cats: string[] = [];
  for (const e of entries) {
    const c = e.category?.trim();
    if (c && !cats.includes(c)) cats.push(c);
  }
  const chips = [`<span class="chip on">All</span>`, ...cats.map((c) => `<span class="chip">${esc(c)}</span>`)].join("");
  const cards = entries.map(renderCard).join("\n");

  return `${headHtml("Skills · Altana", CSS_INDEX)}
${navHtml(true, "index.html")}

<section class="hero">
  <div class="wrap">
    <h1>Skills your agent<br>can trust</h1>
    <p class="intro">Protocol know-how for AI agents, tested by Altana on forks of mainnet, always running inside limits you set.</p>
    <div class="mcp-search">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/></svg>
      <span class="fn">swap tokens on BNB</span>
      <span class="hint">your agent searches this catalog by itself</span>
    </div>
    <div class="agents">
      <span class="agents-label">Works with the agents you already use</span>
      <div class="agents-row">
        <span class="agent"><svg viewBox="0 0 24 24" fill="#D97757" xmlns="http://www.w3.org/2000/svg"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>Claude</span>
        <span class="agent"><svg viewBox="0 0 2406 2406" xmlns="http://www.w3.org/2000/svg"><path id="gpt-k" d="M1107.3 299.1c-197.999 0-373.9 127.3-435.2 315.3L650 743.5v427.9c0 21.4 11 40.4 29.4 51.4l344.5 198.515V833.3h.1v-27.9L1372.7 604c33.715-19.52 70.44-32.857 108.47-39.828L1447.6 450.3C1361 353.5 1237.1 298.5 1107.3 299.1zm0 117.5-.6.6c79.699 0 156.3 27.5 217.6 78.4-2.5 1.2-7.4 4.3-11 6.1L952.8 709.3c-18.4 10.4-29.4 30-29.4 51.4V1248l-155.1-89.4V755.8c-.1-187.099 151.601-338.9 339-339.2z" fill="#0a0a0a"/><use href="#gpt-k" transform="rotate(60 1203 1203)"/><use href="#gpt-k" transform="rotate(120 1203 1203)"/><use href="#gpt-k" transform="rotate(180 1203 1203)"/><use href="#gpt-k" transform="rotate(240 1203 1203)"/><use href="#gpt-k" transform="rotate(300 1203 1203)"/></svg>ChatGPT</span>
        <span class="agent"><svg viewBox="0 0 24 24" fill="#3186FF" xmlns="http://www.w3.org/2000/svg"><path d="M11.04 19.32Q12 21.51 12 24q0-2.49.93-4.68.96-2.19 2.58-3.81t3.81-2.55Q21.51 12 24 12q-2.49 0-4.68-.93a12.3 12.3 0 0 1-3.81-2.58 12.3 12.3 0 0 1-2.58-3.81Q12 2.49 12 0q0 2.49-.96 4.68-.93 2.19-2.55 3.81a12.3 12.3 0 0 1-3.81 2.58Q2.49 12 0 12q2.49 0 4.68.96 2.19.93 3.81 2.55t2.55 3.81"/></svg>Gemini</span>
        <span class="agent"><svg viewBox="0 0 24 24" fill="#0a0a0a" xmlns="http://www.w3.org/2000/svg"><path d="M11.503.131 1.891 5.678a.84.84 0 0 0-.42.726v11.188c0 .3.162.575.42.724l9.609 5.55a1 1 0 0 0 .998 0l9.61-5.55a.84.84 0 0 0 .42-.724V6.404a.84.84 0 0 0-.42-.726L12.497.131a1.01 1.01 0 0 0-.996 0M2.657 6.338h18.55c.263 0 .43.287.297.515L12.23 22.918c-.062.107-.229.064-.229-.06V12.335a.59.59 0 0 0-.295-.51l-9.11-5.257c-.109-.063-.064-.23.061-.23"/></svg>Cursor</span>
      </div>
    </div>
  </div>
</section>

<section class="shelf">
  <div class="wrap">
    <div class="filters">
      ${chips}
    </div>
    <div class="grid">
${cards}
    </div>
  </div>
</section>

<section class="band">
  <div class="wrap">
    <div class="band-inner">
      <div>
        <h2>Publish your protocol's skill</h2>
        <p>One file. We test it with real agents, list it with its results, and show you the volume it drives.</p>
        <a href="#" class="btn btn-primary">Submit a skill</a>
      </div>
      <div class="band-steps">
        <div class="step"><span class="n">1</span><b>Write it</b><span>One SKILL.md with your protocol's know-how and plays</span></div>
        <div class="step"><span class="n">2</span><b>We test it</b><span>Real agents trade with it on a private copy of the chain</span></div>
        <div class="step"><span class="n">3</span><b>It's live</b><span>Every AI agent can find and use it, safely</span></div>
      </div>
    </div>
  </div>
</section>

${footerHtml()}
</body>
</html>`;
}

function renderPlays(plays: Play[], mostUsed?: string): string {
  if (!plays.length) {
    return `      <div class="ref-box">Plays for this skill are being finalized. Check back shortly.</div>`;
  }
  return plays
    .map((p, i) => {
      const ic = PLAY_ICONS[i % PLAY_ICONS.length];
      const tag = mostUsed && p.name === mostUsed ? ` <span class="play-tag">most used</span>` : "";
      const time = p.time ? `\n        <span class="play-time">${esc(p.time)}</span>` : "";
      return `      <div class="play">
        <span class="play-ic">${ic}</span>
        <div><div class="play-name">${esc(p.name)}${tag}</div><div class="play-desc">${esc(p.desc)}</div></div>${time}
      </div>`;
    })
    .join("\n");
}

function renderDetail(entry: Entry, parsed: ParsedSkill, hash8: string): string {
  const { file, square } = logoFor(entry.id);
  const headStyle = square ? ' style="border-radius:12px"' : "";
  const name = entry.name || parsed.name || entry.id;
  const chain = chainLabel(entry.chain || "");
  const version = entry.version ? ` · ${esc(entry.version)}` : "";
  const category = entry.category || "Skills";

  const learns =
    parsed.referenceIntro ||
    entry.description ||
    "What this skill teaches your agent is being finalized. Check back shortly.";

  const may = entry.display?.may || [];
  const mayNot = entry.display?.mayNot || [];
  const scopeItems =
    may.map((m) => `          <li><span class="ok"></span> ${esc(m)}</li>`).join("\n") +
    (may.length && mayNot.length ? "\n" : "") +
    mayNot.map((m) => `          <li><span class="no">✕</span> ${esc(m)}</li>`).join("\n");

  const exampleAsk = entry.display?.exampleAsk || `use ${name.toLowerCase()} for me`;

  const testedDate = formatDate(entry.verified?.date);
  const testedLine = testedDate
    ? `Verified by Altana on a fork of BNB mainnet before listing, ${esc(testedDate)}`
    : `Verified by Altana on a fork of BNB mainnet before listing`;

  return `${headHtml(`${name} · Skills · Altana`, CSS_DETAIL)}
${navHtml(true, "index.html")}

<div class="wrap">
  <div class="crumb"><a href="index.html">Skills</a> / <a href="index.html">${esc(category)}</a> / <b>${esc(name)}</b></div>

  <div class="head">
    <img class="plogo-lg" src="${assetDataUri(file)}" alt="${esc(name)}"${headStyle}>
    <div>
      <div class="d-title">${esc(name)}</div>
      <div class="d-sub">${esc(chain)}${version}</div>
      <div class="pill-row">
        <span class="tag t-verified">✓ Tested</span>${authorTag(entry) ? "\n        " + authorTag(entry) : ""}
      </div>
    </div>
  </div>

  <div class="layout">
    <div class="main">
      <div class="section-t">What your agent learns</div>
      <div class="ref-box">
        ${esc(learns)}
      </div>

      <div class="section-t">Ready made plays it can run</div>
${renderPlays(parsed.plays)}

      <div class="section-t">Use it</div>
      <div class="install">
        <span class="c">Works in Claude Code, Cursor, Codex and Gemini CLI.</span><br>
        Add Altana to your agent: <b>claude mcp add altana</b><br>
        <span class="c">Then just ask:</span><br>
        <b>"${esc(exampleAsk)}"</b>
      </div>
    </div>

    <div class="rail">
      <div class="panel">
        <div class="panel-t">Testing</div>
        <div class="test-head">
          <b>Fork tested</b>
          <span>${testedLine}</span>
        </div>
      </div>

      <div class="panel">
        <div class="panel-t">What this skill may do</div>
        <ul class="scope-list">
${scopeItems}
        </ul>
        <div class="panel-note">Enforced by your Altana session, not by trust. Revoke any time with one click.</div>
      </div>

      <div class="panel">
        <div class="panel-t">Integrity</div>
        <div class="signrow">Content hash<span class="v">${esc(hash8)}</span></div>
        <div class="panel-note">Content hash pinned in the registry. Your agent verifies the fetched skill against this hash before use.</div>
      </div>
    </div>
  </div>
</div>

${footerHtml()}
</body>
</html>`;
}

// ----------------------------------------------------------------------------
// build
// ----------------------------------------------------------------------------

async function main() {
  const fs = require("fs");

  const indexPath = `${ROOT}/index.json`;
  const raw = readIfExists(indexPath);
  if (!raw) {
    console.error(`No index.json found at ${indexPath}. Nothing to build.`);
    process.exit(1);
  }
  let registry: any;
  try {
    registry = JSON.parse(raw);
  } catch (e) {
    console.error(`index.json is not valid JSON: ${(e as Error).message}`);
    process.exit(1);
  }
  const entries: Entry[] = Array.isArray(registry) ? registry : registry.skills || [];
  if (!entries.length) {
    console.error("index.json contains no skill entries.");
    process.exit(1);
  }

  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });

  // catalog
  fs.writeFileSync(`${DIST}/index.html`, renderIndex(entries));

  // detail pages
  for (const entry of entries) {
    if (!entry.id) {
      console.warn("Skipping entry with no id.");
      continue;
    }
    const mdPath = `${ROOT}/skills/${entry.id}/SKILL.md`;
    const md = readIfExists(mdPath);
    const parsed = parseSkill(md);

    // content hash: prefer the registry sha256, else hash the SKILL.md bytes, else the id
    let fullHash: string;
    if (entry.sha256) fullHash = entry.sha256.replace(/^0x/, "");
    else if (md != null) fullHash = sha256hex(fs.readFileSync(mdPath));
    else fullHash = sha256hex(entry.id);
    const hash8 = fullHash.slice(0, 8);

    fs.writeFileSync(`${DIST}/${entry.id}.html`, renderDetail(entry, parsed, hash8));
  }

  // vercel static config
  fs.writeFileSync(`${DIST}/vercel.json`, JSON.stringify({ cleanUrls: true }, null, 2) + "\n");

  console.log(`Built ${entries.length} skill page(s) + catalog into ${DIST}`);
  console.log(`  index.html`);
  for (const e of entries) if (e.id) console.log(`  ${e.id}.html`);
  console.log(`  vercel.json`);
}

main();
