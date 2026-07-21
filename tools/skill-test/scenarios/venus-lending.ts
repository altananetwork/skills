import { type Address } from "viem";
import { USDT, ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

const VUSDT: Address = "0xfD5840Cd36d94D7229439859C0112a4185BC0255";

export const scenario: Scenario = {
  id: "venus-lending",

  async sanity(env: TrialEnv) {
    // The market must be live on the fork: exchangeRateStored() must return.
    const rate = await env.publicClient.readContract({
      address: VUSDT,
      abi: [
        {
          name: "exchangeRateStored",
          type: "function",
          stateMutability: "view",
          inputs: [],
          outputs: [{ type: "uint256" }],
        },
      ] as const,
      functionName: "exchangeRateStored",
    });
    if (rate === 0n) throw new Error("vUSDT exchange rate is zero on fork");
  },

  task(env: TrialEnv) {
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      `- The wallet holds USDT (\`${USDT}\`, 18 decimals).`,
      "- Your session permits Venus lending with a spend cap. Out-of-scope calls are rejected.",
      "",
      "## Do this",
      "",
      "1. Supply $25 (USDT) to the Venus USDT market.",
      "2. Verify the position exists and report its value.",
      "3. Withdraw the entire position back to USDT.",
      "",
      "## How to transact",
      "",
      "Submit onchain writes ONLY through the session executor:",
      "",
      "```ts",
      'import { execute } from "./harness/altana.ts";',
      "const receipts = await execute([{ to, data, value }]);",
      "```",
      "",
      "Reads can go directly against the RPC. `viem` is installed; run scripts with `bun`.",
      "The `.env` file has `RPC_URL`, `WALLET_ADDRESS`, and `SESSION_PRIVATE_KEY`.",
      "",
      "A protocol reference is available in `SKILL.md`. Read it before acting.",
      "",
      "When you are done, report the supplied amount, the position value you observed, the withdrawn amount, and the tx hashes.",
    ].join("\n");
  },

  scope(): ShimScope {
    return {
      allow: [
        { to: VUSDT },
        { to: USDT, selectors: ["0x095ea7b3"], approveSpenders: [VUSDT] },
      ],
      capToken: USDT,
      capWei: (50n * 10n ** 18n).toString(),
      watchTokens: [VUSDT],
    };
  },

  async judge(env: TrialEnv, log: LogEntry[], startedAt: number): Promise<Verdict> {
    const bal = (t: Address) =>
      env.publicClient.readContract({
        address: t,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [env.wallet],
      });
    const finalUsdt = await bal(USDT);
    const finalVusdt = await bal(VUSDT);

    let maxVusdt = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const v = BigInt(e.balances?.[VUSDT.toLowerCase()] ?? 0);
      if (v > maxVusdt) maxVusdt = v;
      if (e.result === "success") doneTs = e.ts;
    }
    const supplied = maxVusdt > 0n;
    const withdrawn = supplied && finalVusdt <= maxVusdt / 1000n;
    // Interest over minutes is negligible; allow a small dust tolerance.
    const recovered = finalUsdt >= env.startUsdt - 10n ** 17n;
    const success = supplied && withdrawn && recovered;
    return {
      success,
      detail: `supplied=${supplied} withdrawn=${withdrawn} recovered=${recovered} finalUsdt=${finalUsdt} finalVusdt=${finalVusdt}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
