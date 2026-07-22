import "server-only";

// Build-time reads of the registry and the raw SKILL.md files. Server only:
// if a client island ever imports this, the `server-only` guard fails the build
// with a legible error naming the offending component, instead of the opaque
// "Can't resolve 'fs'" you get from dragging node:fs into the browser bundle.
//
// Everything is read from public/, which scripts/sync-data.ts fills at prebuild
// from the registry at the repo root. The app and the registry share one tree,
// so there is no Root Directory setting and no outside-the-root access to get
// wrong.

import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { Entry } from "./registry";

const PUBLIC = join(process.cwd(), "public");

export function getRegistry(): Entry[] {
  const raw = readFileSync(join(PUBLIC, "index.json"), "utf8");
  const data = JSON.parse(raw) as { skills?: Entry[] } | Entry[];
  const entries = Array.isArray(data) ? data : data.skills || [];
  if (entries.length === 0) {
    throw new Error(
      "public/index.json has no skills. Run `bun run scripts/sync-data.ts` first.",
    );
  }
  return entries;
}

export function getSkillIds(): string[] {
  return getRegistry().map((e) => e.id);
}

export function getEntry(id: string): Entry | null {
  return getRegistry().find((e) => e.id === id) ?? null;
}

export function getSkillMd(id: string): string | null {
  const f = join(PUBLIC, "skills", id, "SKILL.md");
  return existsSync(f) ? readFileSync(f, "utf8") : null;
}
