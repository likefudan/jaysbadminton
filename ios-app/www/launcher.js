// The app's own first page (Ke Li 2026-12-08: one app for all groups). It remembers which groups this
// phone uses and opens the last one; each group is its own website, shown as it is. The pages of a
// group switch between groups with the 「切换群 ▾」 button at the top (src/web/AppShell.tsx), which
// comes back here to add one.
(() => {
  const C = window.APP_CONFIG;
  const Prefs = window.Capacitor?.Plugins?.Preferences;
  const get = (key) =>
    Prefs ? Prefs.get({ key: key }).then((r) => r.value) : Promise.resolve(localStorage.getItem(key));
  const set = (key, value) =>
    Prefs ? Prefs.set({ key: key, value: value }) : Promise.resolve(localStorage.setItem(key, value));
  const app = document.getElementById("app");
  const adding = /[?&]add=1/.test(location.search);

  // The pages of every group read the app's settings from here (native.ts appConfig()).
  set("app-config", JSON.stringify({ googleIosClientId: C.googleIosClientId, googleWebClientId: C.googleWebClientId }));

  // A group's own address from a scanned QR code: its share card (the site or one event, /e/…).
  // Only the groups' sites (*.llmat.dev); anything else is not a group.
  function groupLink(text) {
    try {
      const u = new URL(String(text).trim());
      if (u.protocol !== "https:" || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.llmat\.dev$/.test(u.hostname)) return null;
      if (u.hostname === "badminton.llmat.dev") return null; // the release site, not a group
      return u;
    } catch (_e) {
      return null;
    }
  }

  function scan() {
    const scanner = window.Capacitor?.Plugins?.CapacitorBarcodeScanner;
    if (!scanner) return;
    scanner
      .scanBarcode({
        hint: 0, // QR code
        scanInstructions: "对准群的分享二维码",
        scanButton: false,
        scanText: " ",
        cameraDirection: 1,
        scanOrientation: 3,
      })
      .then((r) => {
        const u = groupLink(r?.ScanResult);
        if (!u) return say("这不是羽毛球群的二维码。请扫群主或群友分享的群二维码、活动二维码。");
        const known = C.groups.filter((g) => g.origin === u.origin)[0];
        // The name is set right when the site opens (src/web/AppShell.tsx).
        const group = known || { origin: u.origin, name: u.hostname.split(".")[0], color: "#d38a6c" };
        return open(group, u.pathname.startsWith("/e/") ? u.pathname : "/me");
      })
      .catch(() => {});
  }

  function say(text) {
    let p = document.getElementById("msg");
    if (!p) {
      p = document.createElement("p");
      p.id = "msg";
      p.className = "msg";
      p.setAttribute("role", "alert");
      app.insertBefore(p, app.children[2] || null);
    }
    p.textContent = text;
  }

  function open(group, path) {
    return get("groups")
      .then((raw) => {
        let mine = [];
        try {
          mine = JSON.parse(raw || "[]");
        } catch (_e) {}
        if (!mine.some((g) => g.origin === group.origin)) mine.push(group);
        return Promise.all([set("groups", JSON.stringify(mine)), set("current", group.origin)]);
      })
      .then(() => {
        location.href = group.origin + (path || "/me");
      });
  }

  function chooser() {
    app.innerHTML =
      "<h1>加入你的群</h1><p class='sub'>扫群主或群友分享的群二维码（活动二维码也可以），就会打开那个群，在里面登录。以后可以随时从右上角切换或添加别的群。</p>";
    const scanButton = document.createElement("button");
    scanButton.type = "button";
    scanButton.className = "scan";
    scanButton.textContent = "扫码加入群";
    scanButton.onclick = scan;
    app.appendChild(scanButton);
    const dev = document.createElement("p");
    dev.className = "note";
    dev.textContent = "或者直接选（开发版，正式版只留扫码）：";
    app.appendChild(dev);
    C.groups.forEach((g) => {
      const b = document.createElement("button");
      b.className = "group";
      b.type = "button";
      b.innerHTML =
        "<span class='dot'></span><b></b>" +
        (g.test ? "<span class='tag'>测试</span>" : "") +
        "<span aria-hidden='true'>›</span>";
      b.querySelector(".dot").style.background = g.color;
      b.querySelector("b").textContent = g.name;
      b.onclick = () => {
        open(g);
      };
      app.appendChild(b);
    });
  }

  if (adding) return chooser();
  // Opened by tapping a notification: its page (any group's), else the last group.
  let tapped = null;
  const push = window.Capacitor?.Plugins?.FirebaseMessaging;
  // addListener may return the handle itself or a promise of it: never let it stop the launcher.
  try {
    Promise.resolve(
      push?.addListener("notificationActionPerformed", (e) => {
        const url = e?.notification?.data?.url;
        if (typeof url === "string" && /^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) tapped = url;
      }),
    ).catch(() => {});
  } catch {}
  Promise.all([get("current"), new Promise((r) => setTimeout(r, 200))]).then(([origin]) => {
    if (tapped) return location.replace(tapped);
    const known = C.groups.filter((g) => g.origin === origin)[0];
    if (known) location.replace(`${origin}/me`);
    else chooser();
  });
})();
