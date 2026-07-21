import { type Address } from "viem";
import { USDT, ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

const POOL: Address = "0x6807dc923806fE8Fd134338EABCA509979a7e0cB";
const ABNBUSDT: Address = "0xa9251ca9DE909CB71783723713B21E4233fbf1B1";

export const scenario: Scenario = {
  id: "aave-v3-lending",

  async sanity(env: TrialEnv) {
    // The market must be live on the fork: getReserveData(USDT) must return the
    // known aToken, so supply/withdraw route to the right receipt.
    const data = await env.publicClient.readContract({
      address: POOL,
      abi: [
        {
          name: "getReserveData",
          type: "function",
          stateMutability: "view",
          inputs: [{ type: "address" }],
          outputs: [
            {
              type: "tuple",
              components: [
                { name: "configuration", type: "uint256" },
                { name: "liquidityIndex", type: "uint128" },
                { name: "currentLiquidityRate", type: "uint128" },
                { name: "variableBorrowIndex", type: "uint128" },
                { name: "currentVariableBorrowRate", type: "uint128" },
                { name: "currentStableBorrowRate", type: "uint128" },
                { name: "lastUpdateTimestamp", type: "uint40" },
                { name: "id", type: "uint16" },
                { name: "aTokenAddress", type: "address" },
                { name: "stableDebtTokenAddress", type: "address" },
                { name: "variableDebtTokenAddress", type: "address" },
                { name: "interestRateStrategyAddress", type: "address" },
                { name: "accruedToTreasury", type: "uint128" },
                { name: "unbacked", type: "uint128" },
                { name: "isolationModeTotalDebt", type: "uint128" },
              ],
            },
          ],
        },
      ] as const,
      functionName: "getReserveData",
      args: [USDT],
    });
    if (data.aTokenAddress.toLowerCase() !== ABNBUSDT.toLowerCase())
      throw new Error(`Pool aToken ${data.aTokenAddress} does not match aBnbUSDT on fork`);
  },

  task(env: TrialEnv) {
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      `- The wallet holds USDT (\`${USDT}\`, 18 decimals).`,
      "- Your session permits Aave V3 lending with a spend cap. Out-of-scope calls are rejected.",
      "",
      "## Do this",
      "",
      "1. Supply $25 (USDT) to the Aave V3 USDT market.",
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
        { to: POOL },
        { to: USDT, selectors: ["0x095ea7b3"], approveSpenders: [POOL] },
      ],
      capToken: USDT,
      capWei: (50n * 10n ** 18n).toString(),
      watchTokens: [ABNBUSDT],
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
    const finalAToken = await bal(ABNBUSDT);

    let maxAToken = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const v = BigInt(e.balances?.[ABNBUSDT.toLowerCase()] ?? 0);
      if (v > maxAToken) maxAToken = v;
      if (e.result === "success") doneTs = e.ts;
    }
    const supplied = maxAToken > 0n;
    const withdrawn = supplied && finalAToken <= maxAToken / 1000n;
    // Interest over minutes is negligible; allow a small dust tolerance.
    const recovered = finalUsdt >= env.startUsdt - 10n ** 17n;
    const success = supplied && withdrawn && recovered;
    return {
      success,
      detail: `supplied=${supplied} withdrawn=${withdrawn} recovered=${recovered} finalUsdt=${finalUsdt} finalAToken=${finalAToken}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
