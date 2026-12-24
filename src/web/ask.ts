import { t } from "./lang";
import { sportUi } from "./sport";

/**
 * 「确定吗？」 before something that can't be taken back. In the new look it is the app's own
 * card over the dimmed page (Ke Li 2026-12-16: no web-style boxes), in the old look the
 * browser's box as before. Resolves true on 确定; 取消, Esc and a tap outside are all a no.
 */
export function ask(question: string): Promise<boolean> {
  // 管理 is in Rally's look, whichever the browser has (rally.css).
  const rally = document.querySelector(".rl");
  if (!sportUi() && !rally) return Promise.resolve(confirm(question));
  return new Promise((resolve) => {
    const before = document.activeElement as HTMLElement | null;
    const scrim = document.createElement("div");
    scrim.className = "sp-ask-scrim";
    const card = document.createElement("div");
    card.className = "sp-ask";
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");
    const text = document.createElement("p");
    text.id = "sp-ask-text";
    text.textContent = question;
    card.setAttribute("aria-describedby", text.id);
    const row = document.createElement("div");
    row.className = "sp-ask-row";
    const button = (label: string, cls: string, answer: boolean) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = cls;
      b.textContent = label;
      b.addEventListener("click", () => done(answer));
      row.append(b);
      return b;
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      done(false);
    };
    function done(answer: boolean) {
      removeEventListener("keydown", onKey, true);
      scrim.remove();
      before?.focus?.();
      resolve(answer);
    }
    button(t("取消"), "sp-ask-no", false);
    const yes = button(t("确定"), "sp-ask-yes", true);
    scrim.addEventListener("click", (e) => e.target === scrim && done(false));
    addEventListener("keydown", onKey, true);
    card.append(text, row);
    scrim.append(card);
    (rally ?? document.body).append(scrim);
    yes.focus();
  });
}
