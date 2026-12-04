"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Icon from "@/components/Icon";
import { toast } from "@/lib/toast";

// Small pieces shared by /gym and /gym/coach/<slug>.

export function TopBar({ title, back, onShare }: { title: string; back: string; onShare?: () => void }) {
  return (
    <div className="topbar gy-bar">
      <Link href={back} className="iconbtn" aria-label="Back">
        <Icon name="back" />
      </Link>
      <div className="topbar-title">{title}</div>
      {onShare ? (
        <button type="button" className="iconbtn" aria-label="Share this page" onClick={onShare} data-testid="gy-share">
          <Icon name="share" />
        </button>
      ) : (
        <span style={{ width: 42 }} />
      )}
    </div>
  );
}

// Which photo of a scrolling strip is in view -> the dots.
export function useStripIndex(count: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el || count < 2) return;
    const on = () => {
      const kids = Array.from(el.children) as HTMLElement[];
      const left = el.scrollLeft + 20;
      let best = 0;
      kids.forEach((k, n) => {
        if (k.offsetLeft - kids[0].offsetLeft <= left) best = n;
      });
      setI(Math.min(best, count - 1));
    };
    el.addEventListener("scroll", on, { passive: true });
    return () => el.removeEventListener("scroll", on);
  }, [count]);
  return { ref, i };
}

export function Dots({ count, i }: { count: number; i: number }) {
  if (count < 2) return null;
  return (
    <div className="gy-dots" aria-hidden="true">
      {Array.from({ length: Math.min(count, 8) }).map((_, n) => (
        <i key={n} className={n === i ? "on" : undefined} />
      ))}
    </div>
  );
}

export async function sharePage(url: string, title: string) {
  try {
    if (navigator.share) {
      await navigator.share({ title, url });
      return true;
    }
    await navigator.clipboard.writeText(url);
    toast("Link copied");
    return true;
  } catch {
    return false;
  }
}

export function PreviewNote({ what }: { what: string }) {
  return (
    <div className="gy-preview" role="note" data-testid="gy-preview">
      <Icon name="eye" />
      <span>Preview: only staff can see {what} until it&apos;s switched on in R&amp;R Controls → Gym &amp; page.</span>
    </div>
  );
}
