# PancakeSwap Prediction V2: session-enforcement research

**Question:** Can an Altana session (a smart account with scoped onchain permissions) bet on
PancakeSwap Prediction V2, the 5-minute BNB/USD bull and bear market? **Answer: no.** Every
state-changing entry point (`betBull`, `betBear`, `claim`) carries a `notContract` guard that
rejects any caller with code. An Altana wallet is an EIP-7702 smart account and always has code,
so bets and claims placed through a session revert onchain with `Contract not allowed`. This is a
property of the contract, not of the session scope, and it cannot be worked around from the skill
or the shim. Recommendation: **defer**. Details and the fork proof below.

## What PancakeSwap Prediction V2 is

`PancakePredictionV2` (verified on BscScan, Solidity 0.8.4) runs back-to-back 5-minute rounds on
the BNB/USD price fed by a Chainlink oracle. Each round takes bull and bear bets paid in native
BNB, locks at a start price, closes at an end price, and pays winners the pool minus a treasury fee.

| Item | Value |
|---|---|
| PancakePredictionV2 | `0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA` |
| Chainlink BNB/USD oracle | `0x0567F2323251f0Aab15c8dFb1967E4e8A7D42aeE` |
| Operator (round keeper) | `0xF5B4C4E9e8fB4b0cc961197b6C512C66dCf55E01` |

Live mainnet parameters at the forked block: `minBetAmount` 0.001 BNB, `treasuryFee` 300 (3%),
`intervalSeconds` 300, `bufferSeconds` 30, not paused, about 1645 BNB held.

Entry points: `betBull(uint256 epoch) payable`, `betBear(uint256 epoch) payable`,
`claim(uint256[] epochs)`. Views: `currentEpoch()`, `rounds(epoch)`, `ledger(epoch, user)`,
`claimable(epoch, user)`, `minBetAmount()`, `paused()`.

## The blocker: the notContract modifier

`betBull`, `betBear`, and `claim` are all declared with the `notContract` modifier. Its two checks:

- `require(_isContract(msg.sender) == false, "Contract not allowed")`, where `_isContract` returns
  `extcodesize(msg.sender) > 0`.
- `require(msg.sender == tx.origin, "Proxy contract not allowed")`.

This is a deliberate anti-automation, anti-contract design. The market is meant to be played only
by plain externally owned accounts.

An Altana wallet is an EIP-7702 smart account. Its code is the 23-byte delegation designator
`0xef0100 || implementation`, so `extcodesize` is 23, not 0. A session runs its calls as that
account, so `msg.sender` is the smart account. Both facts mean `notContract` reverts before the
function body ever runs. No scope setting, native-value allowance, or signer trick changes this;
the contract rejects the sender itself. Reads are unaffected.

## Fork proof

Forked BNB mainnet with anvil and exercised both sender types against the live contract.

**Sender check (the blocker, both ways):**

- A freshly funded plain EOA (`extcodesize` 0) calling `betBull(currentEpoch)` with 0.02 BNB:
  transaction status `1` (success); its `ledger` entry recorded.
- An account given the EIP-7702 delegation designator as code (`extcodesize` 23), same call:
  transaction status `0` (failed), revert data decoded to the string `Contract not allowed`.

**Full lifecycle via a plain EOA** (to confirm the contract semantics we would have relied on):

1. `betBull(currentEpoch)` with 0.02 BNB succeeds; `ledger` records position Bull, amount
   0.02 BNB; the contract's BNB balance rises by exactly the bet; `claimable` is false while the
   round is open.
2. Settlement forced through storage (see caveat): the round is marked `oracleCalled` with
   `closePrice > lockPrice` so the bull side wins, and the reward fields are set the way
   `_calculateRewards` would compute them. `claimable` then returns true.
3. `claim([epoch])` succeeds; `ledger.claimed` becomes true; the EOA is paid 0.0388 BNB, which is
   `amount * rewardAmount / rewardBaseCalAmount` to the wei (1.94x the stake in the simulated pool).

Settlement caveat: on a static fork the operator keeper does not run and the Chainlink oracle's
`roundId` cannot be advanced, so `executeRound()` reverts (`roundId must be larger than
oracleLatestRoundId`). Settlement in step 2 is therefore forced by writing the round's storage
(the `rounds` mapping lives at storage slot 14; field offsets follow the struct order). Every other
step is a real onchain transaction. This proves our reading of the bet, settle, and claim mechanics
is correct; it does not change the sender blocker, which stands independently.

## Why this fails the session bar

An Altana session's value is that the onchain scope bounds what the agent can do. Here there is
nothing to scope usefully: the session can be scoped to call the Prediction contract and to send
native value, and it still cannot bet, because the contract refuses smart-account callers. Shipping
a betting skill would imply a capability that does not exist. A read-only monitor variant was
considered and rejected as thin value that would only confuse the catalog.

## Recommendation: defer

Do not ship a `pcs-prediction` skill. Blocker: `notContract` rejects the smart-account session, so
bets and claims revert onchain. Fork-proven both ways.

Reconsider if any of these change:

1. **A PancakeSwap Prediction version or fork without `notContract`.** PancakeSwap has run several
   Prediction deployments (BNB, CAKE, and other price pairs); if any current or future one drops the
   contract-caller guard, re-run the sender check against it and the skill becomes viable as written.
   Our parked SKILL.md and scenario already encode the full bet, claim, and auto-round mechanics, so
   revival is mostly re-pointing the address and re-verifying the guard.
2. **A contract-friendly onchain prediction market on BNB Chain.** The requirement is an onchain
   market whose bet and claim entry points do not gate on `extcodesize`/`tx.origin`, so a smart
   account can call them directly. I do not have one verified live on BNB Chain to name today; this
   is an open question worth a dedicated scan. Design references that are contract-friendly by
   construction (Azuro, Thales/Overtime, Polymarket-style CTF markets) live mainly on other chains
   and must be checked for BNB availability and for a direct third-party onchain bet call before any
   of them counts as a candidate. Evaluation criteria for a candidate: bet and claim are onchain
   calls; no `notContract`/`tx.origin` guard; positions and payouts are keyed to `msg.sender`; and
   liquidity is real on BNB Chain.

## Sources

- PancakePredictionV2 verified source on BscScan (contract name `PancakePredictionV2`, Solidity
  0.8.4): <https://bscscan.com/address/0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA#code>.
- Fork proof: anvil fork of BNB mainnet; sender check and full bet/settle/claim lifecycle scripted
  through the skill-test harness. The scripted lifecycle is parked at
  `.parked/pcs-prediction/` as evidence.
