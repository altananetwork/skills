import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InstallTabs } from "@/components/InstallTabs";
import { getEntry, getRegistry, getSkillMd } from "@/lib/data";
import { parseSkill, PLAY_ICONS } from "@/lib/parseSkill";
import { chainLabel, formatDate, hash8, logoUrl, REPO_URL } from "@/lib/registry";
import { jsonLdScript, skillJsonLd, skillMetadata } from "@/lib/meta";

// Every skill is known at build time, and nothing else is a valid URL here, so
// an unknown id gets a real 404 instead of a 200 with a client rendered message.
export const dynamicParams = false;

export function generateStaticParams() {
  return getRegistry().map((e) => ({ id: e.id }));
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const entry = getEntry(id);
  if (!entry) return {};
  return skillMetadata(entry, parseSkill(getSkillMd(id)));
}

export default async function SkillPage({ params }: Props) {
  const { id } = await params;
  const entry = getEntry(id);
  if (!entry) notFound();

  const parsed = parseSkill(getSkillMd(id));
  const { url, square } = logoUrl(entry.id);
  const name = entry.name || parsed?.name || entry.id;
  const chain = chainLabel(entry.chain || "");
  const category = entry.category || "Skills";
  const may = entry.display?.may || [];
  const mayNot = entry.display?.mayNot || [];
  const exampleAsk = entry.display?.exampleAsk || `use ${name.toLowerCase()} for me`;
  const learns = parsed?.referenceIntro || entry.description || "";
  const plays = parsed?.plays || [];
  const verifiedDate = formatDate(entry.verified?.date);

  return (
    <div className="wrap">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(skillJsonLd(entry, parsed)) }}
      />

      <div className="crumb">
        <Link href="/">Skills</Link> / <Link href="/">{category}</Link> / <b>{name}</b>
      </div>

      <div className="head">
        <img className={square ? "plogo-lg sq" : "plogo-lg"} src={url} alt={name} />
        <div>
          <div className="d-title">{name}</div>
          <div className="d-sub">
            {chain}
            {entry.version ? ` · ${entry.version}` : ""}
          </div>
          <div className="pill-row">
            <span className="tag t-author">
              <img src="/assets/icon.svg" alt="" /> by {entry.publisher || "Altana"}
            </span>
          </div>
        </div>
      </div>

      <div className="layout">
        <div className="main">
          <InstallTabs exampleAsk={exampleAsk} />

          <div className="section-t">What your agent learns</div>
          <div className="ref-box">{learns}</div>

          <div className="section-t">Ready made plays it can run</div>
          {plays.length === 0 ? (
            <div className="ref-box">
              Plays for this skill are being finalized. Check back shortly.
            </div>
          ) : (
            plays.map((p, i) => (
              <div className="play" key={p.name + i}>
                <span className="play-ic">{PLAY_ICONS[i % PLAY_ICONS.length]}</span>
                <div>
                  <div className="play-name">{p.name}</div>
                  <div className="play-desc">{p.desc}</div>
                </div>
                {p.time ? <span className="play-time">{p.time}</span> : null}
              </div>
            ))
          )}
        </div>

        <div className="rail">
          <div className="panel">
            <div className="panel-t">What this skill may do</div>
            <ul className="scope-list">
              {may.map((m, i) => (
                <li key={"y" + i}>
                  <span className="ok"></span> {m}
                </li>
              ))}
              {mayNot.map((m, i) => (
                <li key={"n" + i}>
                  <span className="no">✕</span> {m}
                </li>
              ))}
            </ul>
            <div className="panel-note">
              Enforced by your Altana session, not by trust. Revoke any time with one click.
            </div>
          </div>

          <div className="panel">
            <div className="panel-t">Verification</div>
            <div className="verify-text">
              Every listed skill is tested by Altana on a fork of BNB mainnet before it
              appears here.
              {verifiedDate ? ` This version passed on ${verifiedDate}.` : ""}
            </div>
            <div className="signrow">
              Content hash<span className="v">{hash8(entry)}…</span>
            </div>
            <a className="gh-link" href={`/skills/${entry.id}/SKILL.md`}>
              Read the SKILL.md →
            </a>
            {entry.path ? (
              <a
                className="gh-link"
                href={`${REPO_URL}/blob/main/${entry.path}`}
                target="_blank"
                rel="noreferrer"
              >
                View source on GitHub →
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
