/**
 * What someone not signed in is told Rally is (Ke Li 2026-12-31: 「未登录的落地页过于空白」, mockup A): a
 * block in one's look with a court's lines, one way in, and four things it does, said as people say them
 * (her words: 「没人会把分账精确到分这样的话拿来说」). One list for the two pages that show it: /groups of the
 * web app (pages/rally/Welcome.tsx) and Rally's first page, drawn as text (ops/src/home.ts). The texts are
 * keys of both pages' translations. Every point is something the site does today.
 */
export const WELCOME = {
  title: ["约球、报名、算账", "一个地方搞定"],
  lead: "给羽毛球群用的：发活动、报名、算钱收款、排场地，都在这里。",
  /** `icon` goes inside a 24 × 24 viewBox, drawn as lines. */
  points: [
    {
      icon: '<path d="M9 11l3 3 8-8"/><path d="M20 12v6a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9"/>',
      title: "点一下就报名",
      text: "能带朋友，谁来打球一眼看到",
    },
    {
      icon: '<circle cx="12" cy="12" r="9"/><path d="M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.8 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5M12 6v2M12 16v2"/>',
      title: "打完自动算账",
      text: "每人该付多少，算好了通知你",
    },
    {
      icon: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
      title: "付了就自动记上",
      text: "用 Venmo 付款，群主不用一个个对",
    },
    {
      icon: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M5 12h14M12 3v5M12 16v5M5 8h14M5 16h14"/>',
      title: "现场排场地",
      text: "哪块场几点轮到，手机上就能看",
    },
  ],
  own: "自己的群也想用？登录后在「我的」里申请建群。",
} as const;

/** The court of an event's large card (BoldCourt in CourtLines.tsx), as markup for a page drawn as text. */
export const BOLD_COURT_SVG =
  '<svg class="rs-court" viewBox="0 0 354 300" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><g transform="translate(288 -145) rotate(18) scale(1.7)"><path d="M0 0h122v268H0z" fill="currentColor" fill-opacity="0.09" stroke="none"/><path d="M0 0h122v268H0zM9 0v268M113 0v268M0 15h122M0 253h122M0 94h122M0 174h122M61 0v94M61 174v94"/><path d="M-8 134h138" stroke-width="1.4"/></g></svg>';

/** Google's own mark, for the button that signs in with it. */
export const GOOGLE_G_SVG =
  '<svg class="wl-g" viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.2C12.4 13.7 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.2C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.2z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.2-13.5-10l-7.9 6.2C6.5 42.6 14.6 48 24 48z"/></svg>';
