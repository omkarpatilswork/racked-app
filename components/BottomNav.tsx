"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/Icon";
import CreateHub from "@/components/create/CreateHub";
import { openCreate } from "@/lib/feed";

// Home · Ranks · + · Rewards · You. The + opens posting (post, transformation,
// pump check) and "log a set" with all 10 machines (components/create).
const TABS = [
  { href: "/home", label: "Home", icon: "home" },
  { href: "/leaderboard", label: "Ranks", icon: "trophy" },
  { href: "/rewards", label: "Rewards", icon: "gift" },
  { href: "/profile", label: "You", icon: "user" },
] as const;

// Paths where the floating nav is hidden: the public landing page (/ and
// /about), focused flows (logging a set, guide, feedback), the welcome
// screens and the tour (/tour), staff tools, the gym TV and the machine-card
// link (/t/<code>).
export function navHidden(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  const isMachineSubpage = segments[0] === "machine" && segments.length > 2;
  return (
    pathname === "/" ||
    pathname.startsWith("/about") ||
    pathname.startsWith("/landing") ||
    isMachineSubpage ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/rnr") ||
    pathname.startsWith("/tv") ||
    segments[0] === "t" ||
    pathname.startsWith("/welcome") ||
    pathname === "/tour" ||
    pathname.startsWith("/tour/")
  );
}

const TYPING = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="file"]):not([type="color"]), textarea, select, [contenteditable="true"]';
function isTyping(el: EventTarget | Element | null) {
  return el instanceof Element && el.matches(TYPING);
}

// After the keyboard closes: if the page is still pushed up (the visual
// viewport is offset while not zoomed in), a 1px scroll there and back makes
// iOS lay the page out again, which puts fixed bars back where they belong.
function resyncViewport() {
  const vv = window.visualViewport;
  if (!vv || vv.scale > 1.01 || vv.offsetTop < 1) return;
  window.scrollBy(0, 1);
  window.scrollBy(0, -1);
}

export default function BottomNav() {
  const pathname = usePathname() || "/";
  const hidden = navHidden(pathname);

  useEffect(() => {
    document.body.classList.toggle("no-nav", hidden);
  }, [hidden]);

  // Phones: tuck the nav away while typing (it would float over the
  // keyboard), and when the keyboard closes make the browser re-measure the
  // screen. iPhones (iOS 17 web apps, iOS 26 Safari) can leave the page
  // shifted after the keyboard goes, which drags the fixed nav up the screen
  // and leaves it stuck there until the next reload.
  useEffect(() => {
    if (hidden || typeof window === "undefined") return;
    if (!window.matchMedia?.("(pointer: coarse)").matches) return;
    const body = document.body;
    let timer: number | undefined;
    const onIn = (e: FocusEvent) => {
      if (!isTyping(e.target)) return;
      window.clearTimeout(timer);
      body.classList.add("kb-open");
    };
    const onOut = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (isTyping(document.activeElement)) return;
        body.classList.remove("kb-open");
        resyncViewport();
      }, 150);
    };
    document.addEventListener("focusin", onIn);
    document.addEventListener("focusout", onOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", onIn);
      document.removeEventListener("focusout", onOut);
      body.classList.remove("kb-open");
    };
  }, [hidden]);

  if (hidden) return null;

  const link = (tab: (typeof TABS)[number]) => {
    const active =
      tab.href === "/home"
        ? pathname === "/home" || pathname.startsWith("/machines") || pathname.startsWith("/machine/")
        : tab.href === "/profile"
          ? pathname.startsWith("/profile") || pathname.startsWith("/settings")
          : pathname.startsWith(tab.href);
    return (
      <Link key={tab.href} href={tab.href} aria-current={active ? "page" : undefined}>
        <Icon name={tab.icon} />
        {tab.label}
      </Link>
    );
  };

  return (
    <>
      <nav className="bottom-nav" aria-label="Main">
        {link(TABS[0])}
        {link(TABS[1])}
        <button type="button" className="nav-plus" onClick={() => openCreate("menu")} aria-label="Create: post, transformation or pump check" data-testid="nav-plus">
          <span>
            <Icon name="plus" />
          </span>
        </button>
        {link(TABS[2])}
        {link(TABS[3])}
      </nav>
      <CreateHub />
    </>
  );
}
