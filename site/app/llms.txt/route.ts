import { getRegistry } from "@/lib/data";
import { canonical, site } from "@/lib/site";

export const dynamic = "force-static";

/**
 * The curated index, in llmstxt.org shape: what this is, how an agent gets in,
 * and one line per skill. The full content lives in /llms-full.txt.
 */
export function GET() {
  const entries = getRegistry();

  const body = `# Altana Skills

> Protocol know-how for AI agents on BNB Chain. Every skill is one markdown file
> teaching an agent how to use a protocol correctly, tested by Altana on a fork of
> mainnet before it is listed, and always executed inside a session scope the wallet
> owner sets. Free to use.

## What a skill is

A skill is a Reference (addresses, quirks, function signatures) plus a Playbook of
named plays an agent can run. It is not code an agent installs; it is know-how the
agent reads and then acts on through its own tooling. Onchain writes go through an
Altana session, which enforces an allowlist and a spend cap and can be revoked in one
transaction, so a skill can never move funds outside what its owner permitted.

## How an agent gets these

Through MCP, which is the intended path:

- Install: \`claude mcp add altana -- bunx ${site.mcpPackage}\`
- \`search_skills({ query })\` returns matching skills from this registry
- \`get_skill({ id })\` returns the full SKILL.md and verifies its sha256 against the
  registry before handing it over, so tampered content is refused rather than returned

Or over plain HTTPS, with no MCP server involved:

- [Registry JSON](${site.url}/index.json): every skill with its id, description, scope, version and sha256
- [Full catalog text](${site.url}/llms-full.txt): all ${entries.length} SKILL.md files in one fetch
- Individual source: \`${site.url}/skills/<id>/SKILL.md\`
- Canonical raw registry: ${site.rawRegistryUrl}

## Skills

${entries
  .map((e) => `- [${e.name || e.id}](${canonical(`/skill/${e.id}`)}): ${e.description || ""}`)
  .join("\n")}

## Submit a skill

Anyone can publish one. See [${site.url}/submit](${site.url}/submit) and the repository
at ${site.githubUrl}. Submissions are reviewed and fork tested before listing.

## About

Altana is noncustodial authorization infrastructure for agentic workflows. Docs at
${site.docsUrl}.
`;

  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
