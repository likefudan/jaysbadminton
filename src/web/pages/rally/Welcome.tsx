import type { ComponentChildren } from "preact";
import { BoldCourt } from "../../CourtLines";
import { t } from "../../i18n";
import { GOOGLE_G_SVG, WELCOME } from "../../../shared/welcome";

/**
 * Rally before signing in (Ke Li 2026-12-31, mockup A; shared/welcome.ts): the block of an event's large
 * card with what Rally is and the way in, four things it does, how to have a group of one's own, and
 * 隐私政策 and 使用条款, which this page lacked. On a phone it is one screen. Rally's first page is the
 * same, drawn as text (ops/src/home.ts).
 */
export function Welcome(props: {
  /** In place of what Rally is: someone came with an invitation. */
  title?: string;
  lead?: string;
  /** The way in, inside the block. */
  children: ComponentChildren;
}) {
  return (
    <div class="wl">
      <section class="sp-poster rs-hero wl-hero">
        <BoldCourt />
        {props.title ? (
          <h3>{props.title}</h3>
        ) : (
          <h1>
            {t(WELCOME.title[0])}
            <br />
            {t(WELCOME.title[1])}
          </h1>
        )}
        <p>{props.lead ?? t(WELCOME.lead)}</p>
        {props.children}
      </section>
      <ul class="wl-points">
        {WELCOME.points.map((p) => (
          <li key={p.title}>
            <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: p.icon }} />
            <b>{t(p.title)}</b>
            <span>{t(p.text)}</span>
          </li>
        ))}
      </ul>
      <p class="wl-own">{t(WELCOME.own)}</p>
      <footer class="wl-legal">
        <a href="/privacy">{t("隐私政策")}</a>
        <span aria-hidden="true">·</span>
        <a href="/terms">{t("使用条款")}</a>
      </footer>
    </div>
  );
}

/** 用 Google 登录, with Google's mark, at the width of its words. */
export const GoogleSignIn = ({ href }: { href: string }) => (
  <a class="wl-in" href={href} rel="external">
    <span dangerouslySetInnerHTML={{ __html: GOOGLE_G_SVG }} />
    {t("用 Google 登录")}
  </a>
);
