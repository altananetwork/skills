#!/usr/bin/env bun
/**
 * Source gate. Checks the registry against the playbooks it indexes, before
 * anything is built or served.
 *
 * `verify-seo.ts` proves the built site serves what the registry claims. This
 * proves the registry is internally consistent before that: every skill's
 * `inputs` are well formed, every play they name exists, every play declares
 * its parameters, and a session skill's suggested cap is a figure the grant
 * dialog can actually use. Copy Trade shipped with no way to name the wallet to
 * follow; these are the parts of that failure a script can see.
 *
 * What it deliberately does not do is match the prose `Parameters:` sentence
 * against the `inputs` list. Those sentences are written by hand and vary
 * ("slippage" in one play, "slippage (default 1%)" in the next), so any counting
 * rule fires on wording rather than on substance. That a skill's `inputs` are
 * *complete* is checked by review and by the desktop app's tests, not here.
 *
 *   bun run scripts/verify-registry.ts
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";

const ROOT = resolve(import.meta.dir, "..");

let failures = 0;
let checks = 0;

function ok(name: string, detail = "") {
  checks++;
  console.log(`  pass  ${name}${detail ? `  ${detail}` : ""}`);
}
function fail(name: string, detail: string) {
  checks++;
  failures++;
  console.error(`  FAIL  ${name}\n        ${detail}`);
}

const INPUT_TYPES = new Set([
  "address",
  "url",
  "usd",
  "bnb",
  "amount",
  "percent",
  "integer",
  "boolean",
  "text",
]);
const ASK_AT = new Set(["grant", "run"]);

type SkillInput = {
  id?: unknown;
  label?: unknown;
  type?: unknown;
  required?: unknown;
  askAt?: unknown;
  default?: unknown;
  help?: unknown;
  plays?: unknown;
};
type Skill = {
  id: string;
  path: string;
  sha256: string;
  scope?: { contracts?: string[]; spendCapSuggested?: string };
  inputs?: SkillInput[];
};

const registry = JSON.parse(readFileSync(resolve(ROOT, "index.json"), "utf8")) as {
  skills: Skill[];
};

/** A skill needs a session iff it declares on-chain contracts. Same rule the app uses. */
const needsSession = (s: Skill) => (s.scope?.contracts?.length ?? 0) > 0;

/** "### Play: claim (after the unbonding period)" -> "claim" */
function playNames(md: string): string[] {
  return [...md.matchAll(/^### Play:\s*(.+)$/gm)].map((m) =>
    m[1]!.split("(")[0]!.trim(),
  );
}

console.log(`\nregistry: ${registry.skills.length} skills\n`);

for (const skill of registry.skills) {
  const failuresBefore = failures;
  const mdPath = resolve(ROOT, skill.path);
  if (!existsSync(mdPath)) {
    fail(`${skill.id} playbook`, `${skill.path} does not exist`);
    continue;
  }
  const bytes = readFileSync(mdPath);
  const md = bytes.toString("utf8");

  const got = createHash("sha256").update(bytes).digest("hex");
  if (got !== skill.sha256.replace(/^0x/, "")) {
    fail(
      `${skill.id} sha256`,
      `playbook hashes to ${got}, registry says ${skill.sha256}. ` +
        `Editing a SKILL.md means updating its hash in the same commit.`,
    );
  }

  // Every play declares its parameters. CONTRIBUTING.md requires this, and the
  // agent has nothing to ask the user for when a play does not.
  const plays = playNames(md);
  if (plays.length === 0) fail(`${skill.id} plays`, "no `### Play:` sections found");
  for (const block of md.split(/^### Play:/m).slice(1)) {
    const name = block.split("\n")[0]!.split("(")[0]!.trim();
    if (!/Parameters:/.test(block.split(/^### /m)[0]!)) {
      fail(`${skill.id} play "${name}"`, "does not declare `Parameters:`");
    }
  }

  const inputs = skill.inputs;
  if (!Array.isArray(inputs) || inputs.length === 0) {
    fail(
      `${skill.id} inputs`,
      "registry entry has no `inputs`. Every skill states what the user must supply.",
    );
    continue;
  }

  const ids = new Set<string>();
  for (const input of inputs) {
    const id = typeof input.id === "string" ? input.id : "";
    const where = `${skill.id} input "${id || "(no id)"}"`;
    if (!id) fail(where, "missing `id`");
    else if (ids.has(id)) fail(where, "duplicate `id` within the skill");
    else ids.add(id);

    if (typeof input.label !== "string" || !input.label) fail(where, "missing `label`");
    if (typeof input.type !== "string" || !INPUT_TYPES.has(input.type))
      fail(where, `\`type\` must be one of ${[...INPUT_TYPES].join(", ")}`);
    if (typeof input.required !== "boolean") fail(where, "`required` must be a boolean");
    if (typeof input.askAt !== "string" || !ASK_AT.has(input.askAt))
      fail(where, "`askAt` must be \"grant\" or \"run\"");
    if ("default" in input && typeof input.default !== "string")
      fail(where, "`default` is a string, so the registry stays one shape per field");
    if (input.required === true && "default" in input && input.askAt === "run")
      fail(
        where,
        "a run-time input that is required must not carry a default: the default is " +
          "exactly the silent substitution this field exists to prevent",
      );

    // An input collected when the skill is enabled scopes the session, so it only
    // makes sense on a skill that grants one.
    if (input.askAt === "grant" && !needsSession(skill))
      fail(where, "`askAt: \"grant\"` on a read-only skill, which never opens a grant dialog");

    if ("plays" in input) {
      if (!Array.isArray(input.plays) || input.plays.length === 0) {
        fail(where, "`plays` must be a non-empty array when present");
      } else {
        for (const p of input.plays as unknown[]) {
          if (typeof p !== "string" || !plays.includes(p))
            fail(where, `names play "${String(p)}", which the playbook does not define`);
        }
      }
      if (input.askAt === "grant")
        fail(where, "`plays` is meaningless on a grant-time input: it scopes the session, not one play");
    }
  }

  // A session skill's suggested cap has to be a number the grant dialog can use.
  if (needsSession(skill)) {
    const suggested = skill.scope?.spendCapSuggested;
    if (!suggested || !/[\d.]+\s*(USDT|USDC|USD|BNB)/i.test(suggested))
      fail(
        `${skill.id} spendCapSuggested`,
        `"${suggested ?? "(missing)"}" carries no amount, so the grant dialog falls back ` +
          `to an unrelated default. Give it a figure, e.g. "50 USDT".`,
      );
  }

  if (failures === failuresBefore)
    ok(`${skill.id}`, `${inputs.length} inputs, ${plays.length} plays`);
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) {
  console.error(`\nverify-registry FAILED with ${failures} problem(s)\n`);
  process.exit(1);
}
console.log("verify-registry PASS\n");
