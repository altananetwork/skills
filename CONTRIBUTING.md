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
