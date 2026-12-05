// Apps that open links in their own built-in browser (Instagram, Facebook,
// WhatsApp…). Google refuses to sign anyone in there ("Error 403:
// disallowed_useragent"), and those browsers can't add a home-screen icon,
// so Racked asks people to open the page in Chrome or Safari first
// (components/OpenInBrowser.tsx, the tour's screen 5).

const IN_APP: [RegExp, string][] = [
  [/Instagram/i, "Instagram"],
  [/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i, "Facebook"],
  [/WhatsApp/i, "WhatsApp"],
  [/Snapchat/i, "Snapchat"],
  [/LinkedInApp/i, "LinkedIn"],
  [/\bLine\//i, "LINE"],
  [/Twitter|XApp/i, "X"],
  [/musical_ly|BytedanceWebview|TikTok/i, "TikTok"],
];

/** The app whose built-in browser this is ({ app: null } = some other app's
 *  Android WebView), or null in a normal browser. */
export function inAppBrowser(ua = typeof navigator === "undefined" ? "" : navigator.userAgent): { app: string | null } | null {
  for (const [re, name] of IN_APP) if (re.test(ua)) return { app: name };
  if (/Android/i.test(ua) && /; wv\)/.test(ua)) return { app: null };
  return null;
}

/** Android: a link that opens this page in Chrome (falls back to the page). */
export function chromeIntent(url: string) {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}
