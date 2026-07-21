import { useEffect, useState } from "react";
import { CopyButton } from "../components/CopyButton";
import { fetchSkillMd, REPO_URL } from "../lib/registry";

const SELF_TEST_CMD = "bun run skill-test --skill ../../skills/<your-skill-id> --trials 3";

const AGENT_PROMPT = `Read the Altana skill template at ${REPO_URL}/blob/main/skills/_template/SKILL.md and the example at ${REPO_URL}/blob/main/skills/pancakeswap-trading/SKILL.md. Write a SKILL.md for <protocol> following the template exactly: one capability, checksummed addresses in a table, plays with parameters and Typical time lines, and explicit guards. Then write the test scenario described in tools/skill-test/scenarios and self-test with the harness.`;

const REVIEWER_CHECKS = [
  "One capability per skill, described in plain language",
  "Guards present in every play",
  "A test scenario included",
  "Addresses checksummed",
  "Plain language throughout, no jargon",
];

export function Submit() {
  const [template, setTemplate] = useState<string | null>(null);
  const [templateMissing, setTemplateMissing] = useState(false);

  useEffect(() => {
    fetchSkillMd("_template").then((md) => {
      if (md) setTemplate(md);
      else setTemplateMissing(true);
    });
  }, []);

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>Submit a skill</h1>
          <p className="intro">
            Package your protocol's know-how in one file. Self-test it with the harness, open a pull
            request, and once it passes on a fork of BNB mainnet it goes live for every agent.
          </p>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="band-inner">
            <div>
              <h2>Three steps to live</h2>
              <p>
                Write the file, prove it works on a private copy of the chain, and open a pull
                request. We review, test, and list it.
              </p>
            </div>
            <div className="band-steps">
              <div className="step">
                <span className="n">1</span>
                <b>Write it</b>
                <span>One SKILL.md with your protocol's know-how and plays</span>
              </div>
              <div className="step">
                <span className="n">2</span>
                <b>Self-test it</b>
                <span>Run the harness so real agents exercise it on a fork</span>
              </div>
              <div className="step">
                <span className="n">3</span>
                <b>Open a PR</b>
                <span>We review, fork-test, and list it with its results</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="shelf">
        <div className="wrap submit-blocks">
          <div className="sub-section">
            <div className="section-t">Start from the template</div>
            <p className="sub-lead">
              Every skill is one SKILL.md. Copy this template and fill in your protocol's addresses,
              quirks, and plays.
            </p>
            <div className="code-card" style={{ marginTop: 16 }}>
              <CopyButton text={template || ""} label="Copy" />
              <span className="body">
                {template ??
                  (templateMissing
                    ? "Template is loading from the repository. If it does not appear, find it at skills/_template/SKILL.md in the repo."
                    : "Loading template…")}
              </span>
            </div>
          </div>

          <div className="sub-section">
            <div className="section-t">Self-test it</div>
            <p className="sub-lead">
              Run the harness from tools/skill-test. It spins up real agents against a fork of BNB
              mainnet and reports whether your plays hold.
            </p>
            <div className="code-card" style={{ marginTop: 16 }}>
              <CopyButton text={SELF_TEST_CMD} label="Copy" />
              <span className="body">{SELF_TEST_CMD}</span>
            </div>
          </div>

          <div className="sub-section">
            <div className="section-t">What reviewers check</div>
            <ul className="check-list">
              {REVIEWER_CHECKS.map((c) => (
                <li key={c}>
                  <span className="ok"></span> {c}
                </li>
              ))}
            </ul>
          </div>

          <div className="sub-section">
            <div className="section-t">Ask your agent to write it</div>
            <p className="sub-lead">
              Paste this into your coding agent. It reads the template and example, writes your
              SKILL.md, and self-tests it with the harness.
            </p>
            <div className="code-card" style={{ marginTop: 16 }}>
              <CopyButton text={AGENT_PROMPT} label="Copy" />
              <span className="body">{AGENT_PROMPT}</span>
            </div>
          </div>

          <div className="sub-section pr-cta">
            <a className="btn btn-ghost" href={`${REPO_URL}/compare`} target="_blank" rel="noreferrer">
              Open a pull request →
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
