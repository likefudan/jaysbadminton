/**
 * What a QR code scanned on 加群 leads to (Ke Li 2026-12-24): a group's or an event's own page on this
 * website, as an address below it, so the page opens where the scanning was done (the web app on the
 * home screen stays itself). Null: the code is not a group's here.
 */
export function scannedGroup(text: string, origin: string): string | null {
  let u: URL;
  try {
    u = new URL(text.trim());
  } catch {
    return null;
  }
  if (u.origin !== origin) return null;
  const at = /^\/g\/([a-z0-9]+(?:-[a-z0-9]+)*)(\/e\/[\w-]+)?(?:\/|$)/.exec(u.pathname);
  return at ? `/g/${at[1]}${at[2] ?? "/me"}` : null;
}
