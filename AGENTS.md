# Agent instructions

## Linear sync: team visibility (mandatory)

The co-founder tracks all work in Linear. Every agent working here,
including subagents and any spawned projects, follows these rules:

1. **Every approved plan goes to Linear.** Immediately after a plan is
   approved in plan mode, draft a Linear sync proposal: an issue title, a
   2-3 sentence summary, and one sub-issue per high-level step of the plan.
2. **User approval first.** Show the draft to the user and create it in
   Linear only after they approve it. Never create or edit Linear issues
   silently.
3. **Structure.** One plan = one Linear issue; each high-level step = one
   sub-issue. We are on Linear's free plan, so keep it lean: max ~6
   sub-issues per issue, no micro-tasks, no granular technical breakdowns.
4. **Closing steps.** Where applicable, every issue ends with these
   sub-issues: `Testing`, `Staging`, then `Production (Vercel)` for deployed
   apps/services or `Publish SDK (npm)` for SDK releases.
5. **Status discipline.** Set the issue to In Progress when work starts.
   Mark a sub-issue Done only when that step is actually tested and
   verified, never before. Mark the parent issue Done only when everything
   is complete, including staging/production/publish. Before ending a
   session in which work finished, make sure Linear matches reality.
6. **Writing style.** Readable by a non-technical person: what we are
   building, why, and its current state. Technical terms are fine (SDK,
   staging, npm); no code, no file paths, no low-level implementation
   detail.
7. **Subagents.** Any agent you spawn inherits these rules; the parent
   session stays responsible for the Linear updates.
8. **Where.** Use the Linear MCP tools. The target team is named in the
   ecosystem root file `Altana-Ecosystem-Mainnet/CLAUDE.md`. If Linear MCP
   is not connected, tell the user; never silently skip the sync.
