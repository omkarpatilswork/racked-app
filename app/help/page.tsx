import type { Metadata } from "next";
import Link from "next/link";
import LegalPage from "@/components/legal/LegalPage";
import { LEGAL } from "@/lib/legal";

export const metadata: Metadata = {
  title: "Help & complaints",
  description: "How to get help with Racked, report a problem or make a complaint.",
};

const mail = <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>;

export default function HelpPage() {
  return (
    <LegalPage
      current="/help"
      title="Help & complaints"
      showVersion={false}
      summaryTitle="Fastest way"
      summary={[
        <>Ask at the {LEGAL.gym} front desk, or email {mail}.</>,
        <>We reply within {LEGAL.replyHours} hours and fix it within {LEGAL.resolveDays} days.</>,
        <>A photo of you without clothes, or someone pretending to be you: removed within {LEGAL.replyHours} hours.</>,
      ]}
      extra={
        <div className="card legal-contact" data-testid="help-contact">
          <div className="legal-contact-row">
            <span>Grievance officer</span>
            <b>{LEGAL.grievance}</b>
          </div>
          <div className="legal-contact-row">
            <span>Email</span>
            <b>{mail}</b>
          </div>
          <div className="legal-contact-row">
            <span>Address</span>
            <b>{LEGAL.operator}, {LEGAL.city}</b>
          </div>
          <a className="btn btn-primary" href={`mailto:${LEGAL.email}?subject=${encodeURIComponent("Racked: help")}`} style={{ marginTop: 6 }}>
            Email us
          </a>
        </div>
      }
      sections={[
        {
          title: "A set is wrong or missing",
          body: <p>Ask staff at the desk; they can fix or remove a set.</p>,
        },
        {
          title: "The card on a machine doesn't work",
          body: <p>Try scanning the QR code with your camera. If neither works, tell the desk which machine so we can replace the card.</p>,
        },
        {
          title: "Report a post, photo or person",
          body: (
            <p>
              Use the report option on the post, tell the desk, or email {mail} with what and where. See the{" "}
              <Link href="/community-rules">Community rules</Link>.
            </p>
          ),
        },
        {
          title: "Your data",
          body: (
            <p>
              Download it or delete your account in Settings. For anything else (a correction, a question about the{" "}
              <Link href="/privacy">Privacy policy</Link>, or someone acting for you), email {mail}.
            </p>
          ),
        },
        {
          title: "Make a complaint",
          body: (
            <p>
              Email {mail} with &ldquo;Complaint&rdquo; in the subject. Our grievance officer acknowledges it within {LEGAL.replyHours} hours and
              resolves it within {LEGAL.resolveDays} days. Not happy with the answer? You can go to the Data Protection Board of India for data
              complaints.
            </p>
          ),
        },
      ]}
    />
  );
}
