import type { Way } from "../shared/rallyTypes";
import { MAINTAINER_CONTACT } from "../shared/contact";
import { t } from "./lang";

export const WAY_NAMES: Record<Way, string> = { google: "Google", apple: "Apple" };

/**
 * Two accounts that both hold something are never made one by the website (src/worker/logins.ts): said
 * where linking a way in found that, with whom to write to. `groups`: what the other account is in.
 * `bare`: inside a card already.
 */
export function Clash(props: { way: Way; groups: string; bare?: boolean }) {
  const name = WAY_NAMES[props.way];
  return (
    <section class={props.bare ? "ways-clash" : "card ways-clash"} role="alert">
      <h2>{t("这个 {way} 账号已经有自己的资料", { way: name })}</h2>
      <p class="muted">
        {props.groups
          ? t("它已经加入了「{groups}」，你现在的账号也有自己的资料。", { groups: props.groups })
          : t("它已经有建群申请或别的登录方式，你现在的账号也有自己的资料。")}
        {t("两个账号都有资料，网站不会自动合并，以免弄错报名和账单。")}
      </p>
      <a
        class="button secondary block"
        href={`mailto:${MAINTAINER_CONTACT}?subject=${encodeURIComponent(t("Rally约球：合并两个账号"))}`}
      >
        {t("联系网站维护者帮忙合并")}
      </a>
    </section>
  );
}
