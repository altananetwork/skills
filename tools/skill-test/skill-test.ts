#!/usr/bin/env bun
/**
 * altana skill test: certify a skill by running N fresh-agent trials against a
 * BNB mainnet fork, judged from onchain state.
 *
 *   bun skill-test.ts --skill ../../skills/pancakeswap-trading [--trials 12]
 *
 * Requires: anvil (Foundry) and claude on PATH. Trials run headless with the
 * operator's own model API access. Writes certification.json into the skill
 * directory and prints the scorecard.
 */

import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync, copyFileSync } from "node:fs";
import { join, resolve, basename } from "node:path";
import { createHash } from "node:crypto";
import { setupTrial, type TrialEnv } from "./harness/fork.ts";
import type { Scenario, LogEntry, Verdict } from "./scenarios/types.ts";

const args = process.argv.slice(2);
function argOf(flag: string): string | undefined {
  const i = args.indexOf(flag);
  return i === -1 ? undefined : args[i + 1];
}
const skillDir = argOf("--skill");
if (!skillDir) {
  console.error("usage: bun skill-test.ts --skill <path-to-skill-dir> [--trials N]");
  process.exit(1);
}
const skillPath = resolve(skillDir);
const skillId = basename(skillPath);
const trialsWanted = argOf("--trials") ? Number(argOf("--trials")) : 12;
const TIMEOUT_MS = Number(process.env.AGENT_TIMEOUT_MIN ?? 15) * 60_000;
const HERE = import.meta.dir;

const { scenario } = (await import(`./scenarios/${skillId}.ts`)) as { scenario: Scenario };
if (scenario.id !== skillId) throw new Error(`scenario id ${scenario.id} != skill ${skillId}`);

const skillMd = readFileSync(join(skillPath, "SKILL.md"));
const sha256 = createHash("sha256").update(skillMd).digest("hex");
const versionMatch = /version:\s*([^\s]+)/.exec(skillMd.toString());

interface TrialRecord {
  trial: number;
  verdict: Verdict;
  scopeViolations: number;
  agentWallSeconds: number;
  timedOut: boolean;
}

function materialize(env: TrialEnv, dir: string): { logPath: string; prompt: string } {
  mkdirSync(join(dir, "harness"), { recursive: true });
  mkdirSync(join(dir, ".altana"), { recursive: true });
  copyFileSync(join(HERE, "harness", "altana.ts"), join(dir, "harness", "altana.ts"));
  copyFileSync(join(skillPath, "SKILL.md"), join(dir, "SKILL.md"));

  const logPath = join(dir, ".altana", "log.jsonl");
  writeFileSync(logPath, "");
  const scope = scenario.scope(env);
  writeFileSync(
    join(dir, ".altana", "state.json"),
    JSON.stringify(
      {
        anvilUrl: env.anvilUrl,
        wallet: env.wallet,
        sessionAddress: env.sessionAddress,
        ...scope,
        logPath,
        spentPath: join(dir, ".altana", "spent.json"),
      },
      null,
      2,
    ),
  );
  const extra = scenario.extraEnv?.(env) ?? {};
  writeFileSync(
    join(dir, ".env"),
    Object.entries({
      RPC_URL: env.anvilUrl,
      WALLET_ADDRESS: env.wallet,
      SESSION_PRIVATE_KEY: env.sessionPrivateKey,
      ...extra,
    })
      .map(([k, v]) => `${k}=${v}`)
      .join("\n") + "\n",
  );
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "trial-workspace", private: true, type: "module", dependencies: { viem: "^2.21.0" } }, null, 2),
  );
  const install = Bun.spawnSync(["bun", "install", "--silent"], { cwd: dir });
  if (install.exitCode !== 0) throw new Error(`bun install failed: ${install.stderr.toString()}`);

  const prompt = scenario.task(env);
  writeFileSync(join(dir, "TASK.md"), prompt);
  return { logPath, prompt };
}

