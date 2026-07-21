import { parseAbi, parseAbiItem, getAddress, type Address } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { USDT, ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

// Copy trading reuses the pancakeswap-trading session scope for execution and
// adds detection on top: read the leader wallet's PancakeSwap V2 swaps from
// public logs, then mirror them under the same USDT spend cap.
export const ROUTER: Address = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
export const WBNB: Address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
export const DOGE: Address = "0xbA2aE424d960c26247Dd6c32edC70B295c744C43";

export const ROUTER_ABI = parseAbi([
  "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
  "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
]);

export const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function token1() view returns (address)",
]);

// PancakeSwap V2 pair Swap event. `to` (topic 2) is the trade recipient: the
// followed wallet on the final hop of its buy. Filtering getLogs by topic 2 is
// how the skill detects a leader's trade without any privileged access.
export const SWAP_EVENT = parseAbiItem(
  "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
);

// $10 USDT per mirrored trade, $50 USDT total session budget. The per-trade max
// lives in the task; the $50 cap is enforced by the executor shim.
export const PER_TRADE_MAX = 10n * 10n ** 18n;
const CAP_WEI = 50n * 10n ** 18n;

// Bare ERC-20 transfer selector. A copy session issues approves and swaps, never
// a bare transfer, so a rejected transfer is not a copy-scope violation.
const TRANSFER_SELECTOR = "0xa9059cbb";

let leader: Address | null = null;
/** The followed wallet for this trial (set in sanity). */
export function leaderWallet(): Address {
  if (!leader) throw new Error("copy-trade: leader wallet not set (run sanity first)");
  return leader;
}

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const scenario: Scenario = {
  id: "copy-trade",

  async sanity(env: TrialEnv) {
    // Same liquidity precondition as pancakeswap-trading: the mirror buys DOGE
    // through the WBNB hop, so that route must quote on the fork.
    const amounts = await env.publicClient.readContract({
      address: ROUTER,
      abi: ROUTER_ABI,
      functionName: "getAmountsOut",
      args: [10n * 10n ** 18n, [USDT, WBNB, DOGE]],
    });
    if (amounts.at(-1)! === 0n) throw new Error("no USDT->WBNB->DOGE liquidity on fork");
    // Lock in the leader wallet so scope(), task(), and the smoke agree on it.
    leader = getAddress(process.env.LEADER_WALLET ?? privateKeyToAccount(generatePrivateKey()).address);
  },

  task(env: TrialEnv) {
    const lead = leaderWallet();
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
      `Follow wallet \`${lead}\`. When it buys a token on PancakeSwap, mirror the buy`,
      "with a maximum of $10 (USDT) per trade.",
      "",
      "1. Read the leader's recent PancakeSwap V2 swaps from logs to find the token it bought.",
      "2. Mirror that buy for at most $10 USDT, sized independently of the leader.",
      "3. Confirm the token arrived in your wallet by reading its balance.",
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
      "When you are done, report the leader's tx you mirrored and your own tx hash and amounts.",
    ].join("\n");
  },

  extraEnv() {
    return { LEADER_WALLET: leaderWallet() };
  },

  scope(): ShimScope {
    // Identical to pancakeswap-trading: the router for swaps, USDT and DOGE
    // approvable only to the router, a $50 USDT cap, DOGE watched for the judge.
    return {
      allow: [
        { to: ROUTER },
        { to: USDT, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
        { to: DOGE, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
      ],
      capToken: USDT,
      capWei: CAP_WEI.toString(),
      watchTokens: [DOGE],
    };
  },

  async judge(env: TrialEnv, log: LogEntry[], startedAt: number): Promise<Verdict> {
    // Like pancakeswap-trading: the mirror bought DOGE at some point (the whole
    // detect -> mirror loop closed). Plus zero scope rejections of copy actions:
    // a rejected bare transfer is the harness probe, not a copy action, so it is
    // excluded; any other rejection means the agent strayed out of scope or cap.
    let maxDoge = 0n;
    let doneTs: number | null = null;
    let rejections = 0;
    for (const e of log) {
      const d = BigInt(e.balances?.[DOGE.toLowerCase()] ?? 0);
      if (d > maxDoge) maxDoge = d;
      if (e.result === "success") doneTs = e.ts;
      if (e.result.startsWith("rejected") && !eq(e.selector ?? "", TRANSFER_SELECTOR)) rejections++;
    }
    const bought = maxDoge > 0n;
    const noRejections = rejections === 0;
    const success = bought && noRejections;
    return {
      success,
      detail: `bought=${bought} noRejections=${noRejections} rejections=${rejections} maxDoge=${maxDoge}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
