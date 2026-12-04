"use client";

import Link from "next/link";
import Icon from "@/components/Icon";
import { useGym } from "@/lib/gym";

// The gold COACH badge (0020). Shown next to a coach's name on Ranks, the
// machine boards and the feed. Tapping it opens their profile on the gym page
// (when staff have switched the page on). `link={false}` for the TV.
export default function CoachTag({ slug, link = true, name }: { slug?: string | null; link?: boolean; name?: string }) {
  const gym = useGym();
  if (!slug) return null;
  const inner = (
    <>
      <Icon name="bolt" />
      COACH
    </>
  );
  if (link && gym.showPage) {
    return (
      <Link
        href={`/gym/coach/${slug}`}
        className="cb-tag"
        aria-label={name ? `${name} is a coach: see their profile` : "Coach: see their profile"}
        data-testid="coach-tag"
        onClick={(e) => e.stopPropagation()}
      >
        {inner}
      </Link>
    );
  }
  return (
    <span className="cb-tag" data-testid="coach-tag" aria-label="Coach">
      {inner}
    </span>
  );
}
