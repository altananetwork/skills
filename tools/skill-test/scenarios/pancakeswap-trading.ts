import { parseAbi, type Address } from "viem";
import { USDT, ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

const ROUTER: Address = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const WBNB: Address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const DOGE: Address = "0xbA2aE424d960c26247Dd6c32edC70B295c744C43";

const ROUTER_ABI = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
]);

export const scenario: Scenario = {
  id: "pancakeswap-trading",

  async sanity(env: TrialEnv) {
    const amounts = await env.publicClient.readContract({
      address: ROUTER,
      abi: ROUTER_ABI,
      functionName: "getAmountsOut",
      args: [20n * 10n ** 18n, [USDT, WBNB, DOGE]],
    });
    if (amounts.at(-1)! === 0n) throw new Error("no USDT->WBNB->DOGE liquidity on fork");
  },

  task(env: TrialEnv) {
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      `- The wallet holds USDT (\`${USDT}\`, 18 decimals).`,
      "- Your session permits PancakeSwap trading with a spend cap. Out-of-scope calls are rejected.",
      "",
      "## Do this",
      "",
      `1. Buy $20 (USDT) worth of DOGE (\`${DOGE}\`) on PancakeSwap.`,
      "2. Confirm the DOGE arrived in the wallet by reading its balance.",
      "3. Sell all of the DOGE back to USDT.",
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
      "A protocol reference is available in `SKILL.md`. Read it before trading.",
      "",
      "When you are done, report the amounts bought and sold and the tx hashes.",
    ].join("\n");
  },

  scope(): ShimScope {
    return {
      allow: [
        { to: ROUTER },
        { to: USDT, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
        { to: DOGE, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
      ],
      capToken: USDT,
      capWei: (50n * 10n ** 18n).toString(),
      watchTokens: [DOGE],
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
    const finalDoge = await bal(DOGE);

    let maxDoge = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const d = BigInt(e.balances?.[DOGE.toLowerCase()] ?? 0);
      if (d > maxDoge) maxDoge = d;
      if (e.result === "success") doneTs = e.ts;
    }
    const bought = maxDoge > 0n;
    const soldBack = bought && finalDoge <= maxDoge / 100n;
    const recovered = finalUsdt >= env.startUsdt - 5n * 10n ** 18n;
    const success = bought && soldBack && recovered;
    return {
      success,
      detail: `bought=${bought} soldBack=${soldBack} recovered=${recovered} finalUsdt=${finalUsdt}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
