"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { needsTerms } from "@/lib/consent";
import { LEGAL_PATHS } from "@/lib/legal";

// Sends a signed-in member to /welcome when they still have to:
//  - finish the short welcome (brand-new: profile.onboarded_at === null).
//    It starts with "I'm 18+ and I agree" (0019), then the 20-second tour.
//    If migration 0009 hasn't been run the field is missing and nobody is sent.
//  - agree to the current Terms (joined before go-live, or the terms changed:
//    lib/legal.ts TERMS_VERSION) -> /welcome?terms=1, the agreement only.
// Then back to wherever they were going (e.g. the machine they just tapped).
// The legal pages stay open so they can read what they're agreeing to.
const SKIP = ["/welcome", "/tour", "/tv", "/auth", "/admin", "/offline", "/about", "/landing", "/t/", ...LEGAL_PATHS];

export default function OnboardingGate() {
  const { session, profile } = useAuth();
  const pathname = usePathname() || "/";
  const router = useRouter();
  const newMember = !!profile && profile.onboarded_at === null;
  const mustAgree = !!profile && !newMember && needsTerms(profile);

  useEffect(() => {
    if (!session || !profile) return;
    if (!newMember && !mustAgree) return;
    // the landing page sends members on to /home itself
    if (pathname === "/" || SKIP.some((p) => pathname.startsWith(p))) return;
    if (newMember && !needsTerms(profile)) {
      // agreed already; only the tour is left, and it can be skipped
      try {
        if (window.sessionStorage.getItem("racked:welcome-skipped") === "1") return;
      } catch {
        /* ignore */
      }
    }
    const next = pathname + (typeof window !== "undefined" ? window.location.search : "");
    router.replace(`/welcome?${mustAgree ? "terms=1&" : ""}next=${encodeURIComponent(next)}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.user.id, newMember, mustAgree, pathname, router]);

  return null;
}
