import { useEffect, useState } from "react";
import { CopyButton } from "../components/CopyButton";
import { fetchSkillMd, REPO_URL } from "../lib/registry";

const SELF_TEST_CMD = "bun run skill-test --skill ../../skills/<your-skill-id> --trials 3";

const AGENT_PROMPT = `Read the Altana skill template at ${REPO_URL}/blob/main/skills/_template/SKILL.md and the example at ${REPO_URL}/blob/main/skills/pancakeswap-trading/SKILL.md. Write a SKILL.md for <protocol> following the template exactly: one capability, checksummed addresses in a table, plays with parameters and Typical time lines, and explicit guards. Then write the test scenario described in tools/skill-test/scenarios and self-test with the harness.`;

export function Submit() {
  const [template, setTemplate] = useState<string | null>(null);

  useEffect(() => {
    fetchSkillMd("_template").then((md) => setTemplate(md || null));
  }, []);

  return (
    <>
      <section className="hero">
        <div className="wrap">
          <h1>
            Put your protocol
            <br />
            in every agent
          </h1>
          <p className="intro">
            A skill is one markdown file that teaches AI agents how to use your protocol, always
            inside the limits their owner sets. Submit one, and every agent connected to Altana can
            find it and act on it. The whole process is a pull request.
          </p>
        </div>
      </section>

      <section className="shelf">
        <div className="wrap submit-blocks">
          <div className="sub-section" style={{ marginTop: 0 }}>
            <div className="section-t">Step 1. Get the file written</div>
            <p className="sub-lead">Two ways to produce the same thing: one SKILL.md.</p>
            <div className="paths">
              <div className="path reco">
                <h3>
                  Let your agent write it
                  <span className="path-tag">Fastest</span>
                </h3>
                <p>
                  Paste this into Claude, Cursor, or any coding agent, with your protocol's name
                  filled in. It reads our template and a finished example, writes the skill, and
                  tests it.
                </p>
                <div className="code-card">
                  <CopyButton text={AGENT_PROMPT} label="Copy" />
                  <span className="body">{AGENT_PROMPT}</span>
                </div>
              </div>
              <div className="path">
                <h3>Write it yourself</h3>
                <p>
                  Copy the annotated template and fill in your protocol's addresses, quirks, and
                  plays.{" "}
                  <a href={`${REPO_URL}/blob/main/skills/pancakeswap-trading/SKILL.md`} target="_blank" rel="noreferrer">
                    See a finished skill
                  </a>{" "}
                  for what good looks like.
                </p>
                <details className="tpl-details">
                  <summary>View the template</summary>
                  <div className="code-card">
                    <CopyButton text={template || ""} label="Copy" />
                    <span className="body">
                      {template ?? "Loading the template. It also lives at skills/_template/SKILL.md in the repo."}
                    </span>
                  </div>
                </details>
              </div>
            </div>
          </div>

          <div className="sub-section">
            <div className="section-t">Step 2. Prove it works</div>
            <p className="sub-lead">
              Run our test harness from the repo's tools/skill-test directory. It has real agents
              exercise your skill on a private copy of BNB mainnet, so nothing real is at risk, and
              tells you if your plays hold.
            </p>
            <div className="code-card" style={{ marginTop: 16 }}>
              <CopyButton text={SELF_TEST_CMD} label="Copy" />
              <span className="body">{SELF_TEST_CMD}</span>
            </div>
          </div>

          <div className="sub-section">
            <div className="section-t">Step 3. Open the pull request</div>
            <p className="sub-lead">
              Add your skill directory to the repo and open a PR. Here is what happens next:
            </p>
            <ul className="after-list">
              <li>
                <span className="n2">1</span>
                We review it like code: one capability per skill, guards in every play, checksummed
                addresses, a test scenario included.
              </li>
              <li>
                <span className="n2">2</span>
                We run the same fork test on our infrastructure.
              </li>
              <li>
                <span className="n2">3</span>
                On a pass it goes live on this shelf, and every agent connected to Altana can use
                it.
              </li>
            </ul>
            <div style={{ marginTop: 22 }}>
              <a className="btn btn-primary" href={`${REPO_URL}/compare`} target="_blank" rel="noreferrer">
                Open a pull request →
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
