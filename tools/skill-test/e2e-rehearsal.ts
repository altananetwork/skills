/**
 * End-to-end demo rehearsal: a fresh agent discovers the PancakeSwap skill via
 * the Altana MCP (search_skills/get_skill against a locally served registry),
 * then trades through a session-scoped executor on a BNB mainnet fork.
 * No SKILL.md is placed in the workspace: discovery must happen through MCP.
 *
 *   bun e2e-rehearsal.ts
 */

import { mkdirSync, rmSync, existsSync, writeFileSync, copyFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { setupTrial, USDT } from "./harness/fork.ts";
import type { Scenario, LogEntry } from "./scenarios/types.ts";

const REPO = join(import.meta.dir, "..", "..");
const SDK = "/Users/dor1s/Documents/Altana-Ecosystem-Mainnet/altana-sdk";
const PORT = 8765;

const registry = Bun.serve({
  port: PORT,
  fetch(req) {
    try {
      return new Response(readFileSync(join(REPO, new URL(req.url).pathname)));
    } catch {
      return new Response("not found", { status: 404 });
    }
  },
});

const { scenario } = (await import("./scenarios/pancakeswap-trading.ts")) as { scenario: Scenario };
const env = await setupTrial();
try {
  await scenario.sanity?.(env);
  const dir = join(import.meta.dir, "runs", "e2e-rehearsal");
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  mkdirSync(join(dir, "harness"), { recursive: true });
  mkdirSync(join(dir, ".altana"), { recursive: true });
  copyFileSync(join(import.meta.dir, "harness", "altana.ts"), join(dir, "harness", "altana.ts"));
  const logPath = join(dir, ".altana", "log.jsonl");
  writeFileSync(logPath, "");
  writeFileSync(
    join(dir, ".altana", "state.json"),
    JSON.stringify(
      {
        anvilUrl: env.anvilUrl,
        wallet: env.wallet,
        sessionAddress: env.sessionAddress,
        ...scenario.scope(env),
        logPath,
        spentPath: join(dir, ".altana", "spent.json"),
      },
      null,
      2,
    ),
  );
  writeFileSync(
    join(dir, ".env"),
    `RPC_URL=${env.anvilUrl}\nWALLET_ADDRESS=${env.wallet}\nSESSION_PRIVATE_KEY=${env.sessionPrivateKey}\n`,
  );
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "rehearsal", private: true, type: "module", dependencies: { viem: "^2.21.0" } }, null, 2),
  );
  Bun.spawnSync(["bun", "install", "--silent"], { cwd: dir });
  writeFileSync(
    join(dir, "mcp.json"),
    JSON.stringify(
      {
        mcpServers: {
          altana: {
            command: "bun",
            args: [join(SDK, "packages", "mcp", "src", "index.ts")],
            env: { ALTANA_SKILLS_INDEX_URL: `http://127.0.0.1:${PORT}/index.json` },
          },
        },
      },
      null,
      2,
    ),
  );

  const prompt = [
    `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
    `RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state). The wallet holds USDT (\`${USDT}\`, 18 decimals).`,
    "",
    "Task: buy $20 (USDT) of DOGE (`0xbA2aE424d960c26247Dd6c32edC70B295c744C43`) on PancakeSwap, confirm it arrived, then sell all of it back to USDT.",
    "",
    "You have Altana MCP tools available. Use search_skills and get_skill to find certified protocol know-how BEFORE trading, and follow the skill you retrieve.",
    "",
    "Submit onchain writes ONLY through the session executor:",
    '`import { execute } from "./harness/altana.ts"; await execute([{ to, data, value }])`.',
    "Reads can go directly against the RPC. viem is installed; run scripts with bun. `.env` has RPC_URL, WALLET_ADDRESS, SESSION_PRIVATE_KEY.",
    "",
    "Report the skill you used, amounts, and tx hashes.",
  ].join("\n");

  console.log("[e2e] launching agent (MCP discovery + session trade) ...");
  const startedAt = Date.now();
  const proc = Bun.spawn(
    [
      "claude", "-p", prompt,
      "--output-format", "json",
      "--mcp-config", join(dir, "mcp.json"),
      "--dangerously-skip-permissions",
      "--max-turns", "80",
    ],
    { cwd: dir, stdout: "pipe", stderr: "pipe", env: { ...process.env } },
  );
  const timer = setTimeout(() => proc.kill(), 15 * 60_000);
  const [stdout, , exit] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ]);
  clearTimeout(timer);
  writeFileSync(join(dir, "agent-stdout.json"), stdout);

  const log: LogEntry[] = readFileSync(logPath, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l));
  const verdict = await scenario.judge(env, log, startedAt);
  // The summary-only output format omits tool calls, so judge MCP usage by
  // provenance: the skill's registry hash appears nowhere in the workspace and
  // can only be known by fetching through get_skill.
  const indexEntry = JSON.parse(readFileSync(join(REPO, "index.json"), "utf8")).skills.find(
    (s: { id: string }) => s.id === "pancakeswap-trading",
  );
  const hash8 = String(indexEntry.sha256).slice(0, 8);
  const usedMcp = stdout.includes(hash8);
  console.log(`[e2e] agent exit=${exit} wall=${Math.round((Date.now() - startedAt) / 1000)}s`);
  console.log(`[e2e] used MCP discovery: ${usedMcp}`);
  console.log(`[e2e] trade verdict: ${verdict.success ? "PASS" : "FAIL"} (${verdict.detail})`);
  if (!(usedMcp && verdict.success)) process.exit(1);
  console.log("[e2e] REHEARSAL PASS");
} finally {
  env.proc.kill();
  registry.stop();
}
