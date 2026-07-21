import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const REPO = resolve(__dirname, "..");

// Serve the registry and raw SKILL.md files from the repo during `vite dev`,
// so the SPA can fetch /index.json and /skills/<id>/SKILL.md the same way it
// will in production (where a postbuild step copies them into dist).
function serveData(): Plugin {
  return {
    name: "altana-serve-data",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url || "").split("?")[0];
        let file: string | null = null;
        if (url === "/index.json") {
          file = resolve(REPO, "index.json");
        } else {
          const m = url.match(/^\/skills\/([\w.-]+)\/SKILL\.md$/);
          if (m) file = resolve(REPO, "skills", m[1], "SKILL.md");
        }
        if (file && existsSync(file)) {
          res.setHeader(
            "Content-Type",
            url.endsWith(".json") ? "application/json" : "text/markdown",
          );
          res.end(readFileSync(file));
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), serveData()],
});