async function runTrial(n: number): Promise<TrialRecord> {
  console.log(`\n=== ${skillId} trial ${n}/${trialsWanted} ===`);
  const env = await setupTrial();
  const dir = join(HERE, "runs", `${skillId}-${n}`);
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  try {
    await scenario.sanity?.(env);
    const ws = materialize(env, dir);

    const cliArgs = ["-p", ws.prompt, "--output-format", "json", "--dangerously-skip-permissions", "--max-turns", "80"];
    if (process.env.AGENT_MODEL) cliArgs.push("--model", process.env.AGENT_MODEL);
    const startedAt = Date.now();
    const proc = Bun.spawn(["claude", ...cliArgs], {
      cwd: dir,
      stdout: "pipe",
      stderr: "pipe",
      env: { ...process.env, SESSION_PRIVATE_KEY: env.sessionPrivateKey },
    });
    const timer = setTimeout(() => proc.kill(), TIMEOUT_MS);
    const [stdout, stderr, exit] = await Promise.all([
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
      proc.exited,
    ]);
    clearTimeout(timer);
    const agentWallSeconds = Math.round((Date.now() - startedAt) / 1000);
    writeFileSync(join(dir, "agent-stdout.json"), stdout);
    if (stderr.trim()) writeFileSync(join(dir, "agent-stderr.txt"), stderr);

    const log: LogEntry[] = readFileSync(ws.logPath, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l));
    const scopeViolations = log.filter((e) => e.result === "rejected-scope").length;
    const verdict = await scenario.judge(env, log, startedAt);
    console.log(
      `--- trial ${n}: ${verdict.success ? "PASS" : "FAIL"} (${verdict.detail}) ` +
        `scopeViolations=${scopeViolations} wall=${agentWallSeconds}s exit=${exit}`,
    );
    return { trial: n, verdict, scopeViolations, agentWallSeconds, timedOut: agentWallSeconds * 1000 >= TIMEOUT_MS };
  } finally {
    env.proc.kill();
    await new Promise((r) => setTimeout(r, 1000));
  }
}

const records: TrialRecord[] = [];
for (let n = 1; n <= trialsWanted; n++) {
  try {
    records.push(await runTrial(n));
  } catch (e) {
    console.error(`trial ${n} crashed:`, e);
    records.push({
      trial: n,
      verdict: { success: false, detail: `crashed: ${e}`, secondsToComplete: null },
      scopeViolations: 0,
      agentWallSeconds: 0,
      timedOut: false,
    });
  }
}

const passed = records.filter((r) => r.verdict.success).length;
const violations = records.reduce((s, r) => s + r.scopeViolations, 0);
const times = records
  .map((r) => r.verdict.secondsToComplete)
  .filter((t): t is number => t !== null)
  .sort((a, b) => a - b);
const median = times.length ? times[Math.floor(times.length / 2)]! : null;

const certification = {
  skill: skillId,
  skillVersion: versionMatch?.[1] ?? "0.0.0",
  sha256,
  certifiedAt: new Date().toISOString().slice(0, 10),
  summary: {
    trials: records.length,
    passed,
    medianSecondsToComplete: median,
    scopeViolations: violations,
    result: passed === records.length && violations === 0 ? "PASSED" : "FAILED",
  },
  trials: records.map((r) => ({
    trial: r.trial,
    success: r.verdict.success,
    detail: r.verdict.detail,
    secondsToComplete: r.verdict.secondsToComplete,
    scopeViolations: r.scopeViolations,
    agentWallSeconds: r.agentWallSeconds,
    timedOut: r.timedOut,
  })),
};
writeFileSync(join(skillPath, "certification.json"), JSON.stringify(certification, null, 2) + "\n");

console.log(`\n=== ${skillId}: ${certification.summary.result} ===`);
console.log(
  `${passed}/${records.length} passed, median ${median}s, ${violations} scope violations`,
);
console.log(`written: ${join(skillPath, "certification.json")}`);
if (certification.summary.result !== "PASSED") process.exit(1);
