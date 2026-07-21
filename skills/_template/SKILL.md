---
name: your-skill-id
description: One sentence saying what the skill does for the user, starting with a verb. Mention the protocol and the chain.
---

# Your Skill Name

One short paragraph: what this skill lets an agent do, and the one rule of the house:
onchain writes go only through the Altana session executor; reads can go directly
against the RPC. If the skill is research only, say the session permits no onchain
calls at all.

## Reference

Facts an agent needs to act correctly. Keep it tight; the agent already knows DeFi
generally. Cover only what is protocol specific.

### Addresses (chain name)

| Contract | Address |
|---|---|
| Main contract the plays call | `0xChecksummedAddress` |
| Token or helper it needs | `0xChecksummedAddress` |

Every address checksummed (run `cast to-check-sum-address`). Only list contracts the
plays actually touch; the session scope is derived from this table.

### Quirks that cause mistakes

- The three to six protocol facts that break naive integrations: decimals surprises,
  approve-before-call patterns, functions that return error codes instead of
  reverting, timing windows, fee-on-transfer behavior. One line each.

### Functions (if the protocol is unusual)

Signatures for the calls the plays make, only when the agent is unlikely to know them.

## Playbook

One `### Play:` per common action. Two to five plays. Each play: parameters, a
Typical time line, and numbered steps an agent can execute in one script.

### Play: action-name

What it does in one line. Parameters: the two or three things the user chooses.

**Typical time:** ~15s

1. The read that sizes or quotes the action.
2. The `execute([...])` calls, in order.
3. The onchain verification before reporting success.

## Guards (do not remove)

- The safety decisions pinned in place: minimum output floors, balance verification
  after every state change, retry limits, stop conditions.
- Always verify outcomes from chain state, never from transaction success alone.
- What the agent must do when something fails: stop and report, never improvise
  outside the session scope.
