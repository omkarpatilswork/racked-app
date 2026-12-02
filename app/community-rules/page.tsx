import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Community rules",
  description: "How to keep Racked friendly, fair and safe.",
};

export default function CommunityRulesPage() {
  return (
    <LegalPage
      current="/community-rules"
      title="Community rules"
      showVersion={false}
      summaryTitle="Keep it simple"
      summary={[
        <>Real lifts only.</>,
        <>Be kind. Kudos, not insults.</>,
        <>Only post photos of yourself, or of people who said yes.</>,
        <>See something wrong? Report it.</>,
      ]}
      sections={[
        {
          title: "Real lifts only",
          body: <p>Log what you actually lifted, on that machine, that day. No sets for friends, no guessing, no logging from home.</p>,
        },
        {
          title: "Be kind",
          body: (
            <p>No insults, body shaming, threats, hate or harassment, in posts, comments or at the gym. Everyone starts somewhere.</p>
          ),
        },
        {
          title: "Photos",
          body: (
            <p>
              Only post photos of yourself, or of people who agreed. No nudity or sexual content, no photos taken in changing rooms or toilets, and
              nothing that shows other members&rsquo; faces without their OK.
            </p>
          ),
        },
        {
          title: "Be yourself",
          body: <p>Don&rsquo;t pretend to be someone else, use a fake name to win prizes, or run more than one account.</p>,
        },
        {
          title: "No spam or selling",
          body: <p>No ads, links to sell things or promo codes, except partner content we run ourselves.</p>,
        },
        {
          title: "Reporting",
          body: (
            <p>
              Use the report option on a post or photo, tell staff at the desk, or write to <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>.
              Photos showing someone without clothes or pretending to be them are taken down within {LEGAL.replyHours} hours of a report.
            </p>
          ),
        },
        {
          title: "What happens if rules are broken",
          body: (
            <p>
              We remove the post or set first. Repeat or serious cases lose prizes and can have their account suspended or deleted. See the{" "}
              <Link href="/terms">Terms of use</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
