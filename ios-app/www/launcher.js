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

  function open(group) {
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
        location.href = `${group.origin}/me`;
      });
  }

  function chooser() {
    app.innerHTML =
      "<h1>选择你的群</h1><p class='sub'>选好后会打开那个群的网站，在里面登录。以后可以随时从右上角切换或添加别的群。</p>";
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
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = "开发版：群列表暂时写在 App 里。正式版改成扫群主给的二维码或打开邀请链接加入。";
    app.appendChild(note);
  }

  if (adding) return chooser();
  // Opened by tapping a notification: its page (any group's), else the last group.
  let tapped = null;
  const push = window.Capacitor?.Plugins?.FirebaseMessaging;
  push
    ?.addListener("notificationActionPerformed", (e) => {
      const url = e?.notification?.data?.url;
      if (typeof url === "string" && /^https:\/\/[\w.-]+\.llmat\.dev\//.test(url)) tapped = url;
    })
    .catch(() => {});
  Promise.all([get("current"), new Promise((r) => setTimeout(r, 200))]).then(([origin]) => {
    if (tapped) return location.replace(tapped);
    const known = C.groups.filter((g) => g.origin === origin)[0];
    if (known) location.replace(`${origin}/me`);
    else chooser();
  });
})();
