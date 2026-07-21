# Aster (perps DEX) — session-enforcement research

**Question:** Can an Altana session (a smart account with scoped onchain permissions plus an
ERC-1271-capable signer) trade perps on Aster today, with the session scope actually enforcing
the trading? **Answer: no.** Perp trading on Aster is entirely off-chain and is authenticated by
a bare EOA key (or an HMAC secret), not by anything an onchain session can scope or an ERC-1271
signer can satisfy. Recommendation: **defer**. Details and the blocker below.

## What Aster is

Aster (aster.exchange, docs at docs.asterdex.com; token ASTER `0x000ae314e2a2172A039b26378814C252734f556A`
on BNB Chain) is a multi-chain perpetuals DEX formed from the merger of Astherus and APX Finance.
It runs on BNB Chain, Ethereum, Arbitrum, Solana, and others. It has two trade surfaces:

- **Aster Pro** — an orderbook exchange with a full REST/WebSocket API (Binance-style), matched
  by an off-chain engine.
- **Aster Simple / Shield Mode ("1001x")** — a one-click perps UX backed by the onchain ALP
  liquidity pool (the pool is the counterparty, APX-V2 style).

Both surfaces settle against balances held inside Aster after a deposit. Neither exposes a
third-party onchain "open a position" call.

## How a third party trades perps today

Order placement is **off-chain REST/WebSocket**, not onchain contract calls. Base URL
`https://fapi.asterdex.com`, WebSocket `wss://fstream.asterdex.com`. You place an order with
`POST /fapi/v1/order` (v1) or the v3 equivalent. Orders are matched by Aster's engine; the docs
describe orders as "encrypted before they reach the chain, decrypted only at execution" (ZK
encrypted orders), i.e. off-chain matching with later onchain settlement that the trader does not
call directly.

The only thing a wallet does onchain is **deposit** and **withdraw**. Everything else — opening,
closing, stop-loss, take-profit, position and balance reads — is an API call.

### Authentication (this is the blocker)

Aster has two auth models, neither of which an Altana session can enforce:

- **v1 (HMAC).** Classic API key + secret. `X-MBX-APIKEY` header, HMAC-SHA256 over the query
  string. A shared secret, no wallet involved at all.
- **v3 (EIP-712).** Web3-flavored, but still an EOA key. Each request carries `user` (the main
  account wallet), `signer` (an "API wallet"), a microsecond `nonce`, and an EIP-712 `signature`.
  The signature is produced by **signing with the API wallet's private key via ECDSA** (eth_account /
  `privateKeyToAccount`). The EIP-712 domain is `name: "AsterSignTransaction"`, `version: "1"`,
  `chainId: 1666`, `verifyingContract: 0x0000...0000`. Per Aster's own docs, **`chainId 1666` is an
  off-chain signing identifier, not a real chain**, and `verifyingContract` is the zero address —
  so this signature is never verified onchain. Aster's server verifies it by `ecrecover` to the
  registered `signer` EOA address.

Because verification is `ecrecover` to an EOA, **ERC-1271 is not supported anywhere in the auth
path.** A smart-contract wallet cannot produce a signature that `ecrecover`s to itself, and Aster's
server never does an onchain `isValidSignature` call. The "API wallet" is a plain EOA whose private
key the agent must hold in an env var (`ASTER_DEPOSIT_PRIVATE_KEY` in Aster's own reference scripts,
signer key for v3). This key, once created, can trade and move the account's balance without any
onchain transaction and therefore without any session check.

Sources for the above are Aster's own published integration kit (`github.com/asterdex/aster-skills-hub`),
which is 100% the off-chain REST/WS API with EOA/HMAC signing — there is no onchain trading skill in it.

## The only onchain surface: the deposit bridge

Deposits are a real onchain call and would be session-scopable, but they are only the funding leg,
not trading:

| Contract | Chain | Address |
|---|---|---|
| Aster Deposit Bridge | BNB Chain | `0x128463A60784c4D3f46c23Af3f65Ed859Ba87974` |
| Aster Deposit Bridge | Ethereum | `0x604DD02d620633Ae427888d41bfd15e38483736E` |
| Aster Deposit Bridge | Arbitrum | `0x9E36CB86a159d479cEd94Fa05036f235Ac40E1d5` |

ERC-20 deposit flow (from Aster's `deposit.mjs`): `approve(bridge, amount)` on the token, then
`deposit(token, amount, broker)` on the bridge (`broker` defaults to `1`). Native deposit:
`depositNative(broker)` with `value`. Funds are credited to the depositing address's Aster account.

So a session could scope "transfer USDT into the Aster bridge" cleanly. It cannot scope what
happens next, which is the entire point of a trading skill.

## Why this fails the session-enforcement bar

An Altana session's value is that the scope, enforced onchain by the smart account, bounds what the
agent can do. On Aster:

- **Trading is off-chain.** No `execute(calls)` / `session_execute` path exists for opening or
  closing a position. There is nothing onchain for the session to authorize or restrict.
- **The trading credential is an unscoped EOA key** (v3 signer or v1 secret). Whoever holds it can
  place any order and, depending on the API wallet's permissions, request withdrawals — all outside
  the session boundary. The session scope enforces nothing here.
- **ERC-1271 buys us nothing** because Aster never verifies signatures onchain; the ERC-1271
  capability of the Altana signer is simply not in the code path.

This is exactly the "API-key based with no wallet-session enforcement" case the task flags as a
do-not-ship. Writing an `open-position` / `close-position` skill would imply a session-scoped
guarantee that does not exist; the honest description would be "hand a bare private key to the
agent," which is not what an Altana skill should encode.

## Recommendation: defer

Do **not** ship an `aster-perps` skill now. Blocker: perp trading is off-chain and gated by an
unscoped EOA/HMAC credential, so an Altana session cannot enforce it and ERC-1271 is unused. The
only session-scopable action is depositing to the bridge, which is not trading.

Reconsider if any of these change:

1. **Aster adds ERC-1271 / smart-account auth** to the v3 signer flow (server-side
   `isValidSignature` against the `user` account), so an Altana signer could authenticate API
   requests directly. That would still be off-chain trading, but the credential would at least be
   the session signer rather than a loose EOA — worth re-evaluating the enforcement story then.
2. **Aster exposes a public onchain perp router** (a GMX/APX-V2-style `PositionRouter` with
   `createIncreasePosition` / `createDecreasePosition` against the ALP pool) that a third-party
   wallet calls directly. That would be genuinely session-scopable and is the version worth
   building. Today no such third-party interface is documented or published.
3. If the near-term goal is only **funding an Aster account from a session** (not trading), a
   narrow `aster-deposit` skill scoped to `approve` + `deposit(token, amount, broker)` on the
   bridge above is feasible and honest — but it is a funding skill, not a perps trading skill, and
   should be named and scoped as such.

## Sources

- Aster docs: <https://docs.asterdex.com/> (What is Aster, Perpetuals, Shield Mode, smart-contracts,
  deposit/withdrawal guide, Pro API docs).
- Aster official integration kit: <https://github.com/asterdex/aster-skills-hub> (v1 HMAC and v3
  EIP-712 auth skills, `aster-deposit-fund` scripts — `deposit.mjs`, `common.mjs`).
- Aster smart contracts page: deposit bridge addresses per chain.
- Background: 21shares "The perpetual DEX wars" and Gate/Bybit APX-Finance explainers (Simple mode
  is ALP-pool-backed, APX-V2 lineage).
