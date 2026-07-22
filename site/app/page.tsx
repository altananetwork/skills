import type { Metadata } from "next";
import Link from "next/link";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { getRegistry } from "@/lib/data";
import { homeJsonLd, homeMetadata, jsonLdScript } from "@/lib/meta";

export const metadata: Metadata = homeMetadata();

export default function Home() {
  const entries = getRegistry();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(homeJsonLd(entries)) }}
      />

      <CatalogBrowser entries={entries} />

      <section className="band">
        <div className="wrap">
          <div className="band-inner">
            <div>
              <h2>Publish your protocol&apos;s skill</h2>
              <p>
                One file. We test it with real agents, list it with its results, and show
                you the volume it drives.
              </p>
              <Link href="/submit" className="btn btn-primary">
                Submit a skill
              </Link>
            </div>
            <div className="band-steps">
              <div className="step">
                <span className="n">1</span>
                <b>Write it</b>
                <span>One SKILL.md with your protocol&apos;s know-how and plays</span>
              </div>
              <div className="step">
                <span className="n">2</span>
                <b>We test it</b>
                <span>Real agents trade with it on a private copy of the chain</span>
              </div>
              <div className="step">
                <span className="n">3</span>
                <b>It&apos;s live</b>
                <span>Every AI agent can find and use it, safely</span>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
