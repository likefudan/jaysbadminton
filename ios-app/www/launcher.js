// The app's own first page (Ke Li 2026-12-09, 方案 A: sign in to the app once, the first page is
// 「我的群」). The app signs in with the phone's Apple ID or Google account and hands the token to the
// 总入口 (badminton.llmat.dev, ops/src/app.ts) once; from then on it keeps a pass, lists the groups
// that account is in, and opens a group's site with a two-minute note that signs the page in as the
// same account (src/web/native.ts appStart). Each group is still its own website, shown as it is;
// a group whose site doesn't take part, or any group while the 总入口 is down, opens as before and
// is signed in on its own page.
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
  // An app: no pinch zoom (Ke Li 2026-12-16), as on the groups' pages in the app (noZoom.ts).
  for (const name of ["gesturestart", "gesturechange", "gestureend"])
    document.addEventListener(name, (e) => e.preventDefault(), { passive: false });
  const app = document.getElementById("app");
  const query = new URLSearchParams(location.search);
  const onIos = window.Capacitor?.getPlatform?.() !== "android";
  const el = (tag, cls, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* ---- 简体 / 繁體 / English ---- */
  // The language last picked in a group (native.ts keeps it as app-lang); before that, and for
  // 跟随系统, the phone's own, as on the sites (src/shared/rules.ts systemLang): the first Chinese or
  // English one of its languages, English when it has neither.
  let lang = "zh-CN";
  for (const tag of navigator.languages && navigator.languages.length
    ? navigator.languages
    : [navigator.language || ""]) {
    const s = tag.toLowerCase();
    if (!s) continue;
    lang = /^zh\b/.test(s) ? (/^zh-(hant|tw|hk|mo)\b/.test(s) ? "zh-TW" : "zh-CN") : "en";
    if (/^(zh|en)\b/.test(s)) break;
  }
  const langReady = get("app-lang")
    .then((l) => {
      if (l === "zh-CN" || l === "zh-TW" || l === "en") lang = l;
    })
    .catch(() => {})
    .then(() => {
      document.documentElement.lang = lang;
    })
    .then(() => Promise.all([json("app-looks", {}), get("last-group")]))
    .then(([all, lastGroup]) => {
      looks = all && typeof all === "object" ? all : {};
      paint(looks[lastGroup] || null);
    })
    .catch(() => paint(null));

  /* ---- The look: each group in its colours; the page in those of the group open last ---- */
  // Each group's page leaves its colours here as this phone shows them (native.ts rememberLook).
  let looks = {};
  const CORAL = ["#e09b7e", "#b8694a"];
  const hex = (c) => /^#[0-9a-f]{6}$/i.test(c || "");
  // A group never opened on this phone: its own colour, a little lighter and deeper.
  const shade = (c, by) => {
    const n = Number.parseInt(c.slice(1), 16);
    const ch = (v) => Math.round(by > 0 ? v + (255 - v) * by : v * (1 + by));
    const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(ch);
    return `rgb(${rgb.join(",")})`;
  };
  function coloursOf(g) {
    const l = looks[g.origin];
    if (l && l.a && l.b) return [l.a, l.b];
    return hex(g.color) ? [shade(g.color, 0.18), shade(g.color, -0.22)] : CORAL;
  }
  const fill = (c) =>
    `linear-gradient(150deg, rgba(255,255,255,.14) 0%, rgba(255,255,255,0) 40%, rgba(40,14,0,.3) 100%), linear-gradient(135deg, ${c[0]}, ${c[1]})`;
  const dark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  let mode = "auto";
  function paint(look) {
    const root = document.documentElement;
    const c = look && look.a && look.b ? [look.a, look.b] : CORAL;
    root.style.setProperty("--fill", fill(c));
    root.style.setProperty("--acc", (look && look.acc) || "#d38a6c");
    mode = (look && look.mode) || "auto";
    const isDark = mode === "dark" || (mode !== "light" && !!dark?.matches);
    root.dataset.mode = isDark ? "dark" : "light";
  }
  dark?.addEventListener?.("change", () => {
    if (mode === "auto") document.documentElement.dataset.mode = dark.matches ? "dark" : "light";
  });
  // Simplified Chinese → [繁體, English].
  const WORDS = {
    "登录一次，你所有的群都用这个账号": [
      "登入一次，你所有的群都用這個帳號",
      "Sign in once and use this account in all your groups",
    ],
    "登录没有成功，请检查网络后再试一次。": [
      "登入沒有成功，請檢查網路後再試一次。",
      "Sign-in didn't work. Check your connection and try again.",
    ],
    "请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱。": [
      "請在 Apple 登入時選擇分享或隱藏電郵，不要取消電郵。",
      "When signing in with Apple, choose to share or hide your email; don't remove it.",
    ],
    "这个 App 版本还不能这样登录。": [
      "這個 App 版本還不能這樣登入。",
      "This version of the app can't sign in this way yet.",
    ],
    "登录没有完成，可以再试一次。": ["登入沒有完成，可以再試一次。", "Sign-in didn't finish. You can try again."],
    " 通过 Apple 登录": [" 透過 Apple 登入", " Sign in with Apple"],
    "使用 Google 登录": ["使用 Google 登入", "Sign in with Google"],
    "这个 App 版本还不能登录。": ["這個 App 版本還不能登入。", "This version of the app can't sign in yet."],
    "先不登录，直接进群": ["先不登入，直接進群", "Skip sign-in and open a group"],
    "这台设备不能扫码。": ["這台裝置不能掃碼。", "This device can't scan codes."],
    对准群的分享二维码或活动二维码: ["對準群的分享 QR Code 或活動 QR Code", "Point at a group's or an event's QR code"],
    "这不是羽毛球群的二维码。请扫群主或群友分享的群二维码、活动二维码。": [
      "這不是羽毛球群的 QR Code。請掃群主或群友分享的群 QR Code、活動 QR Code。",
      "This isn't a badminton group's QR code. Scan a group or event QR code shared by someone in the group.",
    ],
    "已申请，等群主审核": ["已申請，等群主審核", "Applied, waiting for approval"],
    已报名: ["已報名", "Signed up"],
    未报名: ["未報名", "Not signed up"],
    暂无活动: ["暫無活動", "No events yet"],
    "{name} · 待付款": ["{name} · 待付款", "{name} · to pay"],
    "{n} 个群待付款": ["{n} 個群待付款", "To pay in {n} groups"],
    去付款: ["去付款", "Pay"],
    "现在连不上，显示的是上次的群。": [
      "現在連不上，顯示的是上次的群。",
      "Can't connect right now. These are your groups from last time.",
    ],
    群组: ["群組", "Groups"],
    退出: ["登出", "Sign out"],
    "已登录 {email}，退出登录": ["已登入 {email}，登出", "Signed in as {email}, sign out"],
    "再点一次：退出所有群": ["再點一次：登出所有群", "Tap again to sign out of every group"],
    登录: ["登入", "Sign in"],
    审核中: ["審核中", "Pending"],
    "待付 {amount}": ["待付 {amount}", "{amount} to pay"],
    用另一个账号登录: ["用另一個帳號登入", "Signed in with another account"],
    还没有加入: ["還沒有加入", "Not joined yet"],
    "正在找你加入的群…": ["正在找你加入的群…", "Finding your groups…"],
    "还没有找到你加入的群。点「加群」填群号，或者扫群的二维码申请加入。": [
      "還沒有找到你加入的群。點「加群」填群號，或者掃群的 QR Code 申請加入。",
      "No groups found yet. Tap Join a group to enter its ID or scan its QR code.",
    ],
    加群: ["加群", "Join a group"],
    群号: ["群號", "Group ID"],
    "填群主或群友告诉你的群号。": ["填群主或群友告訴你的群號。", "Enter the group ID someone in the group gave you."],
    查找: ["查找", "Find"],
    扫二维码: ["掃 QR Code", "Scan a QR code"],
    "‹ 群组": ["‹ 群組", "‹ Groups"],
    "没有找到这个群，请检查群号。": ["沒有找到這個群，請檢查群號。", "No group has this ID. Check it and try again."],
    "现在连不上，请稍后再试。": ["現在連不上，請稍後再試。", "Can't connect right now. Try again later."],
    "或者直接选（开发版，正式版只留扫码）：": [
      "或者直接選（開發版，正式版只留掃碼）：",
      "Or pick one (development build only):",
    ],
    测试: ["測試", "Test"],
  };
  const tr = (zh, vars) => {
    const w = WORDS[zh];
    let s = w && lang === "zh-TW" ? w[0] : w && lang === "en" ? w[1] : zh;
    for (const k in vars || {}) s = s.split(`{${k}}`).join(vars[k]);
    return s;
  };
  const WEEKDAYS = {
    "zh-CN": ["周日", "周一", "周二", "周三", "周四", "周五", "周六"],
    "zh-TW": ["週日", "週一", "週二", "週三", "週四", "週五", "週六"],
    en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  };

  // The pages of every group read the app's settings from here (native.ts appConfig()).
  set("app-config", JSON.stringify({ googleIosClientId: C.googleIosClientId, googleWebClientId: C.googleWebClientId }));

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
      if (u.hostname === new URL(C.hub).hostname) return null; // the 总入口, not a group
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
    const plain = () => {
      location.href = group.origin + safePath(path);
    };
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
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
          ]).then(([, code]) => {
            location.href = `${group.origin}${safePath(path)}#sso=${r.note}&n=${nonce}${code ? `&code=${encodeURIComponent(code)}` : ""}`;
          }),
        );
      })
      .catch(plain);
  }

  /**
   * Rally's own pages (我的群, 活动, 我的, 管理) on the website of all groups, signed in as the app's
   * account with a note as a group is (Ke Li 2026-12-24: the same pages as on the web, in place of the
   * tiles this page drew). Rejects when the 总入口 can't be reached or refuses the pass.
   */
  function rally(pass) {
    const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(
      "",
    );
    return hub("/api/app/enter", { origin: `${C.hub}/g/any` }, pass).then((r) =>
      Promise.all([appleCode(), set("sso-nonce", nonce), del("current")]).then(([code]) => {
        location.href = `${C.hub}/groups#sso=${r.note}&n=${nonce}${code ? `&code=${encodeURIComponent(code)}` : ""}`;
      }),
    );
  }

  /** Apple's one-time code from the sign-in just now (the first group opened trades it for the token
   * that deleting the account revokes): good for five minutes, used once. */
  function appleCode() {
    return json("apple-code", {}).then((c) => {
      if (!c.code) return null;
      return del("apple-code").then(() => (Date.now() - c.at < 4 * 60000 ? c.code : null));
    });
  }

  /* ---- Signing the app in and out ---- */

  let initialized = null;
  function socialLogin() {
    const p = P().SocialLogin;
    if (!p) return null;
    initialized ??= Promise.resolve().then(() =>
      p.initialize(
        onIos
          ? Object.assign(
              { apple: {} },
              C.googleIosClientId
                ? {
                    google: Object.assign(
                      { iOSClientId: C.googleIosClientId, mode: "online" },
                      C.googleWebClientId ? { iOSServerClientId: C.googleWebClientId } : {},
                    ),
                  }
                : {},
            )
          : C.googleWebClientId
            ? { google: { webClientId: C.googleWebClientId, mode: "online" } }
            : {},
      ),
    );
    // A failed start is tried again at the next tap.
    initialized.catch(() => {
      initialized = null;
    });
    return p;
  }
  const ways = () => ({
    apple: !!P().SocialLogin && onIos,
    google: !!P().SocialLogin && !!(onIos ? C.googleIosClientId : C.googleWebClientId),
  });

  const SIGN_IN_ERRORS = {
    apple_email_required: "请在 Apple 登录时选择分享或隐藏邮箱，不要取消邮箱。",
    not_enabled: "这个 App 版本还不能这样登录。",
    cancelled: "登录没有完成，可以再试一次。",
  };

  function signIn(provider) {
    const p = socialLogin();
    return (initialized || Promise.reject())
      .then(() =>
        p.login({
          provider: provider,
          // Google: always the account list, so the account for the app is chosen, not assumed.
          options:
            provider === "google" ? { scopes: ["email", "profile"], forcePrompt: true } : { scopes: ["email", "name"] },
        }),
      )
      .catch(() => null)
      .then((out) => {
        const r = out?.result;
        if (!r?.idToken) throw { code: "cancelled" };
        // Apple's code comes as the "access token" unless the plugin's token exchange is on.
        const code = provider === "apple" ? r.authorizationCode || r.accessToken?.token : null;
        return hub("/api/app/signin", { provider: provider, token: r.idToken }).then((data) =>
          Promise.all([
            set("app-pass", data.pass),
            set("app-account", JSON.stringify(data.account)),
            set("app-entered", "[]"),
            code ? set("apple-code", JSON.stringify({ code: code, at: Date.now() })) : del("apple-code"),
          ]),
        );
      });
  }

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
    return Promise.all([json("groups", []), json("app-entered", []), json("app-out", []), json("app-groups-cache", [])])
      .then(([mine, entered, out, cache]) => {
        const all = new Set(
          out.concat(
            entered,
            mine.map((g) => g.origin),
            cache.map((g) => g.origin),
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

  /* ---- The pages ---- */

  function say(text) {
    let p = document.getElementById("msg");
    if (!p) {
      p = el("p", "msg");
      p.id = "msg";
      p.setAttribute("role", "alert");
      app.appendChild(p);
    }
    p.textContent = text;
  }

  function loginPage() {
    app.replaceChildren();
    app.className = "login";
    const hero = el("div", "hero");
    const faces = el("div", "faces");
    // The groups a development build names (config.js); the store build names none and draws no faces.
    const named = C.groups.filter((g) => !g.test).slice(0, 3);
    named.forEach((g) => {
      faces.append(el("span", "", [...g.name][0].toUpperCase()));
    });
    if (named.length) faces.append(el("span", "", "+"));
    const logo = el("img", "logo");
    logo.src = "icon.png";
    logo.alt = "";
    logo.onerror = () => logo.remove();
    hero.append(logo, el("h1", "", "Badminton Rally"), el("p", "sub", tr("登录一次，你所有的群都用这个账号")), faces);
    const actions = el("div", "actions");
    const w = ways();
    const button = (provider, cls, text) => {
      const b = el("button", `big ${cls}`, text);
      b.type = "button";
      b.onclick = () => {
        actions.querySelectorAll("button").forEach((x) => {
          x.disabled = true;
        });
        signIn(provider)
          .then(() => home(true))
          .catch((e) => {
            actions.querySelectorAll("button").forEach((x) => {
              x.disabled = false;
            });
            say(tr(SIGN_IN_ERRORS[e?.code] || "登录没有成功，请检查网络后再试一次。"));
          });
      };
      actions.appendChild(b);
    };
    // Apple first and as large as Google (App Review 4.8).
    if (w.apple) button("apple", "apple", tr(" 通过 Apple 登录"));
    if (w.google) button("google", "google", tr("使用 Google 登录"));
    if (!w.apple && !w.google) actions.appendChild(el("p", "note", tr("这个 App 版本还不能登录。")));
    // Without the app's account everything still works as before: each group signs in on its own page.
    const skip = el("button", "link", tr("先不登录，直接进群"));
    skip.type = "button";
    skip.onclick = () => home(false, true);
    actions.appendChild(skip);
    app.append(hero, actions);
  }

  function scan() {
    const scanner = P().CapacitorBarcodeScanner;
    if (!scanner) return say(tr("这台设备不能扫码。"));
    scanner
      .scanBarcode({
        hint: 0, // QR code
        scanInstructions: tr("对准群的分享二维码或活动二维码"),
        scanButton: false,
        scanText: " ",
        cameraDirection: 1,
        scanOrientation: 3,
      })
      .then((r) => {
        const u = groupLink(r?.ScanResult);
        if (!u) return say(tr("这不是羽毛球群的二维码。请扫群主或群友分享的群二维码、活动二维码。"));
        const known = C.groups.filter((g) => g.origin === u.origin)[0];
        // The name is set right when the site opens (src/web/AppShell.tsx).
        const group = known || { origin: u.origin, name: u.name, color: "#d38a6c" };
        return enter(group, u.path, true);
      })
      .catch(() => {});
  }

  /**
   * 加群 (Ke Li 2026-12-24): the 群号 someone in the group gave, or its QR code. Only the whole 群号
   * finds a group (src/worker/routes/groups.ts); joining is then the group's own page.
   */
  function joinPage() {
    app.replaceChildren();
    app.className = "join";
    const back = el("button", "link back", tr("‹ 群组"));
    back.type = "button";
    back.onclick = () => home(false, true);
    const form = el("form", "card");
    const label = el("label", "", tr("群号"));
    const input = el("input");
    input.name = "group";
    input.autocapitalize = "none";
    input.autocomplete = "off";
    input.spellcheck = false;
    input.setAttribute("autocorrect", "off");
    input.maxLength = 120;
    label.append(input);
    const find = el("button", "big find", tr("查找"));
    find.type = "submit";
    form.append(label, el("p", "sub", tr("填群主或群友告诉你的群号。")), find);
    form.onsubmit = (e) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return;
      find.disabled = true;
      fetch(`${C.hub}/api/groups/find?name=${encodeURIComponent(name)}`, { signal: AbortSignal.timeout(12000) })
        .then((res) =>
          res.json().then((g) => {
            if (!res.ok || !/^[a-z0-9-]{1,40}$/.test(g?.slug || "")) throw { status: res.status };
            return enter(
              { origin: `${C.hub}/g/${g.slug}`, name: String(g.name || g.slug), color: g.color },
              "/me",
              true,
            );
          }),
        )
        .catch((err) => {
          find.disabled = false;
          say(tr(err?.status === 404 ? "没有找到这个群，请检查群号。" : "现在连不上，请稍后再试。"));
        });
    };
    const camera = el("button", "big scan", tr("扫二维码"));
    camera.type = "button";
    camera.onclick = scan;
    app.append(back, el("h1", "", tr("加群")), form, camera);
    input.focus();
  }

  const money = (cents) => `$${(cents / 100).toFixed(2)}`;
  const go = (b, g, path) => {
    b.onclick = () => {
      b.disabled = true;
      enter(g, path);
    };
  };

  /**
   * One group as a tile: in its colours, the date of its next event in big type, 已报名 or not,
   * and what is owed there. A group not joined yet (or waiting for approval) is a plain tile.
   */
  function groupTile(g, sub) {
    const b = el("button", "tile");
    b.type = "button";
    go(b, g);
    const name = el("b", "name", g.name);
    if (g.member?.pending || sub !== undefined) {
      b.classList.add("quiet");
      const face = el("span", "face", [...g.name][0].toUpperCase());
      face.style.background = fill(coloursOf(g));
      b.append(face, name);
      if (g.member?.pending) {
        b.append(el("small", "", tr("已申请，等群主审核")), el("span", "pill", tr("审核中")));
      } else if (sub) b.append(el("small", "", sub));
      return b;
    }
    b.style.background = fill(coloursOf(g));
    b.append(name);
    const cents = g.member?.unpaidCents || 0;
    const n = g.next;
    const chips = el("span", "chips");
    if (n) {
      const d = new Date(`${n.date}T12:00:00`);
      b.append(
        el("span", "date", `${d.getMonth() + 1}/${d.getDate()}`),
        el("small", "", `${WEEKDAYS[lang][d.getDay()]} ${n.startTime || ""}`.trim()),
      );
      chips.append(el("span", "chip", n.signedUp ? `✓ ${tr("已报名")}` : tr("未报名")));
    } else {
      b.append(el("small", "later", tr("暂无活动")));
    }
    if (cents > 0) chips.append(el("span", "chip owe", money(cents)));
    if (chips.children.length) b.append(chips);
    b.setAttribute(
      "aria-label",
      [
        g.name,
        n ? `${n.date} ${n.startTime || ""}` : tr("暂无活动"),
        n?.signedUp ? tr("已报名") : "",
        cents ? tr("待付 {amount}", { amount: money(cents) }) : "",
      ]
        .filter(Boolean)
        .join("，"),
    );
    return b;
  }

  /**
   * 「我的群」: the groups the account is in as the 总入口 finds them (those last seen at once, then
   * afresh), then the groups only this phone knows (scanned and not joined yet, or signed in with
   * another account). `auto`: with a single group, go straight in.
   */
  function home(auto, skipped, tiles) {
    return Promise.all([
      get("app-pass"),
      json("app-account", {}),
      json("app-groups-cache", []),
      json("groups", []),
      get("current"),
      get("last-group"),
    ]).then(([pass, account, cache, mine, current, lastGroup]) => {
      if (!pass && !skipped && !mine.length) return loginPage();
      // Opening the app, or signing in, goes to the group that was open last (Ke Li 2026-12-16), if
      // the account is in it (or this phone knows it); 「我的群 ▾」 on its pages comes back here.
      const last = (list) => {
        const origin = current || lastGroup;
        return (auto && origin && list.find((g) => g.origin === origin && !g.member?.pending)) || null;
      };
      if (last(cache.concat(mine))) return enter(last(cache.concat(mine)));
      const only = (list) => (auto && pass && list.length === 1 && !list[0].member?.pending ? list[0] : null);
      if (only(cache) && !mine.some((g) => g.own)) return enter(only(cache));
      // Signed in: 我的群 is Rally's own page. The tiles below are what is left when it can't be reached,
      // and for a phone that is not signed in.
      if (pass && !tiles)
        return rally(pass).catch((e) => (e?.status === 401 ? signOut().then(loginPage) : home(auto, skipped, true)));
      draw(pass, account, cache, mine, !!pass);
      if (!pass) return null;
      return hub("/api/app/groups", {}, pass)
        .then((data) => {
          const first = data.groups.find((g) => g.member?.name && !g.member.pending);
          return Promise.all([
            set("app-pass", data.pass),
            set("app-account", JSON.stringify(data.account)),
            set("app-groups-cache", JSON.stringify(data.groups)),
            // The name to offer when applying to the next group (native.ts appProfile).
            json("app-profile", {}).then((p) =>
              first && !p.name ? set("app-profile", JSON.stringify({ ...p, name: first.member.name })) : null,
            ),
          ]).then(() => {
            // Just signed in (nothing was known yet): the group open last time, or the only one.
            if (!cache.length && last(data.groups)) return enter(last(data.groups));
            if (!cache.length && only(data.groups) && !mine.length) return enter(data.groups[0]);
            return draw(data.pass, data.account, data.groups, mine, false);
          });
        })
        .catch((e) => {
          // The pass ran out or was refused: sign in again. Anything else: what was last seen stays.
          if (e?.status === 401) return signOut().then(loginPage);
          draw(pass, account, cache, mine, false);
          return say(tr("现在连不上，显示的是上次的群。"));
        });
    });
  }

  function draw(pass, account, groups, mine, loading) {
    app.replaceChildren();
    app.className = "";
    const who = el("button", "account");
    who.type = "button";
    if (pass) {
      // A long address gives way; 退出 always shows.
      who.append(el("span", "mail", account.email || ""), el("span", "", `${account.email ? " · " : ""}${tr("退出")}`));
      who.setAttribute("aria-label", tr("已登录 {email}，退出登录", { email: account.email || "" }));
      who.onclick = () => {
        if (who.dataset.sure) return signOut().then(loginPage);
        who.dataset.sure = "1";
        who.textContent = tr("再点一次：退出所有群");
        return null;
      };
    } else {
      who.textContent = tr("登录");
      who.onclick = loginPage;
    }
    app.append(who, el("h1", "", tr("群组")));

    const tiles = el("div", "tiles");
    const listed = new Set(groups.map((g) => g.origin));
    groups.forEach((g) => {
      tiles.append(groupTile(g));
    });
    const extra = mine.filter((g) => !listed.has(g.origin));
    extra.forEach((g) => {
      tiles.append(groupTile(g, g.own ? tr("用另一个账号登录") : pass ? tr("还没有加入") : ""));
    });
    const add = el("button", "tile add");
    add.type = "button";
    add.append(el("span", "plus", "+"), el("b", "", tr("加群")));
    add.onclick = joinPage;
    if (!groups.length && !extra.length)
      app.append(
        el(
          "p",
          "sub",
          loading ? tr("正在找你加入的群…") : tr("还没有找到你加入的群。点「加群」填群号，或者扫群的二维码申请加入。"),
        ),
      );
    tiles.append(add);
    app.append(tiles);

    // What is owed, all groups together; tapping it opens the (first) group that is owed.
    const owing = groups.filter((g) => !g.member?.pending && (g.member?.unpaidCents || 0) > 0);
    if (owing.length) {
      const total = owing.reduce((s, g) => s + g.member.unpaidCents, 0);
      const bill = el("button", "bill");
      bill.type = "button";
      const text = el("span", "text");
      text.append(
        el("b", "", money(total)),
        el(
          "small",
          "",
          owing.length === 1
            ? tr("{name} · 待付款", { name: owing[0].name })
            : tr("{n} 个群待付款", { n: owing.length }),
        ),
      );
      bill.append(text, el("span", "pay", tr("去付款")));
      go(bill, owing[0], "/");
      app.append(bill);
    }

    // Development builds: the groups by name, as a simulator has no camera. The store build lists none.
    const dev = C.groups.filter((g) => !listed.has(g.origin) && !extra.some((x) => x.origin === g.origin));
    if (dev.length) {
      app.append(el("p", "note", tr("或者直接选（开发版，正式版只留扫码）：")));
      const more = el("div", "tiles");
      dev.forEach((g) => {
        more.append(groupTile(g, g.test ? tr("测试") : ""));
      });
      app.append(more);
    }
  }

  /* ---- Which page ---- */

  // A sign-out made on a group's page (native.ts appSignOut), or one that couldn't reach the 总入口.
  get("app-pass-revoke")
    .then((pass) => revoke(pass))
    .catch(() => {});

  // A group's page found itself signed out: back there with a note that signs it in.
  const back = groupLink(query.get("enter") || "");
  if (back) {
    const known = C.groups.filter((g) => g.origin === back.origin)[0];
    return enter(known || { origin: back.origin, name: back.name, color: "#d38a6c" }, query.get("path"), true);
  }
  // Never a blank page: whatever goes wrong, the groups this phone knows or the sign-in page.
  const show = (auto) => langReady.then(() => home(auto)).catch(() => home(false, true).catch(loginPage));
  // 加群 on Rally's page (src/web/pages/RallyHome.tsx): the 群号 form here, with the phone's scanner.
  if (query.has("add")) return langReady.then(joinPage).catch(() => show(false));
  if (query.has("groups")) return show(false);
  // Opened by tapping a notification: its page (any group's), else the group open last time
  // (「我的群」 when there is none).
  let tapped = null;
  const push = P().FirebaseMessaging;
  // addListener may return the handle itself or a promise of it: never let it stop the launcher.
  try {
    Promise.resolve(
      push?.addListener("notificationActionPerformed", (e) => {
        const url = e?.notification?.data?.url;
        if (typeof url !== "string" || !/^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) return;
        // Its 报名 button: the event's page with the sign-up sheet open (the site's native.ts).
        tapped = e?.actionId === "SIGNUP" ? url.split("#")[0] + "#signup" : url;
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
  return new Promise((r) => setTimeout(r, 200)).then(() => (tapped ? location.replace(tapped) : show(true)));
})();
