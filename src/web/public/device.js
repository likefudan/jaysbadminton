// 设备信息 (device.html): what this browser is, written out for its owner to copy. Old-style script on
// purpose, so that it runs where the app does not. Nothing is sent anywhere from this page.
// 问题反馈 in 我的 (src/web/Feedback.tsx) loads this file for the same words, window.deviceInfo(): one
// list of what a device says of itself, shown to its owner before they choose to send it.
(function () {
  var tried = function (f) {
    try {
      return String(f());
    } catch (e) {
      return "?";
    }
  };
  var css = function (rule) {
    return tried(function () {
      return !!(window.CSS && CSS.supports && CSS.supports(rule));
    });
  };
  // The website as this page loaded it (the Worker writes it on the page, boot.ts): a page left open
  // keeps its version. The static 设备信息 page has none.
  var web = function () {
    var v = document.documentElement.getAttribute("data-version");
    return v ? ["Web version: " + v] : [];
  };
  // In the Badminton Rally app: which app, and its version once the app has said it. The app answers
  // only if it carries Capacitor's App plugin; one built without it says "version unknown".
  var appVersion = "";
  var cap = window.Capacitor;
  var inApp = tried(function () {
    return !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  });
  var app = function () {
    if (inApp !== "true") return [];
    return [
      "App: " +
        tried(function () {
          return cap.getPlatform();
        }) +
        " " +
        (appVersion || "version unknown"),
    ];
  };
  var lines = function () {
    return web().concat(app(), [
      "User-Agent: " + navigator.userAgent,
      "Screen: " +
        screen.width +
        "x" +
        screen.height +
        " @" +
        (window.devicePixelRatio || 1) +
        ", window " +
        window.innerWidth +
        "x" +
        window.innerHeight,
      "Language: " + (navigator.languages ? navigator.languages.join(", ") : navigator.language),
      "Time zone: " +
        tried(function () {
          return Intl.DateTimeFormat().resolvedOptions().timeZone;
        }),
      "Time: " +
        tried(function () {
          return new Date().toISOString();
        }),
      "Address: " + location.host,
      "Home screen app: " +
        tried(function () {
          return !!(navigator.standalone || matchMedia("(display-mode: standalone)").matches);
        }),
      "Cookies: " +
        navigator.cookieEnabled +
        ", storage: " +
        tried(function () {
          localStorage.setItem("device-test", "1");
          localStorage.removeItem("device-test");
          return true;
        }),
      "Service worker: " + ("serviceWorker" in navigator) + ", push: " + ("PushManager" in window),
      "Script: modules " + ("noModule" in document.createElement("script")),
      "CSS: gap " +
        css("gap: 1px") +
        ", :has " +
        css("selector(:has(a))") +
        ", color-mix " +
        css("color: color-mix(in srgb, red, blue)") +
        ", dvh " +
        css("height: 1dvh"),
    ]);
  };
  // `again` is called once more if the app tells its version after the first answer.
  var waiting = [];
  window.deviceInfo = function (again) {
    if (again && inApp === "true" && !appVersion) waiting.push(again);
    return lines().join("\n");
  };
  try {
    if (inApp === "true" && cap.Plugins && cap.Plugins.App && cap.Plugins.App.getInfo)
      cap.Plugins.App.getInfo().then(
        function (i) {
          appVersion = i.version + " (" + i.build + ")";
          for (var n = 0; n < waiting.length; n++) waiting[n](lines().join("\n"));
          waiting = [];
        },
        function () {},
      );
  } catch (e) {}
  // The rest is the page's own (device.html).
  if (!document.getElementById("info")) return;

  var TEXT = {
    "zh-CN": [
      "设备信息",
      "网站显示不正常时，点「复制」，把下面的内容发给群主。这些内容只在你的手机上显示，网站不会保存。",
      "复制",
      "已复制",
      "请长按上面的文字，自己复制",
      "返回",
    ],
    "zh-TW": [
      "裝置資訊",
      "網站顯示不正常時，點「複製」，把下面的內容傳給群主。這些內容只在你的手機上顯示，網站不會保存。",
      "複製",
      "已複製",
      "請長按上面的文字，自己複製",
      "返回",
    ],
    en: [
      "Device info",
      "If the site looks wrong, tap Copy and send the text below to your group's Owner. It is only shown on your phone; the site doesn't keep it.",
      "Copy",
      "Copied",
      "Press and hold the text above to copy it yourself",
      "Back",
    ],
  };
  var lang = null;
  try {
    lang = /[?&]lang=([\w-]+)/.exec(location.search);
    lang = (lang && lang[1]) || localStorage.getItem("lang");
  } catch (e) {}
  if (!TEXT[lang]) {
    var n = (navigator.language || "").toLowerCase();
    lang = n.indexOf("zh") !== 0 ? "en" : /tw|hk|mo|hant/.test(n) ? "zh-TW" : "zh-CN";
  }
  var t = TEXT[lang];
  var el = function (id) {
    return document.getElementById(id);
  };
  document.documentElement.lang = lang;
  document.title = t[0];
  el("title").textContent = t[0];
  el("note").textContent = t[1];
  el("copy").textContent = t[2];
  el("back").textContent = t[5];

  // Back to the page one came from, when there is one.
  el("back").onclick = function () {
    if (history.length < 2) return true;
    history.back();
    return false;
  };
  var info = el("info");
  info.value = window.deviceInfo(function (more) {
    info.value = more;
  });

  el("copy").onclick = function () {
    var done = function (ok) {
      el("copy").textContent = ok ? t[3] : t[4];
    };
    var old = function () {
      info.focus();
      info.select();
      try {
        info.setSelectionRange(0, info.value.length);
        done(document.execCommand("copy"));
      } catch (e) {
        done(false);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText)
      navigator.clipboard.writeText(info.value).then(function () {
        done(true);
      }, old);
    else old();
  };
})();
