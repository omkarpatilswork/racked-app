"use client";

// Settings › How to use Racked: the same tour new members see in /welcome,
// screens 1–5, with Close and Done. Works signed in or out and saves nothing.

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Tour from "@/components/tour/Tour";
import { useAuth } from "@/lib/auth-context";
import { useGym } from "@/lib/gym";

export default function TourPage() {
  return (
    <Suspense fallback={null}>
      <Replay />
    </Suspense>
  );
}

function Replay() {
  const router = useRouter();
  const params = useSearchParams();
  const { session, profile } = useAuth();
  const gym = useGym();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  const back = () => {
    const from = params.get("from");
    router.replace(from === "settings" ? "/settings" : session ? "/home" : "/"); // from=home lands on Home too
  };

  if (!ready) return null;
  return (
    <Tour
      mode="replay"
      firstName={profile?.display_name ? profile.display_name.trim().split(/\s+/)[0] : null}
      gymName={gym.name}
      onSkip={back}
      onFinish={back}
    />
  );
}
