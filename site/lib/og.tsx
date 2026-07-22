import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";

// Brand kit: Fog ground, Ink text, one Altana Blue accent.
const INK = "#0A0A0A";
const FOG = "#F2F2F0";
const BLUE = "#3665E4";
const BODY = "#55555199";

/**
 * Inter Tight for the card. Fetched at build; if the network is unavailable the
 * card still renders in the bundled default rather than failing the build.
 */
async function interTight(): Promise<
  { name: string; data: ArrayBuffer; weight: 400 | 600; style: "normal" }[] | undefined
> {
  try {
    const css = await fetch(
      "https://fonts.googleapis.com/css2?family=Inter+Tight:wght@400;600",
      { headers: { "User-Agent": "Mozilla/5.0" } },
    ).then((r) => r.text());
    const urls = [...css.matchAll(/src:\s*url\((https:[^)]+\.(?:woff2|ttf))\)/g)].map(
      (m) => m[1],
    );
    if (urls.length < 2) return undefined;
    const [regular, semibold] = await Promise.all([
      fetch(urls[0]).then((r) => r.arrayBuffer()),
      fetch(urls[urls.length - 1]).then((r) => r.arrayBuffer()),
    ]);
    return [
      { name: "Inter Tight", data: regular, weight: 400, style: "normal" },
      { name: "Inter Tight", data: semibold, weight: 600, style: "normal" },
    ];
  } catch {
    return undefined;
  }
}

/**
 * One card layout for the whole site. No eyebrow label above the headline, no
 * monospace, no em dashes: the brand hard rules apply to social images too.
 */
export async function ogCard(headline: string, subline: string) {
  const fonts = await interTight();
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: FOG,
          padding: "80px 88px",
          fontFamily: fonts ? "Inter Tight" : "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: BLUE,
              display: "flex",
            }}
          />
          <div style={{ fontSize: 34, fontWeight: 600, color: INK, letterSpacing: "-0.02em" }}>
            Altana
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              fontSize: 82,
              fontWeight: 600,
              color: INK,
              letterSpacing: "-0.035em",
              lineHeight: 1.05,
              maxWidth: 960,
            }}
          >
            {headline}
          </div>
          <div
            style={{
              marginTop: 26,
              fontSize: 33,
              fontWeight: 400,
              color: BODY,
              lineHeight: 1.35,
              maxWidth: 900,
            }}
          >
            {subline}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 40, height: 4, borderRadius: 2, background: BLUE, display: "flex" }} />
          <div style={{ fontSize: 27, fontWeight: 500, color: INK }}>
            skills.altana.network
          </div>
        </div>
      </div>
    ),
    { ...OG_SIZE, ...(fonts ? { fonts } : {}) },
  );
}
