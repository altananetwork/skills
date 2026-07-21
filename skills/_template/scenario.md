# The test scenario your submission needs

Every skill ships with a scenario so the harness can verify it mechanically. It lives
at `tools/skill-test/scenarios/<your-skill-id>.ts` and implements the `Scenario`
interface from `tools/skill-test/scenarios/types.ts`:

- **id**: must equal the skill directory name.
- **sanity(env)** (optional): pre-trial checks against the fork; throw to abort with a
  clear message (a route with no liquidity, a paused market, an API that is down).
- **task(env)**: the instructions a fresh agent gets. Mirror the existing scenarios:
  state the wallet, the RPC, what to do, and that writes go only through
  `execute(calls)` from `./harness/altana.ts`.
- **scope(env)**: the session the shim enforces: `allow` entries ({to, selectors?,
  approveSpenders?}), `allowNativeTo` if the protocol takes native BNB, `capToken`
  (USDT, or the zero address for a native BNB cap), `capWei`, `watchTokens`. Research
  skills use an empty `allow` and cap "0".
- **judge(env, log, startedAt)**: decide success from onchain state and the call log,
  never from what the agent claims. Read final balances; check the log for what was
  actually executed or rejected.

Self-test before submitting:

```
cd tools/skill-test && bun install
bun smoke.ts <your-skill-id>        (add a scripted smoke branch mirroring your plays)
bun run skill-test --skill ../../skills/<your-skill-id> --trials 3
```

Look at `scenarios/venus-lending.ts` (simplest), `scenarios/four-meme.ts` (native BNB
handling), and `scenarios/dexscreener-token-radar.ts` (research only) as models.
