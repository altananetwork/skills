#!/usr/bin/env bun
/**
 * Postbuild step: copy the registry and raw SKILL.md files into dist so the SPA
 * can fetch them at runtime, and emit dist/vercel.json.
 *
 *   bun run scripts/copy-data.ts   (invoked by `bun run build`)
 */
import { mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";

const SITE = resolve(import.meta.dir, "..");
const REPO = resolve(SITE, "..");
const DIST = resolve(SITE, "dist");

function copyInto(src: string, dest: string) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

// registry
const indexSrc = resolve(REPO, "index.json");
copyInto(indexSrc, resolve(DIST, "index.json"));

// every skill's SKILL.md, driven by the registry, plus the submit-page template
const registry = JSON.parse(readFileSync(indexSrc, "utf8"));
const ids: string[] = (registry.skills || []).map((s: any) => s.id).filter(Boolean);
ids.push("_template");

let copied = 0;
for (const id of ids) {
  const src = resolve(REPO, "skills", id, "SKILL.md");
  if (existsSync(src)) {
    copyInto(src, resolve(DIST, "skills", id, "SKILL.md"));
    copied++;
  } else {
    console.warn(`  (skipped, missing) skills/${id}/SKILL.md`);
  }
}

// SPA rewrite config for Vercel
writeFileSync(
  resolve(DIST, "vercel.json"),
  JSON.stringify(
    {
      cleanUrls: true,
      rewrites: [{ source: "/(.*)", destination: "/index.html" }],
    },
    null,
    2,
  ) + "\n",
);

console.log(`Copied index.json + ${copied} SKILL.md file(s) into dist, wrote vercel.json`);
