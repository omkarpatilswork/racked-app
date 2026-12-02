import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Racked keeps, why, who can see it, and how to download or delete it.",
};

const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

const DATA: [string, string, string][] = [
  ["Google name, email, photo", "Sign in, your name on boards", "Until you delete your account"],
  ["Sets, personal bests, streak, XP", "Your log, boards, prizes", "Until you delete your account"],
  ["Body weight and board (men / women)", "Fair strength scores", "Until you delete your account"],
  ["Photos, posts, comments, kudos", "The feed (you choose)", "Until you delete them"],
  ["Instagram handle", "Shown to members (optional)", "Until you remove it"],
  ["Agreement to these rules", "Proof you agreed, and your age", "Until you delete your account"],
  ["Card scans and taps", "Which machines get used", "Kept as counts; unlinked from you when you delete"],
];

export default function PrivacyPage() {
  return (
    <LegalPage
      current="/privacy"
      title="Privacy policy"
      summaryTitle="In plain words"
      summary={[
        <>We keep your Google name, email and photo, and the sets you log.</>,
        <>Other members see your name, lifts and the photos you share. Never your email or body weight.</>,
        <>We never sell your data. Partner brands only see totals, never you.</>,
        <>Download or delete everything any time in Settings.</>,
      ]}
      extra={
        <div className="legal-table-wrap">
          <table className="legal-table">
            <thead>
              <tr>
                <th>What</th>
                <th>Why</th>
                <th>Kept</th>
              </tr>
            </thead>
            <tbody>
              {DATA.map(([a, b, c]) => (
                <tr key={a}>
                  <td>{a}</td>
                  <td>{b}</td>
                  <td>{c}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      }
      sections={[
        {
          title: "Who looks after your data",
          body: (
            <p>
              Racked is run by {LEGAL.operator}, {LEGAL.city} (&ldquo;we&rdquo;). We decide what Racked keeps and why. Write to {mail} about anything
              in this policy.
            </p>
          ),
        },
        {
          title: "What we collect, and why",
          body: (
            <ul>
              <li><b>From Google sign-in:</b> your name, email and profile picture, to sign you in and show your name. Your email is never shown to other members.</li>
              <li><b>What you log:</b> each set (machine, weight, reps, time), personal bests, XP, streaks and the days you trained, to run your log, the boards and prizes.</li>
              <li><b>Body weight and board:</b> so strength boards are fair (score = kg lifted ÷ body weight × 100).</li>
              <li><b>Only if you add them:</b> Instagram handle, photos, posts, comments, kudos and machine feedback.</li>
              <li><b>Card scans and taps:</b> which card was scanned and when, to open logging for {LEGAL.windowMinutes} minutes and to count how much each machine is used.</li>
              <li><b>Your agreement:</b> when you agreed to these rules, which version, and that you confirmed you&rsquo;re {LEGAL.minAge}+.</li>
              <li><b>On your phone:</b> small settings (theme, rest timer, vibration) and a sign-in cookie. No advertising trackers.</li>
            </ul>
          ),
        },
        {
          title: "Who can see what",
          body: (
            <ul>
              <li><b>Other members</b> see your name, picture, sets and personal bests, your Instagram handle if you added one, and photos you chose to share.</li>
              <li><b>Gym staff</b> see logged sets, feedback, shared or reported photos and body weight (they weigh prize winners at the desk). Photos kept as &ldquo;Only me&rdquo; are yours alone.</li>
              <li><b>Partner brands</b> see totals only: how many people took part, how many sets. Never names or emails.</li>
              <li><b>Nobody</b> sees your email or exact body weight except you and staff. Someone comparing your score with a heavy lift could guess a rough body weight.</li>
            </ul>
          ),
        },
        {
          title: "The gym TV and leaderboards",
          body: (
            <p>
              The TV in the gym shows first names and top lifts. Turn off <b>Show me on the gym TV</b> in Settings and you appear as
              &ldquo;Member&rdquo; on the TV and every board instead; your scores still count.
            </p>
          ),
        },
        {
          title: "Photos and posts",
          body: (
            <p>
              Photos are stored privately and shown through short-lived links. You choose who sees each one, and can stop sharing or delete it any
              time from your Profile.
            </p>
          ),
        },
        {
          title: "Where your data is kept",
          body: (
            <p>
              Racked runs on Supabase (database, sign-in, photos), Vercel (website) and Google (sign-in). They store data for us on their servers,
              which may be outside India, and may only use it to run Racked. We never sell or rent your data.
            </p>
          ),
        },
        {
          title: "How long we keep it",
          body: (
            <p>
              Until you delete your account (or the item). Deleting your account removes your profile, sets, personal bests, streak, kudos, posts and
              photos for good. Machine feedback and scan counts stay as totals, no longer linked to you. Backups are overwritten within a few days.
            </p>
          ),
        },
        {
          title: "Your rights: see, correct, delete",
          body: (
            <ul>
              <li><b>See it:</b> Settings → Download my data gives you everything in one file, straight away.</li>
              <li><b>Correct it:</b> change your name, handle and body weight in Settings, or ask staff to fix a set.</li>
              <li><b>Delete it:</b> Settings → Delete account. Instant and permanent.</li>
              <li><b>Take back your yes:</b> deleting your account withdraws your agreement. Turning off the TV switch stops your name showing.</li>
              <li><b>Nominate someone</b> to act for you if you can&rsquo;t: write to {mail}.</li>
            </ul>
          ),
        },
        {
          title: `Children (under ${LEGAL.minAge})`,
          body: (
            <p>
              Racked is only for people {LEGAL.minAge} and over, and we don&rsquo;t knowingly keep children&rsquo;s data. If you tell us during sign-up
              that you&rsquo;re under {LEGAL.minAge}, the account is deleted straight away. If you think a child is using Racked, write to {mail}.
            </p>
          ),
        },
        {
          title: "If something goes wrong",
          body: (
            <p>
              If your data is ever exposed, we&rsquo;ll tell you in the app and by email without delay: what happened, what it means for you and what
              we&rsquo;re doing. We&rsquo;ll also report it to India&rsquo;s Data Protection Board as the law requires.
            </p>
          ),
        },
        {
          title: "Complaints",
          body: (
            <p>
              Write to our grievance officer at {mail} (see <Link href="/help">Help &amp; complaints</Link>). We reply within {LEGAL.replyHours} hours
              and resolve within {LEGAL.resolveDays} days. If you&rsquo;re not happy with our answer, you can complain to the Data Protection Board of
              India.
            </p>
          ),
        },
        {
          title: "Changes to this policy",
          body: (
            <p>
              If we change what we collect or why, we&rsquo;ll show you what changed in the app and ask you to agree again. The version and date are at
              the top of this page.
            </p>
          ),
        },
      ]}
    />
  );
}
