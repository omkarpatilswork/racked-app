import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Terms of use",
  description: "The rules for using Racked: who can use it, fair play, prizes, health and safety.",
};

const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

export default function TermsPage() {
  return (
    <LegalPage
      current="/terms"
      title="Terms of use"
      summary={[
        <>Racked is free. You must be {LEGAL.minAge} or older.</>,
        <>Log only what you actually lifted. Fake sets can be removed and can cost you prizes.</>,
        <>You train at your own risk. Racked isn&rsquo;t medical or training advice.</>,
        <>Your first name and scores show on the gym TV and boards. You can turn this off in Settings.</>,
        <>Prizes come from partner brands, and the <Link href="/prize-rules">Prize rules</Link> apply.</>,
      ]}
      sections={[
        {
          title: "Who we are",
          body: (
            <>
              <p>
                Racked is a gym leaderboard app run by {LEGAL.operator}, {LEGAL.city}. It is used at partner gyms such as {LEGAL.gym}. The gym
                lets us put cards on its machines and Racked on its TV, but the gym doesn&rsquo;t run the app.
              </p>
              <p>Contact us at {mail}. By using Racked you agree to these terms, the <Link href="/privacy">Privacy policy</Link>, the <Link href="/prize-rules">Prize rules</Link> and the <Link href="/community-rules">Community rules</Link>.</p>
            </>
          ),
        },
        {
          title: `Who can use Racked (${LEGAL.minAge}+)`,
          body: (
            <p>
              You must be {LEGAL.minAge} or older and allowed to train at the gym. If we learn an account belongs to someone under {LEGAL.minAge}, we
              delete it and everything in it.
            </p>
          ),
        },
        {
          title: "Your account",
          body: (
            <p>
              You sign in with Google. One account per person; don&rsquo;t sign in as someone else or let others log sets on your account. Keep your
              name real enough for gym staff to recognise you at the prize desk. You&rsquo;re responsible for what happens on your account.
            </p>
          ),
        },
        {
          title: "Logging sets and fair play",
          body: (
            <>
              <p>
                Log only sets you really did, on the machine you scanned or tapped. Each scan or tap opens logging on that machine for{" "}
                {LEGAL.windowMinutes} minutes; scan or tap again to keep going.
              </p>
              <p>
                Don&rsquo;t copy or share machine card links, change the cards, or try to log from outside the gym. Gym staff can check, edit or
                remove sets that look wrong, and we can suspend accounts that cheat.
              </p>
            </>
          ),
        },
        {
          title: "Prizes and challenges",
          body: (
            <p>
              Prizes, challenges and coupons are given by partner brands and handed out at the gym. Winners are checked at the desk. The full
              details are in the <Link href="/prize-rules">Prize rules</Link>. We can change or cancel a prize if a partner can&rsquo;t supply it, and
              we&rsquo;ll say so in the app.
            </p>
          ),
        },
        {
          title: "Your posts and photos",
          body: (
            <p>
              You own what you post. You let us show it inside Racked (and on the gym TV if you share it there) for as long as it&rsquo;s up. Post
              only photos of yourself, or of people who said yes. Follow the <Link href="/community-rules">Community rules</Link>; we can remove posts
              that break them.
            </p>
          ),
        },
        {
          title: "Health and safety",
          body: (
            <>
              <p>
                Strength training can cause injury. Lift within your limits, warm up, use the machine as the gym shows you, and follow gym staff.
                Stop if anything hurts.
              </p>
              <p>
                Racked shows numbers, records and challenges. It is not medical, nutrition or training advice. Talk to a doctor before starting if
                you have a health condition. Don&rsquo;t chase a leaderboard spot at the cost of your safety.
              </p>
            </>
          ),
        },
        {
          title: "Partner brands and ads",
          body: (
            <p>
              Racked is free because partner brands sponsor prizes. Their ads on the TV and in Rewards are marked as partner content. Brands only ever see
              totals (how many people, how many sets), never who you are. What a brand sells is between you and that brand.
            </p>
          ),
        },
        {
          title: "Your data and privacy",
          body: (
            <p>
              How we use your data is in the <Link href="/privacy">Privacy policy</Link>. In short: we never sell it, and you can download it or
              delete it any time in Settings.
            </p>
          ),
        },
        {
          title: "Closing your account",
          body: (
            <p>
              You can delete your account any time in Settings. We can suspend or close an account that breaks these terms, after telling you why
              where we can. Sets already counted in past prize results stay in those results without your name.
            </p>
          ),
        },
        {
          title: "Our responsibility (limits)",
          body: (
            <>
              <p>
                Racked is a free app provided &ldquo;as is&rdquo;. We work hard to keep it running and the boards correct, but there can be gaps,
                mistakes or downtime. We aren&rsquo;t responsible for injuries from training, for the gym&rsquo;s equipment, or for products sold by
                partner brands.
              </p>
              <p>As far as the law allows, our total responsibility to you for anything to do with Racked is limited to ₹1,000. Nothing here limits rights the law says can&rsquo;t be limited.</p>
            </>
          ),
        },
        {
          title: "Changes to these terms",
          body: (
            <p>
              If we change these terms in a way that matters, we&rsquo;ll show you what changed in the app and ask you to agree again before you
              carry on. The version and date are at the top of this page.
            </p>
          ),
        },
        {
          title: "Law and disputes",
          body: (
            <p>
              These terms follow the laws of India. Tell us first ({mail}) and we&rsquo;ll try to sort it out within {LEGAL.resolveDays} days. If we
              can&rsquo;t, the courts in Pune, Maharashtra decide.
            </p>
          ),
        },
        {
          title: "Contact and grievance officer",
          body: (
            <p>
              Questions or complaints: {mail}, or ask at the {LEGAL.gym} front desk. Our grievance officer replies within {LEGAL.replyHours} hours and
              resolves complaints within {LEGAL.resolveDays} days. See <Link href="/help">Help &amp; complaints</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
