// The app's own first page. It has no page of its own to look at (Ke Li 2026-12-25: the app and the
// website stay the same, so that a change is made once): signing in, 群组, 加群 and everything else
// are the website's pages (src/web), which reach the phone's own Apple / Google sheet and its scanner
// through src/web/native.ts. What is left here is what only the app can do before a page of the website
// is open: keep the app's pass from the 总入口 (badminton.llmat.dev, ops/src/app.ts), open Rally's pages
// or a group with a two-minute note that signs the page in as the app's account (native.ts appStart),
// and open the page a notification or a widget asked for. The one thing it draws is 「连不上网」, when
// the website can't be reached. test/appShell.test.ts keeps it that way.
(() => {
  const C = window.APP_CONFIG;
  const P = () => window.Capacitor?.Plugins || {};
  const Prefs = P().Preferences;
  const kept = (key) =>
    Prefs ? Prefs.get({ key: key }).then((r) => r.value) : Promise.resolve(localStorage.getItem(key));
  const MOVED = C.moved || {};
  // What names groups by address: one that moved is read at its new address. Not "app-entered": the phone
  // has not been signed in there yet.
  const NAMES_GROUPS = ["groups", "current", "last-group", "app-looks"];
  const get = (key) =>
    kept(key).then((v) => {
      if (!v || !NAMES_GROUPS.includes(key)) return v;
      if (MOVED[v]) return MOVED[v];
      return Object.keys(MOVED).reduce((s, old) => s.split(`"${old}"`).join(`"${MOVED[old]}"`), v);
    });
  const set = (key, value) =>
    Prefs ? Prefs.set({ key: key, value: value }) : Promise.resolve(localStorage.setItem(key, value));
  const del = (key) => (Prefs ? Prefs.remove({ key: key }) : Promise.resolve(localStorage.removeItem(key)));
  const json = (key, empty) =>
    get(key).then((raw) => {
      try {
        const v = JSON.parse(raw || "null");
        if (v === null || Array.isArray(v) !== Array.isArray(empty)) return empty;
        // Known by its old address and by its new one: once.
        return key === "groups" ? v.filter((g, i) => v.findIndex((o) => o.origin === g.origin) === i) : v;
      } catch (_e) {
        return empty;
      }
    });
  const app = document.getElementById("app");
  const query = new URLSearchParams(location.search);

  // Light or dark as the group open last is shown on this phone (native.ts rememberLook), so that the
  // moment before a page of the website is there is not a flash of the other.
  const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  Promise.all([json("app-looks", {}), get("last-group")])
    .then(([looks, lastGroup]) => looks?.[lastGroup]?.mode)
    .catch(() => null)
    .then((mode) => {
      const isDark = mode === "dark" || (mode !== "light" && !!dark?.matches);
      document.documentElement.dataset.mode = isDark ? "dark" : "light";
    });

  // The pages of the website read the app's settings from here (native.ts appConfig()).
  set("app-config", JSON.stringify({ googleIosClientId: C.googleIosClientId, googleWebClientId: C.googleWebClientId }));

  /* ---- 「连不上网」: the only thing this page draws ---- */

  // In the language last picked on the website (native.ts keeps it as app-lang); before that, and for
  // 跟随系统, the phone's own, as on the website (src/shared/rules.ts systemLang).
  const OFFLINE = {
    "zh-CN": ["连不上网", "请检查网络，然后再试一次。", "再试一次"],
    "zh-TW": ["連不上網路", "請檢查網路，然後再試一次。", "再試一次"],
    en: ["Can't connect", "Check your connection and try again.", "Try again"],
  };
  function offline() {
    let lang = "zh-CN";
    for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language || ""]) {
      const s = tag.toLowerCase();
      if (!s) continue;
      lang = /^zh\b/.test(s) ? (/^zh-(hant|tw|hk|mo)\b/.test(s) ? "zh-TW" : "zh-CN") : "en";
      if (/^(zh|en)\b/.test(s)) break;
    }
    return get("app-lang")
      .catch(() => null)
      .then((picked) => {
        const words = OFFLINE[picked] || OFFLINE[lang];
        document.documentElement.lang = OFFLINE[picked] ? picked : lang;
        const title = document.createElement("h1");
        title.textContent = words[0];
        const text = document.createElement("p");
        text.textContent = words[1];
        const again = document.createElement("button");
        again.type = "button";
        again.textContent = words[2];
        again.onclick = () => location.reload();
        app.replaceChildren(title, text, again);
      });
  }

  /**
   * Leaves for a page of the website. `reached`: the 总入口 has just answered. Otherwise the address is
   * tried first, and when it can't be reached this page says so, in place of a blank one.
   */
  function leave(url, reached) {
    const go = () => {
      location.href = url;
    };
    if (reached) return go();
    return fetch(`${new URL(url).origin}/`, {
      method: "HEAD",
      mode: "no-cors",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    }).then(go, offline);
  }

  /* ---- The 总入口 ---- */

  /** Asks the 总入口; with the app's pass when there is one. Throws { code } when refused. */
  function hub(path, body, pass) {
    return fetch(C.hub + path, {
      method: "POST",
      headers: Object.assign({ "Content-Type": "application/json" }, pass ? { Authorization: `Bearer ${pass}` } : {}),
      body: JSON.stringify(body || {}),
      signal: AbortSignal.timeout(12000),
    }).then((res) =>
      res.json().then((data) => {
        if (!res.ok) throw { code: data?.error || "failed", status: res.status };
        return data;
      }),
    );
  }
  const newNonce = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");

  /* ---- A group's own address ---- */

  // Only the groups' sites (*.llmat.dev); anything else is not a group. `origin` names the group
  // everywhere in the app: its site's address, with /g/<name> on the website of all groups.
  function groupLink(text) {
    try {
      const u = new URL(String(text).trim());
      if (u.protocol !== "https:" || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.llmat\.dev$/.test(u.hostname)) return null;
      // On the website of all groups (the 总入口's address) a group is all that is below /g/<its name>.
      const at = /^\/g\/([a-z0-9-]{1,40})(?=\/|$)/.exec(u.pathname);
      if (at) return { origin: u.origin + at[0], path: u.pathname.slice(at[0].length) || "/", name: at[1] };
      // The 总入口 itself is not a group.
      if (u.hostname === new URL(C.hub).hostname) return null;
      return { origin: MOVED[u.origin] || u.origin, path: u.pathname, name: u.hostname.split(".")[0] };
    } catch (_e) {
      return null;
    }
  }
  const safePath = (p) => (/^\/e\/[\w-]+$/.test(p || "") ? p : "/me");

  /** Remembers the group on this phone (its name is set right when its site opens) and as the last one. */
  function remember(group) {
    return json("groups", []).then((mine) => {
      if (!mine.some((g) => g.origin === group.origin))
        mine.push({ origin: group.origin, name: group.name, color: group.color });
      // "last-group" outlives signing out: signing in again goes back to it (if the account is in it).
      return Promise.all([
        set("groups", JSON.stringify(mine)),
        set("current", group.origin),
        set("last-group", group.origin),
      ]);
    });
  }

  /**
   * Opens a group's site. Signed in to the app, the first time (and whenever its page says it is
   * signed out: `again`) with a note from the 总入口 that signs the page in; else as it is.
   */
  function enter(group, path, again) {
    const plain = () => leave(group.origin + safePath(path));
    const nonce = newNonce();
    return Promise.all([get("app-pass"), json("groups", []), json("app-entered", []), remember(group)])
      .then(([pass, mine, entered]) => {
        // Signed in on its own page with another account: left that way.
        const own = mine.some((g) => g.origin === group.origin && g.own);
        if (!pass || own || (!again && entered.includes(group.origin))) return plain();
        return hub("/api/app/enter", { origin: group.origin }, pass).then((r) =>
          Promise.all([
            set("app-entered", JSON.stringify(entered.filter((o) => o !== group.origin).concat(group.origin))),
            appleCode(),
            // The page takes only the note that came with this number (native.ts appStart).
            set("sso-nonce", nonce),
          ]).then(([, code]) =>
            leave(
              `${group.origin}${safePath(path)}#sso=${r.note}&n=${nonce}${code ? `&code=${encodeURIComponent(code)}` : ""}`,
              true,
            ),
          ),
        );
      })
      .catch(plain);
  }

  /**
   * Rally's own pages (群组, 活动, 我的, 管理; `page`: 加群) on the website of all groups, signed in as the
   * app's account with a note as a group is (Ke Li 2026-12-24: the same pages as on the web). Rejects
   * when the 总入口 can't be reached or refuses the pass.
   */
  function rally(pass, page) {
    const nonce = newNonce();
    return hub("/api/app/enter", { origin: `${C.hub}/g/any` }, pass).then((r) =>
      Promise.all([appleCode(), set("sso-nonce", nonce), del("current")]).then(([code]) =>
        leave(
          `${C.hub}/groups${page || ""}#sso=${r.note}&n=${nonce}${code ? `&code=${encodeURIComponent(code)}` : ""}`,
          true,
        ),
      ),
    );
  }

  /** Apple's one-time code from the sign-in just now (the first page opened trades it for the token
   * that deleting the account revokes): good for five minutes, used once. */
  function appleCode() {
    return json("apple-code", {}).then((c) => {
      if (!c.code) return null;
      return del("apple-code").then(() => (Date.now() - c.at < 4 * 60000 ? c.code : null));
    });
  }

  /* ---- Signing the app out (signing in is the website's page: native.ts appAccountSignIn) ---- */

  /** Signs the app out: each group's page signs itself out when next opened (native.ts appStart). */
  function signOut() {
    return get("app-pass")
      .then((pass) => revoke(pass))
      .then(() => forgetSignIn());
  }

  /** Tells the 总入口 this sign-in is over, so its pass is refused from now on even if it was copied.
   * Not reached (offline, 总入口 down): kept to send the next time the app starts. */
  function revoke(pass) {
    if (!pass) return Promise.resolve();
    return hub("/api/app/signout", {}, pass)
      .then(() => del("app-pass-revoke"))
      .catch(() => set("app-pass-revoke", pass));
  }

  function forgetSignIn() {
    return Promise.all([json("groups", []), json("app-entered", []), json("app-out", [])])
      .then(([mine, entered, out]) => {
        const all = new Set(
          out.concat(
            entered,
            mine.map((g) => g.origin),
          ),
        );
        return set("app-out", JSON.stringify([...all]));
      })
      .then(() =>
        Promise.all(
          ["app-pass", "app-account", "app-entered", "app-groups-cache", "groups", "current", "apple-code"].map(del),
        ),
      );
  }

  /* ---- Where to ---- */

  /**
   * `auto`: the group that was open last, if this phone knows it or the account is in it. Nothing asks
   * for that now: the app opens on Rally's pages (Ke Li 2026-12-26), signed in on 活动 (`page`: another
   * of its pages); not signed in, on the website's page for signing in.
   */
  function home(auto, page) {
    const signIn = () => leave(`${C.hub}/groups`);
    return Promise.all([get("app-pass"), json("groups", []), get("current"), get("last-group")]).then(
      ([pass, mine, current, lastGroup]) => {
        const origin = auto ? current || lastGroup : null;
        const known = origin && mine.find((g) => g.origin === origin);
        if (known) return enter(known);
        if (!pass) return signIn();
        // The pass ran out or was refused: sign in again. Anything else: the website can't be reached.
        const failed = (e) => (e?.status === 401 ? signOut().then(signIn) : offline());
        // Just signed in again: back to the group open before signing out, if the account is in it.
        if (origin)
          return hub("/api/app/groups", {}, pass)
            .then((data) => {
              const g = data.groups.find((o) => o.origin === origin && !o.member?.pending);
              return Promise.all([set("app-pass", data.pass), g ? null : del("last-group")]).then(() =>
                g ? enter(g) : rally(data.pass, page),
              );
            })
            .catch(failed);
        return rally(pass, page).catch(failed);
      },
    );
  }

  // A sign-out made on a page of the website (native.ts appSignOut), or one that couldn't reach the 总入口.
  get("app-pass-revoke")
    .then((pass) => revoke(pass))
    .catch(() => {});

  // A group's page found itself signed out, or a group was picked or its code scanned on Rally's pages
  // (then the address is as the code had it, maybe from before the group moved): there with a note that
  // signs it in.
  const back = groupLink(query.get("enter") || "");
  if (back)
    return enter({ origin: back.origin, name: back.name, color: "#d38a6c" }, query.get("path") || back.path, true);
  // Never a blank page: whatever goes wrong is 「连不上网」, with 再试一次.
  const show = (auto, page) => home(auto, page).catch(offline);
  // A website from before 加群 was its own page there still asks for the app's.
  if (query.has("add")) return show(false, "/join");
  // One of Rally's pages, asked for by a tab on a group's page (the site's AppTabs.tsx); else its first.
  const tab = /^\/(events|boards|me|manage)$/.test(query.get("page") || "") ? query.get("page") : undefined;
  if (query.has("groups")) return show(false, tab);
  // Opened by tapping a notification: its page (any group's).
  let tapped = null;
  const push = P().FirebaseMessaging;
  // addListener may return the handle itself or a promise of it: never let it stop the launcher.
  try {
    Promise.resolve(
      push?.addListener("notificationActionPerformed", (e) => {
        const url = e?.notification?.data?.url;
        if (typeof url !== "string" || !/^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) return;
        // Its 报名 button: the event's page with the sign-up sheet open (the site's native.ts).
        tapped = e?.actionId === "SIGNUP" ? `${url.split("#")[0]}#signup` : url;
      }),
    ).catch(() => {});
  } catch {}
  // Or by tapping a Home Screen widget (the app keeps the page asked for until the launcher is up).
  try {
    Promise.resolve(P().Widget?.pendingUrl?.())
      .then((r) => {
        if (!tapped && typeof r?.url === "string" && /^https:\/\/[\w.-]+\.llmat\.dev\//.test(r.url)) tapped = r.url;
      })
      .catch(() => {});
  } catch {}
  // Else Rally's 活动, every group's (Ke Li 2026-12-26: no group is "entered"; before, the group open last).
  return new Promise((r) => setTimeout(r, 200)).then(() => (tapped ? location.replace(tapped) : show(false)));
})();
