import type { Metadata } from "next";
import { CopyButton } from "@/components/CopyButton";
import { getSkillMd } from "@/lib/data";
import { REPO_URL } from "@/lib/registry";
import { jsonLdScript, submitJsonLd, submitMetadata } from "@/lib/meta";

export const metadata: Metadata = submitMetadata();

const SELF_TEST_CMD =
  "cd tools/skill-test && bun install && bun run skill-test --skill ../../skills/<your-skill-id> --trials 3";

const AGENT_PROMPT = `Read the Altana skill template at ${REPO_URL}/blob/main/skills/_template/SKILL.md and the example at ${REPO_URL}/blob/main/skills/pancakeswap-trading/SKILL.md. Write a SKILL.md for <protocol> following the template exactly: one capability, checksummed addresses in a table, plays with parameters and Typical time lines, and explicit guards. Then write the test scenario described in tools/skill-test/scenarios and self-test with the harness.`;

export default function Submit() {
  // Read at build time, so the template is in the HTML and crawlable rather
  // than arriving after a fetch.
  const template = getSkillMd("_template") || "";

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(submitJsonLd()) }}
      />

      <section className="hero hero-split">
        <div className="wrap">
          <h1>
            Put your protocol
            <br />
            in every agent
          </h1>
          <p className="intro">
            A skill is one markdown file that teaches AI agents how to use your protocol,
            always inside the limits their owner sets. Submit one, and every agent connected
            to Altana can find it and act on it. The whole process is a pull request.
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
                  Paste this into Claude, Cursor, or any coding agent, with your
                  protocol&apos;s name filled in. It reads our template and a finished
                  example, writes the skill, and tests it.
                </p>
                <div className="code-card">
                  <CopyButton text={AGENT_PROMPT} label="Copy" />
                  <span className="body">{AGENT_PROMPT}</span>
                </div>
              </div>
              <div className="path">
                <h3>Write it yourself</h3>
                <p>
                  Copy the annotated template and fill in your protocol&apos;s addresses,
                  quirks, and plays.{" "}
                  <a
                    href={`${REPO_URL}/blob/main/skills/pancakeswap-trading/SKILL.md`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    See a finished skill
                  </a>{" "}
                  for what good looks like. Then check your work with the repo&apos;s test
                  harness; it has real agents exercise the skill on a private copy of the
                  chain:
                </p>
                <div className="code-card">
                  <CopyButton text={SELF_TEST_CMD} label="Copy" />
                  <span className="body">{SELF_TEST_CMD}</span>
                </div>
                <details className="tpl-details">
                  <summary>View the template</summary>
                  <div className="code-card">
                    <CopyButton text={template} label="Copy" />
                    <span className="body">{template}</span>
                  </div>
                </details>
              </div>
            </div>
          </div>

          <div className="sub-section">
            <div className="section-t">Step 2. Open the pull request</div>
            <p className="sub-lead">
              Add your skill directory to the repo and open a PR. Here is what happens next:
            </p>
            <ul className="after-list">
              <li>
                <span className="n2">1</span>
                We review it like code: one capability per skill, guards in every play,
                checksummed addresses, a test scenario included.
              </li>
              <li>
                <span className="n2">2</span>
                We run the same fork test on our infrastructure.
              </li>
              <li>
                <span className="n2">3</span>
                On a pass it goes live on this shelf, and every agent connected to Altana can
                use it.
              </li>
            </ul>
            <div style={{ marginTop: 22 }}>
              <a
                className="btn btn-primary"
                href={`${REPO_URL}/compare`}
                target="_blank"
                rel="noreferrer"
              >
                Open a pull request →
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
