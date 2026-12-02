import Link from "next/link";
import LegalBack from "@/components/legal/LegalBack";
import { LEGAL, LEGAL_LINKS } from "@/lib/legal";

// One look for every legal page (/terms, /privacy, /prize-rules,
// /community-rules, /help): the plain-words summary first, then the full text
// in short sections that fold open (<details>, so it works without JS and
// search engines / Google's sign-in review can read every word).
export type LegalSection = { title: string; body: React.ReactNode };

export default function LegalPage({
  title,
  summaryTitle = "The short version",
  summary,
  extra,
  sections,
  current,
  showVersion = true,
}: {
  title: string;
  summaryTitle?: string;
  summary: React.ReactNode[];
  extra?: React.ReactNode;
  sections: LegalSection[];
  current: string;
  showVersion?: boolean;
}) {
  const others = LEGAL_LINKS.filter((l) => l.href !== current);
  return (
    <>
      <div className="topbar">
        <LegalBack />
        <div className="topbar-title">{title}</div>
        <div style={{ width: 42 }} />
      </div>
      <article className="page legal" data-testid="legal-page">
        <h1 className="legal-h1">{title}</h1>
        {showVersion && (
          <p className="legal-version">
            Version {LEGAL.version} · effective {LEGAL.effective}
          </p>
        )}
        <div className="card legal-summary">
          <div className="eyebrow">{summaryTitle}</div>
          <ul>
            {summary.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
        {extra}
        <div className="legal-sections">
          {sections.map((s, i) => (
            <details key={s.title} className="legal-sec">
              <summary>
                <span className="legal-n">{i + 1}.</span>
                <span className="legal-t">{s.title}</span>
                <span className="legal-pm" aria-hidden="true" />
              </summary>
              <div className="legal-body">{s.body}</div>
            </details>
          ))}
        </div>
        <nav className="legal-more" aria-label="Other rules">
          {others.map((l) => (
            <Link key={l.href} href={l.href}>
              {l.label}
            </Link>
          ))}
          {current !== "/help" && <Link href="/help">Help &amp; complaints</Link>}
        </nav>
      </article>
    </>
  );
}
