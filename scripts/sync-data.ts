#!/usr/bin/env bun
/**
 * Prebuild step: copy the registry and the raw SKILL.md files into public/, so
 * Next serves them verbatim at /index.json and /skills/<id>/SKILL.md.
 *
 * Next does not minify, re-encode, or hash anything in public/, so the bytes an
 * agent fetches are the exact bytes the sha256 in index.json was computed over.
 *
 * The Next app lives at the repo root, next to the registry it publishes, so
 * this reads and writes entirely inside one tree. No Vercel Root Directory and
 * no outside-the-root file access is involved.
 *
 *   bun run scripts/sync-data.ts   (invoked by `bun run dev` and `bun run build`)
 */
import { mkdirSync, copyFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { resolve, dirname } from "node:path";

const ROOT = resolve(import.meta.dir, "..");
const PUBLIC = resolve(ROOT, "public");

function copyInto(src: string, dest: string) {
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(src, dest);
}

const indexSrc = resolve(ROOT, "index.json");
if (!existsSync(indexSrc)) {
  console.error(`Cannot find ${indexSrc}. The registry must sit at the repo root.`);
  process.exit(1);
}

copyInto(indexSrc, resolve(PUBLIC, "index.json"));
// The address-bar catalog rides the same pipeline as the registry.
copyInto(resolve(ROOT, "sites.json"), resolve(PUBLIC, "sites.json"));

// Start clean so a skill removed from the registry stops being served.
rmSync(resolve(PUBLIC, "skills"), { recursive: true, force: true });

const registry = JSON.parse(readFileSync(indexSrc, "utf8"));
const ids: string[] = (registry.skills || [])
  .map((s: { id?: string }) => s.id)
  .filter(Boolean);

// _template is not in the registry but the submit page renders it.
ids.push("_template");

let copied = 0;
const missing: string[] = [];
for (const id of ids) {
  const src = resolve(ROOT, "skills", id, "SKILL.md");
  if (existsSync(src)) {
    copyInto(src, resolve(PUBLIC, "skills", id, "SKILL.md"));
    copied++;
  } else {
    missing.push(id);
  }
}

if (missing.length) {
  console.error(`Missing SKILL.md for: ${missing.join(", ")}`);
  process.exit(1);
}

console.log(`Synced index.json + ${copied} SKILL.md file(s) into public/`);
