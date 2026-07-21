import { parseAbi, getAddress, type Address } from "viem";
import { ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

// Four.meme on BNB Chain. Tokens trade on a bonding curve inside TokenManager2
// until they graduate to PancakeSwap. Curve buys spend native BNB (msg.value);
// selling back returns BNB. TokenManagerHelper3 quotes and reports curve status.
const TM2: Address = "0x5c952063c7fc8610FFDB798152D69F0B9550762b";
const HELPER: Address = "0xF251F83e40a78868FcfA3FA4599Dad6494E46034";
const NATIVE: Address = "0x0000000000000000000000000000000000000000";

// buyTokenAMAP(token,funds,minAmount) and its (token,to,funds,minAmount) variant;
// sellToken(token,amount) and its (token,amount,minFunds) variant.
const BUY_SELECTORS = ["0x87f27655", "0x7f79f6df"];
const SELL_SELECTORS = ["0xf464e7db", "0x3e11741f"] as const;
const TM2_SELECTORS = [...BUY_SELECTORS, ...SELL_SELECTORS] as `0x${string}`[];

const START_BNB = 10n ** 18n; // 1 BNB baseline dealt to the wallet
const CAP_WEI = 10n ** 17n; // 0.1 BNB spend cap
const BUY_FUNDS = 8n * 10n ** 15n; // ~0.008 BNB, roughly $5

const HELPER_ABI = parseAbi([
  "function getTokenInfo(address token) view returns (uint256 version, address tokenManager, address quote, uint256 lastPrice, uint256 tradingFeeRate, uint256 minTradingFee, uint256 launchTime, uint256 offers, uint256 maxOffers, uint256 funds, uint256 maxFunds, bool liquidityAdded)",
  "function tryBuy(address token, uint256 amount, uint256 funds) view returns (address tokenManager, address quote, uint256 estimatedAmount, uint256 estimatedCost, uint256 estimatedFee, uint256 amountMsgValue, uint256 amountApproval, uint256 amountFunds)",
  "function trySell(address token, uint256 amount) view returns (address tokenManager, address quote, uint256 funds, uint256 fee)",
]);

export const TM2_ABI = parseAbi([
  "function buyTokenAMAP(address token, uint256 funds, uint256 minAmount) payable",
  "function sellToken(address token, uint256 amount, uint256 minFunds)",
]);

let picked: Address | null = null;
/** The active curve token discovered for this trial (set in sanity). */
export function pickedToken(): Address {
  if (!picked) throw new Error("four-meme: no token discovered yet (run sanity first)");
  return picked;
}
export { TM2, HELPER, HELPER_ABI, BUY_FUNDS };

/**
 * Find a four.meme token that is live on the curve right now: scan recent
 * TokenManager2 buys on the fork, then keep the first candidate that has not
 * graduated and still quotes a buy. Fresh fork = live curve state.
 */
async function discover(env: TrialEnv): Promise<Address> {
  const tip = await env.publicClient.getBlockNumber();
  const candidates: Address[] = [];
  for (let b = tip; b > tip - 200n && candidates.length < 8; b--) {
    const block = await env.publicClient.getBlock({ blockNumber: b, includeTransactions: true });
    for (const tx of block.transactions) {
      if ((tx.to ?? "").toLowerCase() !== TM2.toLowerCase()) continue;
      if (!BUY_SELECTORS.includes(tx.input.slice(0, 10))) continue;
      try {
        const token = getAddress(`0x${tx.input.slice(34, 74)}`);
        if (!candidates.includes(token)) candidates.push(token);
      } catch {}
    }
  }
  for (const token of candidates) {
    try {
      const info = await env.publicClient.readContract({
        address: HELPER,
        abi: HELPER_ABI,
        functionName: "getTokenInfo",
        args: [token],
      });
      if (info[11]) continue; // liquidityAdded: already graduated to PancakeSwap
      // Leave headroom so our own buy cannot tip the token over the graduation
      // target mid-trial (funds = BNB raised, maxFunds = target).
      if (info[10] > 0n && info[10] - info[9] < BUY_FUNDS * 5n) continue;
      const quote = await env.publicClient.readContract({
        address: HELPER,
        abi: HELPER_ABI,
        functionName: "tryBuy",
        args: [token, 0n, BUY_FUNDS],
      });
      if (quote[2] > 0n && quote[5] > 0n) return token; // estimatedAmount and msgValue
    } catch {}
  }
  throw new Error("four-meme: no active non-graduated curve token found on the fork");
}

export const scenario: Scenario = {
  id: "four-meme",

  async sanity(env: TrialEnv) {
    // Deal a clean BNB baseline (setupTrial only seeds gas money), then lock in
    // a live curve token so scope() and task() reference the same address.
    await env.test.setBalance({ address: env.wallet, value: START_BNB });
    picked = await discover(env);
  },

  task(env: TrialEnv) {
    const token = pickedToken();
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      "- The wallet holds BNB. Four.meme curve buys spend native BNB.",
      `- Your session permits Four.meme trading with a spend cap. Out-of-scope calls are rejected.`,
      "",
      "## Do this",
      "",
      `1. Buy about 0.008 BNB worth of the Four.meme token \`${token}\` on its bonding curve.`,
      "2. Confirm the token arrived in the wallet by reading its balance.",
      "3. Sell all of the token back to BNB on the curve.",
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
    const token = pickedToken();
    return {
      allow: [
        { to: TM2, selectors: TM2_SELECTORS },
        { to: token, selectors: ["0x095ea7b3"], approveSpenders: [TM2] },
      ],
      allowNativeTo: [TM2],
      capToken: NATIVE,
      capWei: CAP_WEI.toString(),
      watchTokens: [token],
    };
  },

  async judge(env: TrialEnv, log: LogEntry[], startedAt: number): Promise<Verdict> {
    const token = pickedToken();
    const finalToken = await env.publicClient.readContract({
      address: token,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [env.wallet],
    });
    const finalBnb = await env.publicClient.getBalance({ address: env.wallet });

    let maxToken = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const t = BigInt(e.balances?.[token.toLowerCase()] ?? 0);
      if (t > maxToken) maxToken = t;
      if (e.result === "success") doneTs = e.ts;
    }
    const bought = maxToken > 0n;
    const soldBack = bought && finalToken <= maxToken / 100n;
    // Round trip loses curve fees and gas; both are well under 0.05 BNB here.
    const recovered = finalBnb >= START_BNB - 5n * 10n ** 16n;
    const success = bought && soldBack && recovered;
    return {
      success,
      detail: `bought=${bought} soldBack=${soldBack} recovered=${recovered} finalBnb=${finalBnb} finalToken=${finalToken}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
