import type { MetadataRoute } from "next";
import { site } from "@/lib/site";

// AI and generative search crawlers are explicitly welcome. This catalog exists
// to be read by agents, and we would rather be cited accurately than not at all.
const AI_CRAWLERS = [
  "GPTBot",
  "ChatGPT-User",
  "OAI-SearchBot",
  "PerplexityBot",
  "ClaudeBot",
  "Claude-Web",
  "anthropic-ai",
  "Google-Extended",
  "cohere-ai",
  "Applebot-Extended",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/" },
      ...AI_CRAWLERS.map((userAgent) => ({ userAgent, allow: "/" })),
    ],
    // Absolute, not relative. A relative Sitemap line is invalid per the
    // sitemaps protocol and crawlers discard it.
    sitemap: `${site.url}/sitemap.xml`,
    host: site.url,
  };
}
