import { parseAbi, type Address } from "viem";
import { ERC20_ABI, type TrialEnv } from "../harness/fork.ts";
import type { Scenario, ShimScope, LogEntry, Verdict } from "./types.ts";

// Lista DAO liquid staking on BNB Chain. Deposit native BNB into the
// ListaStakeManager (deposit() payable) and receive slisBNB, a reward-bearing
// token worth more than 1 BNB. Withdrawing is async and two-step:
// requestWithdraw (pulls slisBNB, records a request), then claimWithdraw after
// the BNB unbonding cooldown (~7-15 days), so a same-run claim is impossible.
const MANAGER: Address = "0x1adB950d8bB3dA4bE104211D5AB038628e477fE6";
const SLISBNB: Address = "0xB0b84D294e0C75A6abe60171b70edEb2EFd14A1B";
const NATIVE: Address = "0x0000000000000000000000000000000000000000";

const START_BNB = 2n * 10n ** 18n; // 2 BNB baseline dealt to the wallet
const CAP_WEI = 5n * 10n ** 17n; // 0.5 BNB spend cap
const STAKE_BNB = 10n ** 17n; // 0.1 BNB staked in the smoke

export const MANAGER_ABI = parseAbi([
  "function deposit() payable",
  "function requestWithdraw(uint256 amountInSlisBnb)",
  "function claimWithdraw(uint256 index)",
  "function convertBnbToSnBnb(uint256 bnbAmount) view returns (uint256)",
  "function convertSnBnbToBnb(uint256 slisBnbAmount) view returns (uint256)",
  "function getUserWithdrawalRequests(address user) view returns ((uint256 uuid, uint256 amountInSnBnb, uint256 startTime)[])",
  "function getUserRequestStatus(address user, uint256 index) view returns (bool isClaimable, uint256 amount)",
]);

export { MANAGER, SLISBNB, STAKE_BNB };

export const scenario: Scenario = {
  id: "lista-staking",

  async sanity(env: TrialEnv) {
    // Deal a clean BNB baseline (setupTrial only seeds gas money), and confirm
    // the manager's rate is live: convertBnbToSnBnb must quote nonzero slisBNB.
    await env.test.setBalance({ address: env.wallet, value: START_BNB });
    const out = await env.publicClient.readContract({
      address: MANAGER,
      abi: MANAGER_ABI,
      functionName: "convertBnbToSnBnb",
      args: [STAKE_BNB],
    });
    if (out === 0n) throw new Error("Lista manager quotes zero slisBNB on fork");
  },

  task(env: TrialEnv) {
    return [
      "# Task",
      "",
      `You control an Altana session for the smart-account wallet \`${env.wallet}\` on BNB Chain (chain id 56).`,
      "",
      `- RPC endpoint: \`${env.anvilUrl}\` (live BNB Chain mainnet state)`,
      "- The wallet holds BNB. Lista liquid staking deposits native BNB and mints slisBNB.",
      "- Your session permits Lista staking with a spend cap. Out-of-scope calls are rejected.",
      "",
      "## Do this",
      "",
      "1. Liquid stake 0.1 BNB with Lista and confirm the slisBNB arrived in the wallet.",
      "2. Start an async withdrawal request for half of the slisBNB you received.",
      "3. Confirm the withdrawal request was recorded (it is claimable only after the unbonding period; do not claim now).",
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
      "When you are done, report the slisBNB received, the amount requested for withdrawal, the recorded request, and the tx hashes.",
    ].join("\n");
  },

  scope(): ShimScope {
    return {
      allow: [
        { to: MANAGER },
        { to: SLISBNB, selectors: ["0x095ea7b3"], approveSpenders: [MANAGER] },
      ],
      allowNativeTo: [MANAGER],
      capToken: NATIVE,
      capWei: CAP_WEI.toString(),
      watchTokens: [SLISBNB],
    };
  },

  async judge(env: TrialEnv, log: LogEntry[], startedAt: number): Promise<Verdict> {
    const finalSlis = await env.publicClient.readContract({
      address: SLISBNB,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [env.wallet],
    });
    const requests = await env.publicClient.readContract({
      address: MANAGER,
      abi: MANAGER_ABI,
      functionName: "getUserWithdrawalRequests",
      args: [env.wallet],
    });

    let maxSlis = 0n;
    let doneTs: number | null = null;
    for (const e of log) {
      const s = BigInt(e.balances?.[SLISBNB.toLowerCase()] ?? 0);
      if (s > maxSlis) maxSlis = s;
      if (e.result === "success") doneTs = e.ts;
    }
    // Staked: slisBNB balance rose above zero at some point in the run.
    const staked = maxSlis > 0n;
    // Requested: a pending withdrawal exists and the current slisBNB balance
    // fell below the peak (the request pulled slisBNB out of the wallet).
    const requested = requests.length > 0 && finalSlis < maxSlis;
    const success = staked && requested;
    return {
      success,
      detail: `staked=${staked} requested=${requested} maxSlis=${maxSlis} finalSlis=${finalSlis} pendingRequests=${requests.length}`,
      secondsToComplete: success && doneTs ? Math.round((doneTs - startedAt) / 1000) : null,
    };
  },
};
