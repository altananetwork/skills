// SKILL.md parser, ported verbatim in behavior from site/build.ts.
// Parses frontmatter, the "## Reference" intro paragraph, and "### Play:"
// subsections (with their "**Typical time:**" lines).

export interface Play {
  name: string;
  desc: string;
  time: string | null;
}

export interface ParsedSkill {
  name: string | null;
  description: string | null;
  referenceIntro: string | null;
  plays: Play[];
}

export function parseSkill(md: string | null): ParsedSkill {
  const empty: ParsedSkill = {
    name: null,
    description: null,
    referenceIntro: null,
    plays: [],
  };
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
      // Scan the whole play for its Typical time line: it sits after the
      // description paragraph, past the blank line that ends the desc scan.
      const tm = chunk.match(/^\*\*Typical time:\*\*\s*(.+)$/im);
      const time: string | null = tm ? tm[1].trim() : null;
      const para: string[] = [];
      for (const raw of lines) {
        const line = raw.trim();
        if (/^\*\*Typical time:\*\*/i.test(line)) continue;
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

export const PLAY_ICONS = ["↗", "↘", "⇄", "⏱", "◆", "●", "▲", "◇"];
