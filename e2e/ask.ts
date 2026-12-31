import type { Page } from "@playwright/test";

/** 「确定吗？」 is the site's own card (src/web/ask.ts): answers it, and returns what it asked. */
export async function answer(page: Page, yes = true): Promise<string> {
  const card = page.getByRole("alertdialog");
  const asked = await card.locator("p").innerText();
  await card.getByRole("button", { name: yes ? "确定" : "取消", exact: true }).click();
  return asked;
}

/** Says 确定 to all that is asked on the pages opened from here on; returns what was asked. */
export async function sayYes(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.exposeFunction("wasAsked", (text: string) => asked.push(text));
  await page.addInitScript(() => {
    new MutationObserver(() => {
      const card = document.querySelector(".sp-ask");
      if (!card) return;
      void (window as unknown as { wasAsked(text: string): void }).wasAsked(card.querySelector("p")!.textContent!);
      card.querySelector<HTMLButtonElement>(".sp-ask-yes")!.click();
    }).observe(document, { childList: true, subtree: true });
  });
  return asked;
}
