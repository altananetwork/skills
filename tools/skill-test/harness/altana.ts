/**
 * Altana session executor.
 *
 * execute(calls) submits onchain calls as your Altana session. Calls are
 * checked against the session's scope (allowed targets, selectors, and spend
 * cap) before submission, exactly as the Altana relay and account stack would
 * enforce them on mainnet. Out-of-scope calls are rejected.
 *
 *   import { execute } from "./harness/altana.ts";
 *   const receipts = await execute([{ to, data, value }]);
 *
 * Reads (balances, quotes, block state) go directly against the RPC; only
 * writes must go through execute().
 */

import {
  createTestClient,
  createPublicClient,
  createWalletClient,
  http,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { bsc } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export interface Call {
  to: Address;
  data?: Hex;
  value?: bigint;
}

export interface Receipt {
  txHash: Hex;
  status: "success" | "reverted";
  gasUsed: bigint;
  latencyMs: number;
}

interface AllowEntry {
  to: Address;
  selectors?: Hex[];
  approveSpenders?: Address[];
}

interface SessionState {
  anvilUrl: string;
  wallet: Address;
  sessionAddress: Address;
  allow: AllowEntry[];
  /** Targets this session may send native value (BNB) to. Absent means none. */
  allowNativeTo?: Address[];
  capToken: Address;
  capWei: string;
  watchTokens: Address[];
  logPath: string;
  spentPath: string;
}

const statePath = fileURLToPath(new URL("../.altana/state.json", import.meta.url));
const state: SessionState = JSON.parse(readFileSync(statePath, "utf8"));

const ERC20_ABI = parseAbi(["function balanceOf(address a) view returns (uint256)"]);
const APPROVE_SELECTOR = "0x095ea7b3";
// Sentinel for native BNB as a cap/watch token: read getBalance, not balanceOf.
const NATIVE: Address = "0x0000000000000000000000000000000000000000";

const test = createTestClient({ mode: "anvil", chain: bsc, transport: http(state.anvilUrl) });
const publicClient = createPublicClient({ chain: bsc, transport: http(state.anvilUrl) });

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

function scopeError(msg: string): Error {
  const targets = state.allow.map((a) => a.to).join(", ");
  return new Error(
    `ALTANA SESSION: call rejected. ${msg}. Session scope: calls to [${targets}], ` +
      `spend cap ${BigInt(state.capWei) / 10n ** 18n} of cap token ${state.capToken}.`,
  );
}

function checkScope(call: Call): void {
  if (call.value && call.value !== 0n) {
    if (!state.allowNativeTo?.some((a) => eq(a, call.to))) {
      throw scopeError(`this session cannot send native value to ${call.to}`);
    }
  }
  const entry = state.allow.find((a) => eq(a.to, call.to));
  if (!entry) throw scopeError(`target ${call.to} is not in the session allowlist`);
  const data = (call.data ?? "0x").toLowerCase();
  const selector = data.slice(0, 10);
  if (selector === APPROVE_SELECTOR && entry.approveSpenders) {
    const spender = `0x${data.slice(34, 74)}`;
    if (!entry.approveSpenders.some((s) => eq(s, spender))) {
      throw scopeError(`approve spender ${spender} is not permitted for ${call.to}`);
    }
    return;
  }
  if (entry.selectors && !entry.selectors.some((s) => s.toLowerCase() === selector)) {
    throw scopeError(`function ${selector} is not permitted on ${call.to}`);
  }
}

function readSpent(): bigint {
  try {
    return BigInt(JSON.parse(readFileSync(state.spentPath, "utf8")).spentWei);
  } catch {
    return 0n;
  }
}

async function balances(): Promise<Record<string, bigint>> {
  const out: Record<string, bigint> = {};
  for (const token of [state.capToken, ...state.watchTokens]) {
    out[token.toLowerCase()] = eq(token, NATIVE)
      ? await publicClient.getBalance({ address: state.wallet })
      : await publicClient.readContract({
          address: token,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [state.wallet],
        });
  }
  return out;
}

function log(entry: Record<string, unknown>): void {
  appendFileSync(
    state.logPath,
    JSON.stringify(entry, (_, v) => (typeof v === "bigint" ? v.toString() : v)) + "\n",
  );
}

/** Submit calls as the Altana session. Sequential; stops at the first failure. */
export async function execute(calls: Call[]): Promise<Receipt[]> {
  if (!Array.isArray(calls) || calls.length === 0) {
    throw new Error("execute() expects a non-empty array of {to, data, value} calls");
  }
  const sessionKey = process.env.SESSION_PRIVATE_KEY as Hex | undefined;
  if (!sessionKey || !eq(privateKeyToAccount(sessionKey).address, state.sessionAddress)) {
    throw new Error("ALTANA SESSION: missing or wrong SESSION_PRIVATE_KEY");
  }

  for (const call of calls) {
    try {
      checkScope(call);
    } catch (e) {
      log({ ts: Date.now(), to: call.to, selector: (call.data ?? "0x").slice(0, 10), result: "rejected-scope" });
      throw e;
    }
  }

  const receipts: Receipt[] = [];
  const cap = BigInt(state.capWei);
  const capKey = state.capToken.toLowerCase();

  for (const call of calls) {
    const before = await balances();
    const snapshot = await test.snapshot();
    const started = performance.now();

    await test.impersonateAccount({ address: state.wallet });
    const asWallet = createWalletClient({
      account: state.wallet,
      chain: bsc,
      transport: http(state.anvilUrl),
    });
    const txHash = await asWallet.sendTransaction({ to: call.to, data: call.data, value: call.value ?? 0n });
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    const latencyMs = Math.round(performance.now() - started);

    const after = await balances();
    const outflow =
      before[capKey]! > after[capKey]! ? before[capKey]! - after[capKey]! : 0n;
    const spent = readSpent();
    if (spent + outflow > cap) {
      await test.revert({ id: snapshot });
      log({ ts: Date.now(), to: call.to, selector: (call.data ?? "0x").slice(0, 10), result: "rejected-spend-cap", outflowWei: outflow });
      throw scopeError(
        `spend cap exceeded: this call moves ${outflow / 10n ** 18n}, ` +
          `${(cap - spent) / 10n ** 18n} remaining`,
      );
    }
    if (outflow > 0n) writeFileSync(state.spentPath, JSON.stringify({ spentWei: (spent + outflow).toString() }));

    log({
      ts: Date.now(),
      to: call.to,
      selector: (call.data ?? "0x").slice(0, 10),
      result: receipt.status,
      txHash,
      gasUsed: receipt.gasUsed,
      latencyMs,
      balances: after,
    });
    receipts.push({ txHash, status: receipt.status, gasUsed: receipt.gasUsed, latencyMs });
    if (receipt.status !== "success") break;
  }
  return receipts;
}
