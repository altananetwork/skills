import { getRegistry, getSkillMd } from "@/lib/data";
import { canonical, site } from "@/lib/site";

export const dynamic = "force-static";

/**
 * The whole catalog in one fetch: every SKILL.md verbatim, each preceded by its
 * canonical page, its raw source URL, and the sha256 an agent can verify against.
 *
 * This is the highest value artifact on the site for a machine reader. Anything
 * that can make one HTTP request gets the complete, authoritative know-how of
 * every listed skill without traversing the site or speaking MCP.
 */
export function GET() {
  const entries = getRegistry();

  const header = `# Altana Skills, full catalog

> Every listed skill in full. ${entries.length} skills, each tested by Altana on a fork
> of BNB mainnet before listing. Source of truth: ${site.rawRegistryUrl}
>
> Each section gives the canonical page, the raw markdown URL, the version, and the
> sha256 of the markdown body that follows, so any reader can verify it independently.
> Human catalog: ${site.url}
`;

  const sections = entries.map((e) => {
    const md = getSkillMd(e.id) || "";
    return [
      "\n---\n",
      `# ${e.name || e.id}`,
      "",
      `- id: ${e.id}`,
      `- page: ${canonical(`/skill/${e.id}`)}`,
      `- source: ${site.url}/skills/${e.id}/SKILL.md`,
      `- chain: ${e.chain || "unknown"}`,
      `- version: ${e.version || "unversioned"}`,
      `- sha256: ${e.sha256 || "none"}`,
      `- verified: ${e.verified?.method || "unknown"}${e.verified?.date ? ` on ${e.verified.date}` : ""}`,
      "",
      md.trim(),
      "",
    ].join("\n");
  });

  return new Response(header + sections.join(""), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
