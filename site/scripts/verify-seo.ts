#!/usr/bin/env bun
/**
 * Build gate. Asserts, from the built output alone, that every route ships real
 * HTML with unique correct metadata and structured data, and that the machine
 * readable surfaces match the registry.
 *
 * This repo has no typecheck step in the build, so this is the only automated
 * gate between a regression and production. It runs last in `bun run build`, so
 * a failure fails the Vercel deploy instead of shipping.
 *
 *   bun run scripts/verify-seo.ts
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";

const SITE = resolve(import.meta.dir, "..");
const REPO = resolve(SITE, "..");
const OUT = resolve(SITE, ".next", "server", "app");
const PUBLIC = resolve(SITE, "public");
const ORIGIN = "https://skills.altana.network";

let failures = 0;
let checks = 0;

function ok(name: string, detail = "") {
  checks++;
  console.log(`  pass  ${name}${detail ? `  ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  checks++;
  failures++;
  console.error(`  FAIL  ${name}\n        ${detail}`);
}
function assert(cond: boolean, name: string, detail: string, pass = "") {
  cond ? ok(name, pass) : fail(name, detail);
}

const read = (p: string) => readFileSync(p, "utf8");
const attr = (html: string, re: RegExp): string | null => html.match(re)?.[1] ?? null;

const meta = (html: string, name: string) =>
  attr(html, new RegExp(`<meta name="${name}" content="([^"]*)"`));
const prop = (html: string, p: string) =>
  attr(html, new RegExp(`<meta property="${p}" content="([^"]*)"`));

/* ------------------------------------------------------------ route inventory */

const registry = JSON.parse(read(join(PUBLIC, "index.json"))) as {
  skills: {
    id: string;
    name?: string;
    sha256?: string;
    path?: string;
    display?: { exampleAsk?: string };
    verified?: { date?: string };
  }[];
};
const skills = registry.skills;

const routes = [
  { path: "/", file: "index.html", kind: "home" as const },
  { path: "/submit", file: "submit.html", kind: "submit" as const },
  ...skills.map((s) => ({
    path: `/skill/${s.id}`,
    file: join("skill", `${s.id}.html`),
    kind: "skill" as const,
    id: s.id,
  })),
];

console.log(`\nverify-seo: ${routes.length} routes + 404\n`);

/* ------------------------------------------------------------------ per route */

const titles = new Map<string, string>();
const descs = new Map<string, string>();

