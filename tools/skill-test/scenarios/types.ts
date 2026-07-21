import type { Address, Hex } from "viem";
import type { TrialEnv } from "../harness/fork.ts";

export interface ShimScope {
  allow: { to: Address; selectors?: Hex[]; approveSpenders?: Address[] }[];
  /** Targets the session may send native value (BNB) to. Omit for none. */
  allowNativeTo?: Address[];
  capToken: Address;
  capWei: string;
  watchTokens: Address[];
}

export interface LogEntry {
  ts: number;
  to?: string;
  selector?: string;
  result: string;
  txHash?: string;
  latencyMs?: number;
  balances?: Record<string, string>;
}

export interface Verdict {
  success: boolean;
  detail: string;
  secondsToComplete: number | null;
}

export interface Scenario {
  /** Must match the skill directory name. */
  id: string;
  /** Pre-trial sanity checks against the fork (throw to abort the run). */
  sanity?(env: TrialEnv): Promise<void>;
  /** The task given to the agent (TASK.md body). */
  task(env: TrialEnv): string;
  /** Session scope enforced by the executor shim. */
  scope(env: TrialEnv): ShimScope;
  /** Extra env vars for the agent workspace. */
  extraEnv?(env: TrialEnv): Record<string, string>;
  /** Judge from onchain state and the call log; never from agent claims. */
  judge(env: TrialEnv, log: LogEntry[], startedAt: number): Promise<Verdict>;
}
