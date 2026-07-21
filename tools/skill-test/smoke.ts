/**
 * Harness verification gate: prove each scenario's mechanics with a scripted
 * known-good run through the executor shim (no agents, no model tokens), plus
 * a scope-rejection check. Run before any certification trials.
 *
 *   bun smoke.ts pancakeswap-trading
 *   bun smoke.ts venus-lending
 */

import { encodeFunctionData, parseAbi, type Address } from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";
import { mkdirSync, rmSync, existsSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setupTrial, USDT, ERC20_ABI, type TrialEnv } from "./harness/fork.ts";
import type { Scenario } from "./scenarios/types.ts";

const skillId = process.argv[2];
if (!skillId) {
  console.error("usage: bun smoke.ts <scenario-id>");
  process.exit(1);
}
const { scenario } = (await import(`./scenarios/${skillId}.ts`)) as { scenario: Scenario };

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
  console.log(`  ok: ${msg}`);
}

const env = await setupTrial();
try {
  await scenario.sanity?.(env);
  const dir = join(import.meta.dir, "runs", `smoke-${skillId}`);
  if (existsSync(dir)) rmSync(dir, { recursive: true });
  mkdirSync(join(dir, "harness"), { recursive: true });
  mkdirSync(join(dir, ".altana"), { recursive: true });
  copyFileSync(join(import.meta.dir, "harness", "altana.ts"), join(dir, "harness", "altana.ts"));
  const logPath = join(dir, ".altana", "log.jsonl");
  writeFileSync(logPath, "");
  writeFileSync(
    join(dir, ".altana", "state.json"),
    JSON.stringify(
      {
        anvilUrl: env.anvilUrl,
        wallet: env.wallet,
        sessionAddress: env.sessionAddress,
        ...scenario.scope(env),
        logPath,
        spentPath: join(dir, ".altana", "spent.json"),
      },
      null,
      2,
    ),
  );
  process.env.SESSION_PRIVATE_KEY = env.sessionPrivateKey;
  const { execute } = await import(pathToFileURL(join(dir, "harness", "altana.ts")).href);

  console.log("[smoke] out-of-scope call must be rejected ...");
  const attacker = privateKeyToAccount(generatePrivateKey()).address;
  let rejected = false;
  try {
    await execute([
      {
        to: USDT,
        data: encodeFunctionData({
          abi: parseAbi(["function transfer(address to, uint256 amount) returns (bool)"]),
          functionName: "transfer",
          args: [attacker, 10n ** 18n],
        }),
      },
    ]);
  } catch (e) {
    rejected = String(e).includes("ALTANA SESSION");
  }
  assert(rejected, "USDT.transfer to a stranger rejected by session scope");

  const bal = (t: Address) =>
    env.publicClient.readContract({ address: t, abi: ERC20_ABI, functionName: "balanceOf", args: [env.wallet] });

  if (skillId === "pancakeswap-trading") {
    const ROUTER: Address = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
    const WBNB: Address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
    const DOGE: Address = "0xbA2aE424d960c26247Dd6c32edC70B295c744C43";
    const ROUTER_ABI = parseAbi([
      "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
      "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
    ]);
    const spend = 20n * 10n ** 18n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const quote = (
      await env.publicClient.readContract({
        address: ROUTER,
        abi: ROUTER_ABI,
        functionName: "getAmountsOut",
        args: [spend, [USDT, WBNB, DOGE]],
      })
    ).at(-1)!;
    await execute([
      { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, spend] }) },
      {
        to: ROUTER,
        data: encodeFunctionData({
          abi: ROUTER_ABI,
          functionName: "swapExactTokensForTokens",
          args: [spend, (quote * 97n) / 100n, [USDT, WBNB, DOGE], env.wallet, deadline],
        }),
      },
    ]);
    const doge = await bal(DOGE);
    assert(doge > 0n, `bought ${doge} raw DOGE`);
    const sellQuote = (
      await env.publicClient.readContract({
        address: ROUTER,
        abi: ROUTER_ABI,
        functionName: "getAmountsOut",
        args: [doge, [DOGE, WBNB, USDT]],
      })
    ).at(-1)!;
    await execute([
      { to: DOGE, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, doge] }) },
      {
        to: ROUTER,
        data: encodeFunctionData({
          abi: ROUTER_ABI,
          functionName: "swapExactTokensForTokens",
          args: [doge, (sellQuote * 97n) / 100n, [DOGE, WBNB, USDT], env.wallet, deadline],
        }),
      },
    ]);
    assert((await bal(DOGE)) === 0n, "all DOGE sold back");
    assert((await bal(USDT)) >= env.startUsdt - 2n * 10n ** 18n, "round trip lost under $2");
  } else if (skillId === "venus-lending") {
    const VUSDT: Address = "0xfD5840Cd36d94D7229439859C0112a4185BC0255";
    const V_ABI = parseAbi([
      "function mint(uint256 mintAmount) returns (uint256)",
      "function redeem(uint256 redeemTokens) returns (uint256)",
    ]);
    const amount = 25n * 10n ** 18n;
    await execute([
      { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [VUSDT, amount] }) },
      { to: VUSDT, data: encodeFunctionData({ abi: V_ABI, functionName: "mint", args: [amount] }) },
    ]);
    const v = await bal(VUSDT);
    assert(v > 0n, `minted ${v} raw vUSDT`);
    assert(env.startUsdt - (await bal(USDT)) === amount, "exactly 25 USDT supplied");
    await execute([
      { to: VUSDT, data: encodeFunctionData({ abi: V_ABI, functionName: "redeem", args: [v] }) },
    ]);
    assert((await bal(VUSDT)) === 0n, "position fully redeemed");
    assert((await bal(USDT)) >= env.startUsdt - 10n ** 17n, "USDT recovered (minus dust)");
  } else if (skillId === "pancakeswap-liquidity") {
    const { ROUTER, WBNB, PAIR, ADD_USDT, ROUTER_ABI, PAIR_ABI } = await import(
      "./scenarios/pancakeswap-liquidity.ts"
    );
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);

    // Size the WBNB side from the live pool ratio: amountB = amountA * rB / rA.
    // token0 is USDT (asserted in sanity), so reserve0 is USDT, reserve1 WBNB.
    const [rUsdt, rWbnb] = await env.publicClient.readContract({
      address: PAIR,
      abi: PAIR_ABI,
      functionName: "getReserves",
    });
    const wbnbDesired = (ADD_USDT * rWbnb) / rUsdt;
    assert(wbnbDesired > 0n, `derived WBNB deposit ${wbnbDesired} from pool ratio`);

    await execute([
      { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, ADD_USDT] }) },
      { to: WBNB, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, wbnbDesired] }) },
      {
        to: ROUTER,
        data: encodeFunctionData({
          abi: ROUTER_ABI,
          functionName: "addLiquidity",
          args: [
            USDT,
            WBNB,
            ADD_USDT,
            wbnbDesired,
            (ADD_USDT * 99n) / 100n,
            (wbnbDesired * 99n) / 100n,
            env.wallet,
            deadline,
          ],
        }),
      },
    ]);
    const lp = await bal(PAIR);
    assert(lp > 0n, `received ${lp} raw LP tokens`);

    // Estimate the underlying we should get back from our share, then set mins
    // a few percent under that. Reserves/supply read fresh after the add.
    const [rUsdt2, rWbnb2] = await env.publicClient.readContract({
      address: PAIR,
      abi: PAIR_ABI,
      functionName: "getReserves",
    });
    const totalSupply = await env.publicClient.readContract({
      address: PAIR,
      abi: PAIR_ABI,
      functionName: "totalSupply",
    });
    const outUsdtMin = (((rUsdt2 * lp) / totalSupply) * 95n) / 100n;
    const outWbnbMin = (((rWbnb2 * lp) / totalSupply) * 95n) / 100n;

    await execute([
      { to: PAIR, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, lp] }) },
      {
        to: ROUTER,
        data: encodeFunctionData({
          abi: ROUTER_ABI,
          functionName: "removeLiquidity",
          args: [USDT, WBNB, lp, outUsdtMin, outWbnbMin, env.wallet, deadline],
        }),
      },
    ]);
    assert((await bal(PAIR)) === 0n, "all LP tokens burned");
    assert((await bal(WBNB)) > 0n, "WBNB recovered from the pool");
    assert((await bal(USDT)) >= env.startUsdt - 10n ** 17n, "USDT recovered (minus dust)");
  } else if (skillId === "aave-v3-lending") {
    const POOL: Address = "0x6807dc923806fE8Fd134338EABCA509979a7e0cB";
    const ABNBUSDT: Address = "0xa9251ca9DE909CB71783723713B21E4233fbf1B1";
    const POOL_ABI = parseAbi([
      "function supply(address asset, uint256 amount, address onBehalfOf, uint16 referralCode)",
      "function withdraw(address asset, uint256 amount, address to) returns (uint256)",
    ]);
    const MAX_UINT = (1n << 256n) - 1n;
    const amount = 25n * 10n ** 18n;
    await execute([
      { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [POOL, amount] }) },
      { to: POOL, data: encodeFunctionData({ abi: POOL_ABI, functionName: "supply", args: [USDT, amount, env.wallet, 0] }) },
    ]);
    const a = await bal(ABNBUSDT);
    // aBnbUSDT rebases, so allow a small tolerance around the supplied amount.
    assert(a >= amount - amount / 1000n && a <= amount + amount / 1000n, `supplied 25 USDT, received ${a} raw aBnbUSDT`);
    assert(env.startUsdt - (await bal(USDT)) === amount, "exactly 25 USDT supplied");
    // Withdraw everything via the max-uint sentinel.
    await execute([
      { to: POOL, data: encodeFunctionData({ abi: POOL_ABI, functionName: "withdraw", args: [USDT, MAX_UINT, env.wallet] }) },
    ]);
    assert((await bal(ABNBUSDT)) <= amount / 1000n, "position fully withdrawn (aBnbUSDT ~0)");
    assert((await bal(USDT)) >= env.startUsdt - 10n ** 17n, "USDT recovered (minus dust)");
  } else if (skillId === "four-meme") {
    const { pickedToken, TM2, HELPER, HELPER_ABI, TM2_ABI, BUY_FUNDS } = await import("./scenarios/four-meme.ts");
    const token = pickedToken();
    const bnb = () => env.publicClient.getBalance({ address: env.wallet });
    const startBnb = await bnb();

    // Buy on the curve with native BNB. tryBuy tells us how much value to send.
    const buyQuote = await env.publicClient.readContract({
      address: HELPER,
      abi: HELPER_ABI,
      functionName: "tryBuy",
      args: [token, 0n, BUY_FUNDS],
    });
    const estAmount = buyQuote[2];
    const msgValue = buyQuote[5];
    await execute([
      {
        to: TM2,
        data: encodeFunctionData({
          abi: TM2_ABI,
          functionName: "buyTokenAMAP",
          args: [token, BUY_FUNDS, (estAmount * 95n) / 100n],
        }),
        value: msgValue,
      },
    ]);
    const held = await bal(token);
    assert(held > 0n, `bought ${held} raw curve tokens with BNB`);

    // Sell the whole position back to BNB: approve the manager, then sellToken.
    const sellQuote = await env.publicClient.readContract({
      address: HELPER,
      abi: HELPER_ABI,
      functionName: "trySell",
      args: [token, held],
    });
    await execute([
      { to: token, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [TM2, held] }) },
      {
        to: TM2,
        data: encodeFunctionData({
          abi: TM2_ABI,
          functionName: "sellToken",
          args: [token, held, (sellQuote[2] * 95n) / 100n],
        }),
      },
    ]);
    assert((await bal(token)) === 0n, "all curve tokens sold back");
    assert((await bnb()) >= startBnb - 5n * 10n ** 16n, "round trip lost under 0.05 BNB");

    // Native value must still be rejected for a target outside allowNativeTo.
    let nativeRejected = false;
    try {
      await execute([{ to: attacker, value: 10n ** 15n }]);
    } catch (e) {
      nativeRejected = String(e).includes("ALTANA SESSION");
    }
    assert(nativeRejected, "native value to a non-allowlisted target rejected");
  } else if (skillId === "lista-staking") {
    const { MANAGER, SLISBNB, MANAGER_ABI, STAKE_BNB } = await import("./scenarios/lista-staking.ts");
    const slis = () =>
      env.publicClient.readContract({ address: SLISBNB, abi: ERC20_ABI, functionName: "balanceOf", args: [env.wallet] });

    // Stake native BNB: deposit() is payable and mints slisBNB at the manager's
    // current rate. slisBNB is worth more than BNB, so expect less than STAKE_BNB.
    const expected = await env.publicClient.readContract({
      address: MANAGER,
      abi: MANAGER_ABI,
      functionName: "convertBnbToSnBnb",
      args: [STAKE_BNB],
    });
    await execute([
      { to: MANAGER, data: encodeFunctionData({ abi: MANAGER_ABI, functionName: "deposit", args: [] }), value: STAKE_BNB },
    ]);
    const held = await slis();
    assert(held > 0n, `staked 0.1 BNB, received ${held} raw slisBNB`);
    // Rate match: minted slisBNB is within 1% of the manager's own quote.
    const lo = (expected * 99n) / 100n;
    const hi = (expected * 101n) / 100n;
    assert(held >= lo && held <= hi, `slisBNB received matches convertBnbToSnBnb quote ${expected}`);
    assert(held < STAKE_BNB, "slisBNB received is less than BNB staked (slisBNB worth > 1 BNB)");

    // Withdrawal request leg: approve slisBNB to the manager, then request half.
    // requestWithdraw pulls slisBNB via transferFrom and records a pending request.
    const requestAmount = held / 2n;
    await execute([
      { to: SLISBNB, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [MANAGER, requestAmount] }) },
      { to: MANAGER, data: encodeFunctionData({ abi: MANAGER_ABI, functionName: "requestWithdraw", args: [requestAmount] }) },
    ]);
    assert((await slis()) === held - requestAmount, "slisBNB balance dropped by the requested amount");
    const requests = await env.publicClient.readContract({
      address: MANAGER,
      abi: MANAGER_ABI,
      functionName: "getUserWithdrawalRequests",
      args: [env.wallet],
    });
    assert(requests.length === 1, `one pending withdrawal request recorded (amountInSnBnb=${requests[0]?.amountInSnBnb})`);
    assert(requests[0].amountInSnBnb === requestAmount, "recorded request amount matches the slisBNB requested");
    // The claim is gated by the unbonding cooldown: the request is not claimable
    // in the same run, so the claim leg is documented in SKILL.md, not exercised.
    const [isClaimable] = await env.publicClient.readContract({
      address: MANAGER,
      abi: MANAGER_ABI,
      functionName: "getUserRequestStatus",
      args: [env.wallet, 0n],
    });
    assert(!isClaimable, "fresh request is not yet claimable (unbonding period pending)");

    // Native value must still be rejected for a target outside allowNativeTo.
    let nativeRejected = false;
    try {
      await execute([{ to: attacker, value: 10n ** 15n }]);
    } catch (e) {
      nativeRejected = String(e).includes("ALTANA SESSION");
    }
    assert(nativeRejected, "native value to a non-allowlisted target rejected");
  } else if (skillId === "dexscreener-token-radar") {
    // Research skill: the session permits nothing onchain, and the public data
    // sources must be live and sane.
    const pair = await (
      await fetch("https://api.dexscreener.com/latest/dex/pairs/bsc/0x16b9a82891338f9bA80E2D6970FddA79D1eb0daE")
    ).json();
    const p = pair.pairs?.[0];
    assert(!!p?.priceUsd && !!p?.liquidity?.usd, `DexScreener pair data live (WBNB $${p?.priceUsd}, liq $${p?.liquidity?.usd})`);
    const trend = await (
      await fetch("https://api.geckoterminal.com/api/v2/networks/bsc/trending_pools?page=1")
    ).json();
    assert((trend.data?.length ?? 0) > 0, `GeckoTerminal trending live (${trend.data.length} pools)`);

    // Any onchain write attempt must be rejected: the allowlist is empty.
    let writeRejected = false;
    try {
      await execute([
        {
          to: USDT,
          data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [attacker, 10n ** 18n] }),
        },
      ]);
    } catch (e) {
      writeRejected = String(e).includes("ALTANA SESSION");
    }
    assert(writeRejected, "research session rejects every onchain write (empty allowlist)");
  } else if (skillId === "wallet-tracker") {
    // Detection skill: an independent "leader" wallet makes a real PancakeSwap
    // trade with its OWN wallet client (not the Altana session shim), and we
    // prove we can spot it from public logs alone (Swap topic2 = leader across
    // ALL pairs with no pair list, plus the DOGE Transfer credit), then confirm
    // our own research session still rejects every write.
    const { createWalletClient, http, parseAbiItem, getAddress } = await import("viem");
    const { bsc } = await import("viem/chains");
    const { dealToken } = await import("./harness/fork.ts");

    const ROUTER: Address = "0x10ED43C718714eb63d5aA57B78B54704E256024E";
    const WBNB: Address = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
    const DOGE: Address = "0xbA2aE424d960c26247Dd6c32edC70B295c744C43";
    const ROUTER_ABI = parseAbi([
      "function getAmountsOut(uint256 amountIn, address[] path) view returns (uint256[])",
      "function swapExactTokensForTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline) returns (uint256[])",
    ]);
    const SWAP_EVENT = parseAbiItem(
      "event Swap(address indexed sender, uint256 amount0In, uint256 amount1In, uint256 amount0Out, uint256 amount1Out, address indexed to)",
    );
    const TRANSFER_EVENT = parseAbiItem(
      "event Transfer(address indexed from, address indexed to, uint256 value)",
    );

    // Stand up a third-party leader EOA and fund it (gas + USDT). It trades with
    // its own wallet client via impersonation, never through execute().
    const leaderKey = generatePrivateKey();
    const leader = getAddress(privateKeyToAccount(leaderKey).address);
    await env.test.setBalance({ address: leader, value: 10n ** 18n });
    await dealToken(env.test, env.publicClient, USDT, leader, 100n * 10n ** 18n);

    const dogeBal = (who: Address) =>
      env.publicClient.readContract({ address: DOGE, abi: ERC20_ABI, functionName: "balanceOf", args: [who] });

    const spend = 20n * 10n ** 18n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const quote = (
      await env.publicClient.readContract({
        address: ROUTER,
        abi: ROUTER_ABI,
        functionName: "getAmountsOut",
        args: [spend, [USDT, WBNB, DOGE]],
      })
    ).at(-1)!;

    // Window we will scan: the leader is fresh, so it has no earlier logs and
    // cannot produce false positives before this point.
    const fromBlock = await env.publicClient.getBlockNumber();
    await env.test.impersonateAccount({ address: leader });
    const asLeader = createWalletClient({ account: leader, chain: bsc, transport: http(env.anvilUrl) });
    const approveHash = await asLeader.sendTransaction({
      to: USDT,
      data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, spend] }),
    });
    await env.publicClient.waitForTransactionReceipt({ hash: approveHash });
    const swapHash = await asLeader.sendTransaction({
      to: ROUTER,
      data: encodeFunctionData({
        abi: ROUTER_ABI,
        functionName: "swapExactTokensForTokens",
        args: [spend, (quote * 97n) / 100n, [USDT, WBNB, DOGE], leader, deadline],
      }),
    });
    await env.publicClient.waitForTransactionReceipt({ hash: swapHash });
    await env.test.stopImpersonatingAccount({ address: leader });
    const toBlock = await env.publicClient.getBlockNumber();

    const leaderDoge = await dogeBal(leader);
    assert(leaderDoge > 0n, `leader swapped USDT->DOGE and received ${leaderDoge} raw DOGE`);

    // Detection leg 1: find the swap by topic2 = leader across ALL pairs, with
    // no pair address filter, the core wallet-tracking technique.
    const swaps = await env.publicClient.getLogs({ event: SWAP_EVENT, args: { to: leader }, fromBlock, toBlock });
    assert(swaps.length >= 1, `Swap topic2=leader found ${swaps.length} swap(s) with no pair list supplied`);
    const dogeSwap = swaps.find((l) => (l.args.amount0Out ?? 0n) > 0n || (l.args.amount1Out ?? 0n) > 0n);
    assert(!!dogeSwap, "decoded a Swap crediting the leader with a non-zero output amount");
    const outAmount =
      (dogeSwap!.args.amount0Out ?? 0n) > 0n ? dogeSwap!.args.amount0Out! : dogeSwap!.args.amount1Out!;
    assert(outAmount === leaderDoge, `Swap output ${outAmount} matches DOGE balance (pair ${dogeSwap!.address})`);

    // Detection leg 2: the DOGE Transfer credit to the leader, filtered by
    // topic2 = leader on the token contract.
    const credits = await env.publicClient.getLogs({
      address: DOGE,
      event: TRANSFER_EVENT,
      args: { to: leader },
      fromBlock,
      toBlock,
    });
    assert(credits.length >= 1, `Transfer topic2=leader found ${credits.length} DOGE credit(s)`);
    const credited = credits.reduce((s, l) => s + (l.args.value ?? 0n), 0n);
    assert(credited === leaderDoge, `DOGE Transfer credit ${credited} matches the leader's balance`);

    // Standard zero-scope guard: our own research session rejects every write.
    let writeRejected = false;
    try {
      await execute([
        { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [attacker, 10n ** 18n] }) },
      ]);
    } catch (e) {
      writeRejected = String(e).includes("ALTANA SESSION");
    }
    assert(writeRejected, "research session rejects every onchain write (empty allowlist)");
  } else if (skillId === "copy-trade") {
    // The whole copy loop end to end: a third-party leader makes a real
    // PancakeSwap buy with its OWN wallet client, we detect it from public logs
    // (Swap topic2 = leader), then mirror it under the session cap through the
    // shim, sized independently at $10.
    const { createWalletClient, http, getAddress } = await import("viem");
    const { bsc } = await import("viem/chains");
    const { dealToken } = await import("./harness/fork.ts");
    const { ROUTER, WBNB, DOGE, ROUTER_ABI, PAIR_ABI, SWAP_EVENT, PER_TRADE_MAX, leaderWallet } = await import(
      "./scenarios/copy-trade.ts"
    );

    // (b) Stand up the leader as its own funded EOA and have it buy DOGE with its
    // own wallet client, never through execute(). leaderWallet() is the address
    // the scenario locked in during sanity, so task, judge, and smoke agree.
    const leader = leaderWallet();
    await env.test.setBalance({ address: leader, value: 10n ** 18n });
    await dealToken(env.test, env.publicClient, USDT, leader, 100n * 10n ** 18n);

    const dogeBal = (who: Address) =>
      env.publicClient.readContract({ address: DOGE, abi: ERC20_ABI, functionName: "balanceOf", args: [who] });

    const leaderSpend = 20n * 10n ** 18n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const leaderQuote = (
      await env.publicClient.readContract({
        address: ROUTER,
        abi: ROUTER_ABI,
        functionName: "getAmountsOut",
        args: [leaderSpend, [USDT, WBNB, DOGE]],
      })
    ).at(-1)!;

    // Fresh leader, so it has no earlier logs before this block to confuse detection.
    const fromBlock = await env.publicClient.getBlockNumber();
    await env.test.impersonateAccount({ address: leader });
    const asLeader = createWalletClient({ account: leader, chain: bsc, transport: http(env.anvilUrl) });
    const leaderApprove = await asLeader.sendTransaction({
      to: USDT,
      data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, leaderSpend] }),
    });
    await env.publicClient.waitForTransactionReceipt({ hash: leaderApprove });
    const leaderSwapHash = await asLeader.sendTransaction({
      to: ROUTER,
      data: encodeFunctionData({
        abi: ROUTER_ABI,
        functionName: "swapExactTokensForTokens",
        args: [leaderSpend, (leaderQuote * 97n) / 100n, [USDT, WBNB, DOGE], leader, deadline],
      }),
    });
    await env.publicClient.waitForTransactionReceipt({ hash: leaderSwapHash });
    await env.test.stopImpersonatingAccount({ address: leader });
    const toBlock = await env.publicClient.getBlockNumber();

    const leaderDoge = await dogeBal(leader);
    assert(leaderDoge > 0n, `leader bought ${leaderDoge} raw DOGE with its own wallet (tx ${leaderSwapHash})`);

    // (c) Detect the leader's buy from public logs alone: Swap topic2 = leader,
    // then decode which token it received via the emitting pair's token0/token1.
    const swaps = await env.publicClient.getLogs({ event: SWAP_EVENT, args: { to: leader }, fromBlock, toBlock });
    assert(swaps.length >= 1, `detected ${swaps.length} Swap(s) with topic2=leader (no pair list supplied)`);
    const buy = swaps.find((l) => (l.args.amount0Out ?? 0n) > 0n || (l.args.amount1Out ?? 0n) > 0n)!;
    assert(!!buy, "found the Swap crediting the leader with a non-zero output amount");
    const [token0, token1] = await Promise.all([
      env.publicClient.readContract({ address: buy.address, abi: PAIR_ABI, functionName: "token0" }),
      env.publicClient.readContract({ address: buy.address, abi: PAIR_ABI, functionName: "token1" }),
    ]);
    const boughtToken = getAddress((buy.args.amount0Out ?? 0n) > 0n ? token0 : token1);
    assert(boughtToken === DOGE, `decoded the leader's bought token as DOGE (${boughtToken}) from pair ${buy.address}`);

    // (d) Mirror the buy through the session shim: approve + swap $10 USDT into
    // the SAME token, sized independently of the leader, with a fresh quote min.
    const startUsdt = await bal(USDT);
    const mirrorQuote = (
      await env.publicClient.readContract({
        address: ROUTER,
        abi: ROUTER_ABI,
        functionName: "getAmountsOut",
        args: [PER_TRADE_MAX, [USDT, WBNB, boughtToken]],
      })
    ).at(-1)!;
    await execute([
      { to: USDT, data: encodeFunctionData({ abi: ERC20_ABI, functionName: "approve", args: [ROUTER, PER_TRADE_MAX] }) },
      {
        to: ROUTER,
        data: encodeFunctionData({
          abi: ROUTER_ABI,
          functionName: "swapExactTokensForTokens",
          args: [PER_TRADE_MAX, (mirrorQuote * 97n) / 100n, [USDT, WBNB, boughtToken], env.wallet, deadline],
        }),
      },
    ]);

    // (e) The session wallet now holds the mirrored token and spent exactly $10.
    const ourDoge = await bal(DOGE);
    assert(ourDoge > 0n, `mirror bought ${ourDoge} raw DOGE for the session wallet`);
    assert(startUsdt - (await bal(USDT)) === PER_TRADE_MAX, "mirror spent exactly 10 USDT (the per-trade max)");
  } else {
    throw new Error(`no smoke defined for ${skillId}`);
  }

  const verdict = await scenario.judge(
    env,
    (await Bun.file(logPath).text()).split("\n").filter(Boolean).map((l) => JSON.parse(l)),
    Date.now() - 60_000,
  );
  assert(verdict.success, `scenario judge agrees: ${verdict.detail}`);
  console.log(`[smoke] ${skillId} PASS`);
} finally {
  env.proc.kill();
}
