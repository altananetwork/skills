import type { MetadataRoute } from "next";
import { getRegistry } from "@/lib/data";
import { canonical } from "@/lib/site";

/**
 * Every real route, enumerated from the registry.
 *
 * lastModified comes from each skill's verified date, never from the build
 * clock. Stamping `new Date()` on every deploy claims every page changed and
 * teaches crawlers to ignore lastmod entirely.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  const entries = getRegistry();

  const dates = entries
    .map((e) => e.verified?.date)
    .filter((d): d is string => Boolean(d))
    .sort();
  const newest = dates[dates.length - 1];

  return [
    {
      // Sitemaps conventionally list the root with its trailing slash.
      url: `${canonical("/")}/`,
      lastModified: newest,
      changeFrequency: "weekly",
      priority: 1.0,
    },
    {
      url: canonical("/submit"),
      lastModified: newest,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    ...entries.map((e) => ({
      url: canonical(`/skill/${e.id}`),
      lastModified: e.verified?.date,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
