// Registry types + presentation helpers, ported from site/build.ts.

export interface Entry {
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

export const REPO_URL = "https://github.com/altananetwork/skills";

export function chainLabel(c: string): string {
  const m: Record<string, string> = {
    bnb: "BNB Chain",
    multi: "Multi chain",
    eth: "Ethereum",
    base: "Base",
  };
  return m[c] ?? c;
}

// Map a skill id to its logo asset. icon.svg is a square glyph and renders with
// softened corners rather than a full circle.
export function logoFor(id: string): { file: string; square: boolean } {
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

export function logoUrl(id: string): { url: string; square: boolean } {
  const { file, square } = logoFor(id);
  return { url: `/assets/${file}`, square };
}

// "2026-07-21" -> "July 21, 2026"
export function formatDate(iso?: string): string {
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

export function hash8(entry: Entry): string {
  const h = (entry.sha256 || "").replace(/^0x/, "");
  return h.slice(0, 8);
}

export async function fetchRegistry(): Promise<Entry[]> {
  const res = await fetch("/index.json");
  if (!res.ok) throw new Error(`registry ${res.status}`);
  const data = await res.json();
  const entries: Entry[] = Array.isArray(data) ? data : data.skills || [];
  return entries;
}

export async function fetchSkillMd(id: string): Promise<string | null> {
  try {
    const res = await fetch(`/skills/${id}/SKILL.md`);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}
