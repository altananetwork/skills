// Per-route metadata and JSON-LD, built from the same registry data the pages
// render, so the two cannot drift apart. Pure and isomorphic: no DOM, no fs.

import type { Metadata } from "next";
import { canonical, ids, site } from "./site";
import { REPO_URL, formatDate, type Entry } from "./registry";
import type { ParsedSkill } from "./parseSkill";

/** Trim to a word boundary so descriptions never cut mid-word. */
export function clamp(text: string, max = 155): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[,.;:]$/, "")}…`;
}

/**
 * A skill's description leads with the registry line, then borrows the authored
 * "## Reference" intro, which is real prose rather than boilerplate. That is what
 * makes all ten descriptions genuinely distinct.
 */
export function skillDescription(entry: Entry, parsed: ParsedSkill | null): string {
  const base = entry.description || "";
  const intro = parsed?.referenceIntro || "";
  return clamp(intro ? `${base} ${intro}` : base);
}

export function skillTitle(entry: Entry): string {
  return `${entry.name || entry.id} skill for AI agents · Altana`;
}

// og:image and twitter:image are injected by Next from the opengraph-image.tsx
// file convention, so they are deliberately not set here.

/** Shared robots block. max-snippet:-1 lifts the snippet cap that would
 *  otherwise limit how much of a page a generative engine may quote. */
const robots: Metadata["robots"] = {
  index: true,
  follow: true,
  googleBot: {
    index: true,
    follow: true,
    "max-image-preview": "large",
    "max-snippet": -1,
    "max-video-preview": -1,
  },
};

function base(path: string, title: string, description: string): Metadata {
  const url = canonical(path);
  return {
    title,
    description,
    robots,
    alternates: { canonical: url },
    openGraph: {
      type: "website",
      siteName: site.name,
      locale: "en_US",
      url,
      title,
      description,
    },
    twitter: {
      card: "summary_large_image",
      site: site.twitterHandle,
      creator: site.twitterHandle,
      title,
      description,
    },
  };
}

export function homeMetadata(): Metadata {
  const m = base("/", site.title, site.description);
  return {
    ...m,
    // Point agents at the machine-readable registry from the human page.
    alternates: {
      ...m.alternates,
      types: { "application/json": [{ url: "/index.json", title: "Skills registry" }] },
    },
  };
}

export function submitMetadata(): Metadata {
  return base(
    "/submit",
    "Submit a skill · Altana Skills",
    "Publish your protocol as an agent skill. One SKILL.md, fork tested by Altana, then live for every AI agent connected to the network.",
  );
}

export function skillMetadata(entry: Entry, parsed: ParsedSkill | null): Metadata {
  const path = `/skill/${entry.id}`;
  const title = skillTitle(entry);
  const description = skillDescription(entry, parsed);
  const m = base(path, title, description);
  return {
    ...m,
    alternates: {
      ...m.alternates,
      // The exact file an agent should consume, advertised from the page.
      types: {
        "text/markdown": [
          { url: `/skills/${entry.id}/SKILL.md`, title: `${entry.name} SKILL.md` },
        ],
      },
    },
    openGraph: {
      ...m.openGraph,
      type: "article",
      modifiedTime: entry.verified?.date,
      authors: [entry.publisher || "Altana"],
      section: entry.category,
      tags: entry.tags,
    },
  };
}

/* ------------------------------------------------------------------ JSON-LD */

type Node = Record<string, unknown>;

const orgNode: Node = {
  "@type": "Organization",
  "@id": ids.org,
  name: "Altana Network",
  // Points at the parent domain so this entity unifies with the landing site
  // rather than competing with it.
  url: `${site.parentUrl}/`,
  logo: `${site.url}/assets/icon.svg`,
  sameAs: [site.githubOrgUrl, site.xUrl],
};

const websiteNode: Node = {
  "@type": "WebSite",
  "@id": ids.website,
  name: site.name,
  url: `${site.url}/`,
  publisher: { "@id": ids.org },
  inLanguage: "en",
  potentialAction: {
    "@type": "SearchAction",
    target: {
      "@type": "EntryPoint",
      urlTemplate: `${site.url}/?q={search_term_string}`,
    },
    "query-input": "required name=search_term_string",
  },
};

function graph(nodes: Node[]): Node {
  return { "@context": "https://schema.org", "@graph": [orgNode, websiteNode, ...nodes] };
}

function breadcrumbs(items: { name: string; path: string }[]): Node {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: it.name,
      item: canonical(it.path),
    })),
  };
}

export function homeJsonLd(entries: Entry[]): Node {
  return graph([
    {
      "@type": "CollectionPage",
      "@id": `${site.url}/#page`,
      url: `${site.url}/`,
      name: site.title,
      description: site.description,
      isPartOf: { "@id": ids.website },
      about: { "@id": ids.org },
      mainEntity: { "@id": ids.catalog },
    },
    {
      "@type": "ItemList",
      "@id": ids.catalog,
      name: "Altana skills",
      numberOfItems: entries.length,
      itemListOrder: "https://schema.org/ItemListUnordered",
      itemListElement: entries.map((e, i) => ({
        "@type": "ListItem",
        position: i + 1,
        url: canonical(`/skill/${e.id}`),
        name: e.name || e.id,
      })),
    },
  ]);
}

