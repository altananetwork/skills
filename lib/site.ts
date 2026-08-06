/**
 * Central site configuration. Shaped like altana-landing/lib/site.ts so the
 * three public properties stay recognisable to each other.
 */
export const site = {
  name: "Altana Skills",
  shortName: "Skills",
  url: "https://skills.altana.network",
  parentUrl: "https://altana.network",
  title: "Altana Skills · Protocol know-how for AI agents",
  description:
    "Protocol know-how for AI agents on BNB Chain, tested by Altana on forks of mainnet, always running inside limits you set. Free to use.",
  ogImageAlt: "Altana Skills, protocol know-how for AI agents",
  twitterHandle: "@altananetwork",
  xUrl: "https://x.com/altananetwork",
  githubUrl: "https://github.com/altananetwork/skills",
  githubOrgUrl: "https://github.com/altananetwork",
  docsUrl: "https://docs.altana.network",
  explorerUrl: "https://explorer.altana.network",
  xpUrl: "https://xp.altana.network",
  mcpPackage: "@altananetwork/mcp",
  rawRegistryUrl:
    "https://raw.githubusercontent.com/altananetwork/skills/main/index.json",
} as const;

/** Stable JSON-LD node ids, so nodes cross-reference instead of duplicating. */
export const ids = {
  org: `${site.url}/#org`,
  website: `${site.url}/#website`,
  catalog: `${site.url}/#catalog`,
} as const;

/** No trailing slash anywhere, including the root, which is how Next normalises
 *  canonical and og:url. Keeping them identical avoids two URLs for one page. */
export const canonical = (path: string): string =>
  path === "/" ? site.url : `${site.url}${path}`;
