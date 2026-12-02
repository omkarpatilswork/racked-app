"use client";

import { useRouter } from "next/navigation";
import Icon from "@/components/Icon";
import { useAuth } from "@/lib/auth-context";

// Back from a legal page: to wherever the reader came from (sign-up, Settings,
// the website footer). Opened straight from a link: Settings when signed in,
// the website when not.
export default function LegalBack() {
  const router = useRouter();
  const { session } = useAuth();
  return (
    <button
      type="button"
      className="iconbtn"
      aria-label="Back"
      onClick={() => {
        if (typeof window !== "undefined" && window.history.length > 1) router.back();
        else router.push(session ? "/settings" : "/");
      }}
    >
      <Icon name="back" />
    </button>
  );
}
