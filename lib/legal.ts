// Everything the legal pages, the sign-up agreement and Help & complaints
// say about who runs Racked. Change a detail here and every page follows.
//
// TERMS_VERSION: bump it (e.g. "1.1") when the Terms, Privacy policy or
// Prize rules change in a way members must agree to again. Everyone whose
// profiles.terms_version is different then sees "We've updated our terms"
// once (components/OnboardingGate.tsx -> /welcome?terms=1).
export const TERMS_VERSION = "1.0";

export const LEGAL = {
  version: TERMS_VERSION,
  effective: "1 December 2026",
  // who runs Racked (shown on Terms, Privacy and Help). Add your own name here
  // later if you want it on the pages, e.g. "Omkar Patil (Bijlee Run Club)".
  operator: "Bijlee Run Club",
  city: "Pune, Maharashtra, India",
  // members write here for help, data requests and complaints. Set up free
  // forwarding to your inbox (START-HERE), or change it to any address you're
  // happy to show publicly.
  email: "hello@racked.site",
  grievance: "Grievance Officer, Racked by Bijlee Run Club",
  gym: "Club 360",
  minAge: 18,
  windowMinutes: 30,
  prizeCap: "₹10,000",
  collectDays: 14,
  replyHours: 24,
  resolveDays: 15,
} as const;

export const LEGAL_LINKS = [
  { href: "/terms", label: "Terms of use", icon: "edit" },
  { href: "/privacy", label: "Privacy policy", icon: "shield" },
  { href: "/prize-rules", label: "Prize rules", icon: "trophy" },
  { href: "/community-rules", label: "Community rules", icon: "user" },
] as const;

// Paths every visitor can read (signed out too): Google sign-in review needs
// the Terms and Privacy links to open for anyone.
export const LEGAL_PATHS = ["/terms", "/privacy", "/prize-rules", "/community-rules", "/help"];
