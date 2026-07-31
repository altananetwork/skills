# Contributing a skill

## What a submission contains

One directory: `skills/<your-skill-id>/SKILL.md`, in the Agent Skills format used by the
existing skills (YAML frontmatter with `name` and `description`, then `## Reference`,
`## Playbook` with `### Play:` entries, and `## Guards`).

**Start from the template: [`skills/_template/SKILL.md`](./skills/_template/SKILL.md)**,
with [`skills/_template/scenario.md`](./skills/_template/scenario.md) describing the test
scenario every submission needs. `skills/pancakeswap-trading/SKILL.md` is the model of a
finished one. You can also hand the template to your own agent and have it draft the
skill for you; the submit page on the catalog site has a ready-made prompt for that.

Rules:

- One skill per protocol capability (one session scope). A skill that needs two
  unrelated scopes is two skills.
- Every play declares its parameters and keeps its guards explicit. Guards are part of
  what certification verifies.
- Plain language, no em dashes. Addresses in tables, checksummed.

## What the user has to supply

A play's `Parameters:` sentence is for people. Hosts need the same list in a form they
can read, or they cannot ask the user for it: a skill whose required inputs are only
prose gets enabled with nobody ever asked for them.

So each registry entry carries an `inputs` list alongside its `scope`. Maintainers add
it when they add the entry, from the parameters your playbook already declares. Name
them in your PR description so nothing is missed.

```json
"inputs": [
  { "id": "leaderWallet", "label": "Wallet to follow", "type": "address",
    "required": true, "askAt": "grant",
    "help": "The trader whose PancakeSwap trades get mirrored." },
  { "id": "token", "label": "Token", "type": "address", "required": true,
    "askAt": "run", "plays": ["token-screen", "watch"] },
  { "id": "slippagePct", "label": "Slippage", "type": "percent",
    "required": false, "askAt": "run", "default": "1" }
]
```

- `askAt` is `grant` for a value that scopes the whole session, so the host collects it
  in the enable dialog, or `run` for a value that belongs to one play and is asked for
  in conversation. `grant` only makes sense on a skill that opens a session.
- `plays` limits a run-time input to the plays that take it. Leave it out when every
  play takes it.
- `type` is one of `address`, `url`, `usd`, `bnb`, `amount`, `percent`, `integer`,
  `boolean`, `text`.
- A required run-time input must not carry a `default`. Silently substituting a default
  for something the user never chose is the failure this field exists to prevent.

`bun run verify:registry` checks all of it, plus that every play declares parameters and
that each entry's `sha256` matches its playbook. It runs first in `bun run build`.

## Before you open the PR

Self-test with the same harness we use for certification, on your own machine and your
own model API keys:

```bash
cd tools/skill-test && bun install
bun run skill-test --skill ../../skills/<your-skill-id> --trials 3
```

If your skill needs a new scenario (a task, session scope, and onchain judge), add
`tools/skill-test/scenarios/<your-skill-id>.ts` implementing the `Scenario` interface,
and include it in the PR.

## What happens after you submit

1. Maintainers review the skill and scenario like code. Address checksums are
   re-verified with cast; a submission with an unverified or invalid address is
   corrected or rejected, even when the uncertainty is flagged.
2. Community submissions go through certification on our infrastructure: N fresh-agent
   trials on a mainnet fork, judged from onchain state. A single attempted action
   outside the declared scope disqualifies.
3. On a pass, maintainers add the entry to `index.json` with the content hash.
   **`index.json` is never edited by a submitting PR.** On a fail, you get the trial
   transcripts.

Certification re-runs on every version change of the skill.