/**
 * A skill is three things at once, so it gets three nodes:
 *   SoftwareApplication  an installable capability an agent runs
 *   TechArticle          a citable document, which is what LLM crawlers look for
 *   DigitalDocument      the raw artifact, with its checksum, for machines
 */
export function skillJsonLd(entry: Entry, parsed: ParsedSkill | null): Node {
  const path = `/skill/${entry.id}`;
  const url = canonical(path);
  const appId = `${url}#skill`;
  const docId = `${url}#doc`;
  const srcId = `${url}#source`;
  const plays = parsed?.plays || [];
  const modified = entry.verified?.date;

  const source: Node = {
    "@type": "DigitalDocument",
    "@id": srcId,
    name: `${entry.name || entry.id} SKILL.md`,
    encodingFormat: "text/markdown",
    contentUrl: `${site.url}/skills/${entry.id}/SKILL.md`,
    ...(entry.path ? { isBasedOn: `${REPO_URL}/blob/main/${entry.path}` } : {}),
    ...(entry.sha256
      ? {
          // schema.org has no checksum property; PropertyValue is the sanctioned
          // way to carry one, and this is how an agent verifies what it fetched.
          identifier: {
            "@type": "PropertyValue",
            propertyID: "sha256",
            value: entry.sha256,
          },
        }
      : {}),
  };

  const app: Node = {
    "@type": "SoftwareApplication",
    "@id": appId,
    name: entry.name || entry.id,
    description: entry.description,
    url,
    applicationCategory: "DeveloperApplication",
    ...(entry.category ? { applicationSubCategory: entry.category } : {}),
    operatingSystem: "Any (MCP host)",
    softwareRequirements: `Altana MCP server (${site.mcpPackage})`,
    ...(entry.version ? { softwareVersion: entry.version } : {}),
    ...(modified ? { dateModified: modified } : {}),
    ...(entry.tags?.length ? { keywords: entry.tags.join(", ") } : {}),
    ...(plays.length ? { featureList: plays.map((p) => p.name) } : {}),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    provider: { "@id": ids.org },
    publisher: { "@id": ids.org },
    author: { "@id": ids.org },
    audience: { "@type": "Audience", audienceType: "AI agents" },
    associatedMedia: { "@id": srcId },
    isPartOf: { "@id": ids.website },
  };

  const doc: Node = {
    "@type": "TechArticle",
    "@id": docId,
    headline: `${entry.name || entry.id} for AI agents`,
    ...(parsed?.referenceIntro ? { abstract: parsed.referenceIntro } : {}),
    url,
    about: { "@id": appId },
    proficiencyLevel: "Expert",
    ...(entry.tags?.length ? { keywords: entry.tags.join(", ") } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: { "@id": ids.org },
    publisher: { "@id": ids.org },
    isPartOf: { "@id": ids.website },
  };

  const playList: Node[] = plays.length
    ? [
        {
          "@type": "ItemList",
          "@id": `${url}#plays`,
          name: `Plays in ${entry.name || entry.id}`,
          numberOfItems: plays.length,
          itemListElement: plays.map((p, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: p.name,
            description: p.desc,
          })),
        },
      ]
    : [];

  return graph([
    app,
    doc,
    source,
    ...playList,
    breadcrumbs([
      { name: "Skills", path: "/" },
      { name: entry.name || entry.id, path },
    ]),
  ]);
}

export function submitJsonLd(): Node {
  return graph([
    {
      "@type": "WebPage",
      "@id": `${site.url}/submit#page`,
      url: canonical("/submit"),
      name: "Submit a skill",
      isPartOf: { "@id": ids.website },
    },
    {
      "@type": "HowTo",
      "@id": `${site.url}/submit#howto`,
      name: "Publish your protocol as an Altana skill",
      description:
        "Write one SKILL.md for your protocol, self test it against a fork, then open a pull request.",
      tool: "Altana skill-test harness",
      step: [
        {
          "@type": "HowToStep",
          position: 1,
          name: "Get the file written",
          text: "Have your agent write the SKILL.md from the template and a finished example, or write it yourself, then check it with the fork test harness.",
          url: `${site.url}/submit`,
        },
        {
          "@type": "HowToStep",
          position: 2,
          name: "Open the pull request",
          text: "Add your skill directory and open a PR. Altana reviews it, runs the same fork test, and lists it on a pass.",
          url: `${REPO_URL}/compare`,
        },
      ],
    },
    breadcrumbs([
      { name: "Skills", path: "/" },
      { name: "Submit a skill", path: "/submit" },
    ]),
  ]);
}

/** Serialise for an inline script tag without letting content close it. */
export function jsonLdScript(node: Node): string {
  return JSON.stringify(node).replace(/</g, "\\u003c");
}

export { formatDate };
