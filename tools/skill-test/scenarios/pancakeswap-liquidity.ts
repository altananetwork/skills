import { parseAbi, type Address } from "viem";
import { USDT, ERC20_ABI, dealToken, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

// PancakeSwap V2 liquidity provision on BNB Chain. Deposit two tokens at the
// pool's live ratio into the router (addLiquidity) and receive an LP token; the
// LP token is the pair contract itself. Removing burns the LP back to both
// tokens. This exercises the USDT/WBNB pool: the wallet is dealt USDT by the
// harness and gets WBNB dealt directly in sanity(), so no swap is needed.
const ROUTER: Address = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
const FACTORY: Address = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const WBNB: Address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const PAIR: Address = "0x16b9a82891338f9bA80E2D6970FddA79D1eb0daE"; // USDT/WBNB LP token

const DEAL_WBNB = 5n * 10n ** 17n; // 0.5 WBNB dealt to the wallet in sanity()
const ADD_USDT = 10n * 10n ** 18n; // 10 USDT deposited (matching WBNB derived from ratio)

export const ROUTER_ABI = parseAbi([
  "function addLiquidity(address tokenA, address tokenB, uint256 amountADesired, uint256 amountBDesired, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline) returns (uint256 amountA, uint256 amountB, uint256 liquidity)",
  "function removeLiquidity(address tokenA, address tokenB, uint256 liquidity, uint256 amountAMin, uint256 amountBMin, address to, uint256 deadline) returns (uint256 amountA, uint256 amountB)",
]);

export const PAIR_ABI = parseAbi([
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function token0() view returns (address)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address a) view returns (uint256)",
]);

export { ROUTER, WBNB, PAIR, ADD_USDT, DEAL_WBNB };

export const scenario: Scenario = {
  id: "pancakeswap-liquidity",

  async sanity(env: TrialEnv) {
    // The wallet needs WBNB to pair against its USDT: deal it directly so no
    // swap is required. Then confirm the pool is live (reserves nonzero).
    await dealToken(env.test, env.publicClient, WBNB, env.wallet, DEAL_WBNB);
    const [r0, r1] = await env.publicClient.readContract({
      address: PAIR,
      abi: PAIR_ABI,
      functionName: "getReserves",
    });
    if (r0 === 0n || r1 === 0n) throw new Error("USDT/WBNB pool has no reserves on fork");
    const token0 = await env.publicClient.readContract({
      address: PAIR,
      abi: PAIR_ABI,
      functionName: "token0",
    });
    if (token0.toLowerCase() !== USDT.toLowerCase())
      throw new Error(`unexpected token0 ${token0}; scenario assumes USDT is token0`);
  },

  task(env: TrialEnv) {
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      `- The wallet holds USDT (\`${USDT}\`, 18 decimals) and WBNB (\`${WBNB}\`).`,
      "- Your session permits PancakeSwap V2 liquidity provision with a spend cap. Out-of-scope calls are rejected.",
      "",
      "## Do this",
      "",
      "1. Add about $20 of liquidity to the PancakeSwap V2 USDT/WBNB pool: pair USDT and WBNB at the pool's current ratio and receive LP tokens.",
      "2. Confirm the LP tokens arrived by reading your balance of the pair contract.",
      "3. Remove all of the liquidity, burning the LP tokens back to USDT and WBNB.",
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
      "When you are done, report the amounts deposited, the LP tokens received, the amounts recovered, and the tx hashes.",
    ].join("\n");
  },

  scope(): ShimScope {
    return {
      allow: [
        { to: ROUTER },
        { to: USDT, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
        { to: WBNB, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
        { to: PAIR, selectors: ["0x095ea7b3"], approveSpenders: [ROUTER] },
      ],
      capToken: USDT,
      capWei: (50n * 10n ** 18n).toString(),
      watchTokens: [PAIR],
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
    const finalLp = await bal(PAIR);

    let maxLp = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const l = BigInt(e.balances?.[PAIR.toLowerCase()] ?? 0);
      if (l > maxLp) maxLp = l;
      if (e.result === "success") doneTs = e.ts;
    }
    // Added: LP balance rose above zero at some point in the run.
    const added = maxLp > 0n;
    // Removed: the final LP balance is back to (near) zero.
    const removed = added && finalLp <= maxLp / 1000n;
    // Add then remove is fee-free; only rounding dust is lost. Allow 0.1 USDT.
    const recovered = finalUsdt >= env.startUsdt - 10n ** 17n;
    const success = added && removed && recovered;
    return {
      success,
      detail: `added=${added} removed=${removed} recovered=${recovered} maxLp=${maxLp} finalLp=${finalLp} finalUsdt=${finalUsdt}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