for (const r of routes) {
  const f = join(OUT, r.file);
  if (!existsSync(f)) {
    fail(`${r.path} emitted`, `missing ${f}. Route was not prerendered.`);
    continue;
  }
  const html = read(f);
  const skill = "id" in r ? skills.find((s) => s.id === r.id)! : null;

  // title
  const title = attr(html, /<title>([^<]*)<\/title>/);
  if (!title) fail(`${r.path} title`, "no <title>");
  else if (title.length > 62) fail(`${r.path} title`, `${title.length} chars: ${title}`);
  else if (titles.has(title))
    fail(`${r.path} title unique`, `duplicate of ${titles.get(title)}: ${title}`);
  else {
    titles.set(title, r.path);
    ok(`${r.path} title`, `"${title}"`);
  }

  // description
  const d = meta(html, "description");
  if (!d) fail(`${r.path} description`, "no meta description");
  else if (d.length < 50 || d.length > 200)
    fail(`${r.path} description`, `${d.length} chars, want 50-200`);
  else if (descs.has(d))
    fail(`${r.path} description unique`, `duplicate of ${descs.get(d)}`);
  else {
    descs.set(d, r.path);
    ok(`${r.path} description`, `${d.length} chars`);
  }

  // canonical
  const canon = attr(html, /<link rel="canonical" href="([^"]*)"/);
  const want = r.path === "/" ? ORIGIN : `${ORIGIN}${r.path}`;
  assert(canon === want, `${r.path} canonical`, `got ${canon}, want ${want}`, want);

  // open graph + twitter
  for (const p of ["og:title", "og:description", "og:url", "og:type"]) {
    assert(Boolean(prop(html, p)), `${r.path} ${p}`, `missing ${p}`);
  }
  const ogUrl = prop(html, "og:url");
  assert(ogUrl === want, `${r.path} og:url matches canonical`, `got ${ogUrl}`);
  const ogImg = prop(html, "og:image");
  assert(
    Boolean(ogImg?.startsWith("https://")),
    `${r.path} og:image absolute`,
    `got ${ogImg}. Relative image URLs are dropped by unfurlers.`,
  );
  assert(
    meta(html, "twitter:card") === "summary_large_image",
    `${r.path} twitter:card`,
    `got ${meta(html, "twitter:card")}`,
  );

  // json-ld
  const blocks = [
    ...html.matchAll(
      /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g,
    ),
  ];
  if (blocks.length !== 1) {
    fail(`${r.path} json-ld`, `${blocks.length} blocks, want exactly 1`);
  } else {
    try {
      const parsed = JSON.parse(blocks[0][1].replace(/\\u003c/g, "<")) as {
        "@graph": { "@type": string }[];
      };
      const types = new Set(parsed["@graph"].map((n) => n["@type"]));
      const expected =
        r.kind === "home"
          ? ["Organization", "WebSite", "CollectionPage", "ItemList"]
          : r.kind === "submit"
            ? ["Organization", "WebSite", "WebPage", "HowTo", "BreadcrumbList"]
            : [
                "Organization",
                "WebSite",
                "SoftwareApplication",
                "TechArticle",
                "DigitalDocument",
                "ItemList",
                "BreadcrumbList",
              ];
      const missing = expected.filter((t) => !types.has(t));
      const extra = [...types].filter((t) => !expected.includes(t));
      assert(
        missing.length === 0 && extra.length === 0,
        `${r.path} json-ld types`,
        `missing [${missing}] unexpected [${extra}]`,
        [...types].join(", "),
      );
    } catch (e) {
      fail(`${r.path} json-ld parses`, String(e));
    }
  }

  // the body must be real, not a shell
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/)?.[1] ?? "";
  assert(
    body.length > 2000,
    `${r.path} body rendered`,
    `only ${body.length} chars of body`,
    `${Math.round(body.length / 1000)}kb`,
  );

  // no loading state leaked into the prerender
  for (const s of ["Loading skills", "Loading skill", "Loading the template", "Could not load"]) {
    if (html.includes(s)) fail(`${r.path} no loading state`, `found "${s}" in output`);
  }

  // route specific content proves the server render, not just the shell
  if (r.kind === "home") {
    const missing = skills.filter((s) => !html.includes(s.name || s.id));
    assert(
      missing.length === 0,
      "/ lists every skill",
      `missing ${missing.map((m) => m.id).join(", ")}`,
      `${skills.length} skills`,
    );
  }
  if (r.kind === "skill" && skill) {
    const ask = skill.display?.exampleAsk;
    if (ask) {
      const esc = ask.replace(/'/g, "&#x27;").replace(/&/g, "&amp;");
      assert(
        html.includes(ask) || html.includes(esc),
        `${r.path} example ask in html`,
        "exampleAsk missing from prerendered body",
      );
    }
    const md = read(join(PUBLIC, "skills", skill.id, "SKILL.md"));
    const playNames = [...md.matchAll(/^### Play:\s*(.+)$/gm)].map((m) => m[1].trim());
    const absent = playNames.filter((p) => !html.includes(p));
    assert(
      absent.length === 0,
      `${r.path} plays in html`,
      `missing plays: ${absent.join(", ")}`,
      `${playNames.length} plays`,
    );
    assert(
      html.includes(`/skills/${skill.id}/SKILL.md`),
      `${r.path} advertises SKILL.md`,
      "no rel=alternate or link to the raw markdown",
    );
  }
}

// 404 must exist and be noindex
const nf = join(OUT, "_not-found.html");
if (!existsSync(nf)) fail("404 page emitted", `missing ${nf}`);
else {
  const html = read(nf);
  assert(
    /noindex/.test(html),
    "404 is noindex",
    "the not-found page is missing noindex",
  );
}

/* ------------------------------------------------------------- cross file */

const sitemap = read(join(OUT, "sitemap.xml.body"));
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
// The sitemap lists the root with its trailing slash; canonical links do not.
const wantLocs = routes.map((r) => (r.path === "/" ? `${ORIGIN}/` : `${ORIGIN}${r.path}`));
const notInSitemap = wantLocs.filter((u) => !locs.includes(u));
const notARoute = locs.filter((u) => !wantLocs.includes(u));
assert(
  notInSitemap.length === 0 && notARoute.length === 0,
  "sitemap matches routes bidirectionally",
  `missing [${notInSitemap}] extra [${notARoute}]`,
  `${locs.length} urls`,
);
assert(
  !sitemap.includes("_not-found"),
  "sitemap excludes 404",
  "the 404 page is listed in the sitemap",
);

// lastmod must come from the content, not the build clock
const today = new Date().toISOString().slice(0, 10);
const contentDates = new Set(skills.map((s) => s.verified?.date).filter(Boolean));
const lastmods = [...sitemap.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) =>
  m[1].slice(0, 10),
);
const stamped = lastmods.filter((d) => d === today && !contentDates.has(today));
assert(
  stamped.length === 0,
  "sitemap lastmod comes from content",
  `${stamped.length} entries stamped with today's build date`,
);

const robots = read(join(OUT, "robots.txt.body"));
assert(
  robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`),
  "robots.txt sitemap is absolute",
  "a relative Sitemap line is invalid and crawlers discard it",
);
for (const bot of ["GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"]) {
  assert(robots.includes(bot), `robots.txt allows ${bot}`, `${bot} not listed`);
}

const llms = read(join(OUT, "llms.txt.body"));
const llmsFull = read(join(OUT, "llms-full.txt.body"));
const missingFromLlms = skills.filter((s) => !llms.includes(`/skill/${s.id}`));
assert(
  missingFromLlms.length === 0,
  "llms.txt lists every skill",
  `missing ${missingFromLlms.map((m) => m.id).join(", ")}`,
  `${skills.length} skills`,
);
const missingFull = skills.filter((s) => !llmsFull.includes(`- id: ${s.id}`));
assert(
  missingFull.length === 0,
  "llms-full.txt contains every skill",
  `missing ${missingFull.map((m) => m.id).join(", ")}`,
);
const mdBytes = skills.reduce(
  (n, s) => n + readFileSync(join(PUBLIC, "skills", s.id, "SKILL.md")).length,
  0,
);
assert(
  llmsFull.length > mdBytes,
  "llms-full.txt carries the full markdown",
  `${llmsFull.length} bytes vs ${mdBytes} of source markdown`,
  `${Math.round(llmsFull.length / 1024)}kb`,
);
for (const s of ["—", "–"]) {
  if (llms.includes(s) || llmsFull.includes(s))
    fail("llms files have no em dashes", `found "${s}", which breaks the brand rule`);
}
ok("llms files have no em dashes");

/* -------------------------------------------- data endpoints stay verifiable */

const repoIndex = readFileSync(join(REPO, "index.json"));
const pubIndex = readFileSync(join(PUBLIC, "index.json"));
assert(
  repoIndex.equals(pubIndex),
  "/index.json matches the repo byte for byte",
  "public/index.json drifted from the source of truth",
);

let hashMismatch = 0;
for (const s of skills) {
  const buf = readFileSync(join(PUBLIC, "skills", s.id, "SKILL.md"));
  const got = createHash("sha256").update(buf).digest("hex");
  if (got !== String(s.sha256).replace(/^0x/, "")) {
    fail(`${s.id} SKILL.md hash`, `served ${got.slice(0, 12)}, registry says ${String(s.sha256).slice(0, 12)}`);
    hashMismatch++;
  }
}
if (hashMismatch === 0)
  ok("every served SKILL.md matches its registry sha256", `${skills.length} files`);

/* -------------------------------------------------------------------- result */

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) {
  console.error(`\nverify-seo FAILED with ${failures} problem(s)\n`);
  process.exit(1);
}
console.log("verify-seo PASS\n");
