# Launch shelf decision (July 21, 2026)

Selection rule: cover the complete meme-trader toolkit on BNB Chain with the dominant
protocol for each job, evidence-based (DeFiLlama TVL July 21; volume and usage data from
public reporting). All launch skills are authored, published, and fork-tested by Altana.
Certification by agent trials is reserved for community submissions in a later phase.

## Launch tier

| Skill | Trader job | Protocol evidence |
|---|---|---|
| pancakeswap-trading | Swap in and out of positions fast | Over 70% of BNB DEX volume; top BNB DEX by TVL ($1.9B AMM+V3) |
| four-meme | Snipe and trade launchpad curves | Dominant BNB memecoin launchpad (~812k daily users); curves graduate to PancakeSwap |
| venus-lending | Park profits for yield | Top BNB lending market ($1.05B TVL) |
| x402-payments | Agent pays for APIs and services | Altana's own payments rail (x402/B402 compatible) |

## Fast follow

| Skill | Trader job | Blocker or reason deferred |
|---|---|---|
| aveai-token-radar | Token research and safety checks | Ave.ai API key required (business@ave.ai); skill authored, parked unlisted |
| pcs-prediction | Bet bull or bear on 5 minute rounds | **Deferred: Prediction V2 rejects smart accounts.** Its betBull/betBear/claim carry a notContract modifier (caller must have no code and equal tx.origin); Altana wallets are smart accounts, so session bets revert. Fork-proven both ways. See docs/pcs-prediction-research.md |
| aster-perps | Leverage | **Deferred: not session-scopable today.** Aster trading is off-chain, authenticated by a raw EOA or HMAC key outside any session boundary; no ERC-1271, no onchain order path. Listing it would break the safety promise. See docs/aster-research.md for the full analysis and re-evaluation triggers |
| lista-staking | BNB liquid staking yield | Next by TVL ($1.4B family); not a core meme-trader job |

Non-candidates from the TVL top ranks: CEX, RWA, and bridge entries (no permissionless
agent action to support).
