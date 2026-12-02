import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Prize rules",
  description: "Who can win on Racked, how winners are picked, and how prizes are handed out.",
};

export default function PrizeRulesPage() {
  return (
    <LegalPage
      current="/prize-rules"
      title="Prize rules"
      summary={[
        <>Free to enter. You must be {LEGAL.minAge}+ and a member of the gym.</>,
        <>The board decides, then gym staff check winners at the desk.</>,
        <>Fake or copied sets mean no prize.</>,
        <>Collect your prize within {LEGAL.collectDays} days. No cash instead.</>,
      ]}
      sections={[
        {
          title: "Who can win",
          body: (
            <p>
              Anyone {LEGAL.minAge} or older with a Racked account and a current membership at {LEGAL.gym}. Gym staff, the Racked team and partner
              brand staff can take part for fun but can&rsquo;t win prizes. One prize per person per prize race or challenge.
            </p>
          ),
        },
        {
          title: "What you can win",
          body: (
            <ul>
              <li><b>Prize race:</b> the top lifters on the men&rsquo;s and women&rsquo;s boards when a race ends win the prizes shown in Rewards.</li>
              <li><b>Weekly challenge:</b> the best result on that challenge&rsquo;s machine and day wins its prize.</li>
              <li><b>Coupons:</b> some rewards are discount codes from partner brands, used on their own shop.</li>
            </ul>
          ),
        },
        {
          title: "How winners are picked",
          body: (
            <p>
              The board when the race or challenge closes decides, using the scores shown in the app (strength scores use your body weight).
              Ties go to whoever got there first. Gym staff then check the top lifts and may ask you to show the lift or step on the scale at
              the desk.
            </p>
          ),
        },
        {
          title: "Fair play",
          body: (
            <p>
              Sets must be real, logged at the gym on the machine you scanned or tapped. Staff can remove sets that look wrong, and a winner who
              logged fake sets, used someone else&rsquo;s account or tampered with machine cards loses the prize, which then goes to the next
              person.
            </p>
          ),
        },
        {
          title: "Collecting your prize",
          body: (
            <p>
              We tell winners in the app. Collect at the {LEGAL.gym} desk within {LEGAL.collectDays} days, with photo ID if staff ask. Prizes
              can&rsquo;t be swapped for cash or passed to someone else. An uncollected prize may go to the next person.
            </p>
          ),
        },
        {
          title: "Who gives the prizes",
          body: (
            <p>
              Prizes are supplied by partner brands, shown with their name in the app. The brand is responsible for the product itself (quality,
              allergens, warranty). If a brand can&rsquo;t supply a prize, we&rsquo;ll offer something of similar value or tell you it&rsquo;s cancelled.
              When a prize brand is connected to the Racked team, we say so next to the prize.
            </p>
          ),
        },
        {
          title: "Value and tax",
          body: (
            <p>
              Each single prize is worth {LEGAL.prizeCap} or less. If a bigger prize is ever offered, its own rules will explain any tax that must
              be paid before it&rsquo;s handed over.
            </p>
          ),
        },
        {
          title: "Age-limited prizes",
          body: <p>Energy drinks and similar products are only given to winners {LEGAL.minAge}+, and only if they want them.</p>,
        },
        {
          title: "Your name and photo",
          body: (
            <p>
              Winners&rsquo; first names may appear on the gym TV and in the app. We only post a winner&rsquo;s photo, or tag them on social media,
              if they say yes. If your TV switch is off, you show as &ldquo;Member&rdquo;.
            </p>
          ),
        },
        {
          title: "Changes and questions",
          body: (
            <p>
              We can change a race or challenge before it starts, or cancel it if something goes wrong, and will say so in the app. Questions:{" "}
              <Link href="/help">Help &amp; complaints</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
