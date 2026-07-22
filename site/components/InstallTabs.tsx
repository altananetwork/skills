"use client";

import { useState } from "react";
import { CopyButton } from "./CopyButton";
import { ClaudeIcon, CursorIcon, GeminiIcon, OpenAIIcon } from "./AgentIcons";

const TABS = [
  {
    key: "claude",
    label: "Claude Code",
    icon: () => <ClaudeIcon />,
    cmd: "claude mcp add altana -- bunx @altananetwork/mcp",
  },
  {
    key: "cursor",
    label: "Cursor",
    icon: () => <CursorIcon />,
    cmd: "cursor: add MCP server @altananetwork/mcp (Settings, MCP)",
  },
  {
    key: "codex",
    label: "Codex",
    icon: () => <OpenAIIcon />,
    cmd: "codex mcp add altana -- bunx @altananetwork/mcp",
  },
  {
    key: "gemini",
    label: "Gemini CLI",
    icon: () => <GeminiIcon />,
    cmd: "gemini mcp add altana -- bunx @altananetwork/mcp",
  },
];

export function InstallTabs({ exampleAsk }: { exampleAsk: string }) {
  const [tab, setTab] = useState(0);
  return (
    <div className="use-block" id="use">
      <div className="use-title">Use this skill</div>

      <div className="use-step-label">Step 1. Add Altana to your agent</div>
      <div className="tabs">
        {TABS.map((t, i) => (
          <button
            key={t.key}
            type="button"
            className={i === tab ? "tab on" : "tab"}
            onClick={() => setTab(i)}
            title={t.label}
            aria-label={t.label}
          >
            {t.icon()}
          </button>
        ))}
      </div>
      <div className="cmd">
        <span className="cmd-text">{TABS[tab].cmd}</span>
        <CopyButton text={TABS[tab].cmd} />
      </div>

      <div className="use-step-label">Step 2. Then just ask</div>
      <div className="cmd">
        <span className="cmd-text">{exampleAsk}</span>
        <CopyButton text={exampleAsk} />
      </div>

      <div className="use-note">
        Your agent finds and verifies this skill by itself. Nothing to download.
      </div>
    </div>
  );
}
