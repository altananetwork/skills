/**
 * Fork environment for skill certification trials.
 *
 * Spawns an anvil fork of BNB mainnet, creates a smart-account wallet
 * (EIP-7702 delegation to IthacaAccount) and authorizes a fresh session key on
 * it, mirroring what grantSession does in production. Patterns proven in
 * altana-sdk/tests/e2e fork suites and the agent-oneshot experiment.
 */

import {
  createTestClient,
  createWalletClient,
  createPublicClient,
  http,
  encodeAbiParameters,
  encodeFunctionData,
  keccak256,
  pad,
  toHex,
  concatHex,
  parseAbi,
  type Address,
  type Hex,
} from "viem";
import { bsc } from "viem/chains";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";

export const ITHACA_ACCOUNT_IMPL: Address =
  "0x4B5d20CD8a3927B500540d9BcCDDc27385c9fA79";
export const USDT: Address = "0x55d398326f99059fF775485246999027B3197955";
export const BSC_RPC =
  process.env.BSC_FORK_RPC_URL ?? "https://bsc-rpc.publicnode.com";
export const ANVIL_PORT = Number(process.env.ANVIL_PORT ?? 8560);

export const ERC20_ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address a) view returns (uint256)",
  "function decimals() view returns (uint8)",
]);

const ACCOUNT_ABI = parseAbi([
  "function authorize((uint40 expiry, uint8 keyType, bool isSuperAdmin, bytes publicKey) key) returns (bytes32)",
]);

export interface TrialEnv {
  proc: ReturnType<typeof Bun.spawn>;
  anvilUrl: string;
  wallet: Address;
  sessionPrivateKey: Hex;
  sessionAddress: Address;
  publicClient: ReturnType<typeof createPublicClient>;
  test: ReturnType<typeof createTestClient>;
  startUsdt: bigint;
}

async function waitForAnvil(url: string): Promise<void> {
  const probe = createPublicClient({ transport: http(url) });
  for (let i = 0; i < 60; i++) {
    try {
      await probe.getBlockNumber();
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error("anvil did not become ready");
}

/** Find the ERC20 balances mapping slot by probing, and set `holder`'s balance. */
export async function dealToken(
  test: ReturnType<typeof createTestClient>,
  publicClient: ReturnType<typeof createPublicClient>,
  token: Address,
  holder: Address,
  amount: bigint,
): Promise<number> {
  for (let slot = 0; slot < 60; slot++) {
    const key = keccak256(
      encodeAbiParameters(
        [{ type: "address" }, { type: "uint256" }],
        [holder, BigInt(slot)],
      ),
    );
    await test.setStorageAt({ address: token, index: key, value: pad(toHex(amount)) });
    const bal = await publicClient.readContract({
      address: token,
      abi: ERC20_ABI,
      functionName: "balanceOf",
      args: [holder],
    });
    if (bal === amount) return slot;
    await test.setStorageAt({ address: token, index: key, value: pad("0x0") });
  }
  throw new Error(`could not locate the balances slot for ${token}`);
}

export async function setupTrial(opts?: { dealUsdt?: bigint }): Promise<TrialEnv> {
  const anvilUrl = `http://127.0.0.1:${ANVIL_PORT}`;
  const startUsdt = opts?.dealUsdt ?? 100n * 10n ** 18n;
  console.log(`[fork] anvil forking BNB mainnet on ${anvilUrl} ...`);
  const proc = Bun.spawn(
    ["anvil", "--fork-url", BSC_RPC, "--port", String(ANVIL_PORT), "--silent"],
    { stdout: "ignore", stderr: "ignore" },
  );
  try {
    await waitForAnvil(anvilUrl);
    const test = createTestClient({ mode: "anvil", chain: bsc, transport: http(anvilUrl) });
    const publicClient = createPublicClient({ chain: bsc, transport: http(anvilUrl) });

    const walletKey = generatePrivateKey();
    const wallet = privateKeyToAccount(walletKey).address;
    // Anvil's upfront gas check assumes the 55M block gas limit at 1 gwei per
    // tx, so seed comfortably above that.
    await test.setBalance({ address: wallet, value: 10n ** 18n });
    await test.setCode({
      address: wallet,
      bytecode: concatHex(["0xef0100", ITHACA_ACCOUNT_IMPL]),
    });
    await dealToken(test, publicClient, USDT, wallet, startUsdt);

    const sessionPrivateKey = generatePrivateKey();
    const sessionAddress = privateKeyToAccount(sessionPrivateKey).address;
    const sessionPubKeyEncoded = encodeAbiParameters(
      [{ type: "address" }],
      [sessionAddress],
    );
    await test.impersonateAccount({ address: wallet });
    const asWallet = createWalletClient({ account: wallet, chain: bsc, transport: http(anvilUrl) });
    const authHash = await asWallet.sendTransaction({
      to: wallet,
      data: encodeFunctionData({
        abi: ACCOUNT_ABI,
        functionName: "authorize",
        args: [
          { expiry: 0, keyType: 2, isSuperAdmin: false, publicKey: sessionPubKeyEncoded },
        ],
      }),
    });
    await publicClient.waitForTransactionReceipt({ hash: authHash });
    await test.stopImpersonatingAccount({ address: wallet });

    console.log(`[fork] ready: wallet=${wallet} session=${sessionAddress}`);
    return { proc, anvilUrl, wallet, sessionPrivateKey, sessionAddress, publicClient, test, startUsdt };
  } catch (e) {
    proc.kill();
    throw e;
  }
}
