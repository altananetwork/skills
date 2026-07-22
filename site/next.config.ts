import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The registry and the raw SKILL.md files are served straight out of public/
  // so agents get the exact bytes the sha256 in index.json was computed over.
  // Charset matters: the content carries `·`, `→`, and `✕`.
  async headers() {
    return [
      {
        source: "/skills/:id/SKILL.md",
        headers: [{ key: "Content-Type", value: "text/markdown; charset=utf-8" }],
      },
      {
        source: "/:file(llms.txt|llms-full.txt)",
        headers: [{ key: "Content-Type", value: "text/plain; charset=utf-8" }],
      },
    ];
  },
};

export default nextConfig;
