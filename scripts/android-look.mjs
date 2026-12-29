// CI helper (.github/workflows/android-web.yml): opens the main pages in the Chrome of an Android
// emulator and checks that an event can really be seen there, signed out and signed in. Asked for by
// Ke Li (2026-12-29) after an Android member could not see the events while every test, all in the
// newest desktop Chromium, passed. The emulators' system images come with the Chrome of their day, so
// the older images show what an outdated phone browser makes of the pages.
//
// It talks to Chrome over its own debugging socket (adb forward → the DevTools protocol) with nothing
// in between: Playwright's Android support needs Chrome 105, and the old ones are the point.
//
// Before it: the site built, `sh scripts/e2e-server.sh` running on :8788 with a fresh database, an
// emulator connected, `adb reverse tcp:8788 tcp:8788`. To try the script without a phone, start any
// Chromium with --remote-debugging-port=9222 and run it with ANDROID_LOOK_NO_ADB=1.
import { execFileSync, execSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";

const SITE = "http://localhost:8788";
const PORT = 9222;
const DEVTOOLS = `http://127.0.0.1:${PORT}`;
const OUT = process.env.ANDROID_LOOK_OUT ?? "android-look";
const CHROME = "com.android.chrome";
const VENUE = "Test Gym";
const noAdb = process.env.ANDROID_LOOK_NO_ADB === "1";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const adb = (...args) => execFileSync("adb", args, { encoding: "utf8" }).trim();

mkdirSync(OUT, { recursive: true });

// ── An Owner, one open event they are on, and their sign-in ─────────────────────────────────────────
async function seed() {
  const json = { "content-type": "application/json" };
  const setup = await fetch(`${SITE}/api/public/admin-setup`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ password: "local-password", username: "Jay", wechatNickname: "Jay" }),
  });
  if (!setup.ok) throw new Error(`setup: ${setup.status} ${await setup.text()}`);
  const cookie = setup.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const token = (await setup.json()).adminLink.split("/").pop();
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
    new Date(Date.now() + 3 * 86400e3),
  );
  const made = await fetch(`${SITE}/api/admin/${token}/events`, {
    method: "POST",
    headers: { ...json, cookie },
    body: JSON.stringify({
      date,
      startTime: "19:00",
      endTime: "21:00",
      location: VENUE,
      address: "1 Main St",
      joinSelf: true,
      noDeadline: true,
      deadlineDays: 0,
      deadlineHours: 0,
    }),
  });
  if (!made.ok) throw new Error(`event: ${made.status} ${await made.text()}`);
  const { code } = await made.json();
  // The local server has no Google client: the sign-in is written straight into its database.
  const session = randomUUID();
  const hash = createHash("sha256").update(session).digest("hex");
  const expires = new Date(Date.now() + 86400e3).toISOString();
  const sql =
    "UPDATE members SET google_sub = 'google-jay', google_email = 'jay@example.com' WHERE is_owner = 1; " +
    `INSERT INTO member_sessions (id_hash, google_sub, email, expires_at) VALUES ('${hash}', 'google-jay', 'jay@example.com', '${expires}')`;
  execSync(`npx wrangler d1 execute DB --local --persist-to .wrangler/e2e --command "${sql}"`, { stdio: "ignore" });
  return { code, session };
}

// ── Chrome on the phone ─────────────────────────────────────────────────────────────────────────────
async function startChrome() {
  if (!noAdb) {
    const version = /versionName=(\S+)/.exec(adb("shell", "dumpsys", "package", CHROME))?.[1] ?? "?";
    const android = adb("shell", "getprop", "ro.build.version.release");
    console.log(`Android ${android}, Chrome ${version}`);
    writeFileSync(`${OUT}/versions.txt`, `Android ${android}\nChrome ${version}\n`);
    // No first-run pages. Chrome only reads this file on a phone where it is the app being debugged.
    adb("shell", "am", "set-debug-app", "--persistent", CHROME);
    adb(
      "shell",
      `echo 'chrome --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line`,
    );
    adb("shell", "am", "force-stop", CHROME);
    adb("shell", "am", "start", "-n", `${CHROME}/com.google.android.apps.chrome.Main`, "-d", "about:blank");
    adb("forward", `tcp:${PORT}`, "localabstract:chrome_devtools_remote");
  }
  for (let i = 0; i < 60; i++) {
    try {
      const v = await (await fetch(`${DEVTOOLS}/json/version`)).json();
      console.log(`Browser: ${v.Browser}`);
      return;
    } catch {
      await sleep(2000);
    }
  }
  throw new Error("Chrome's debugging socket did not answer");
}

/**
 * A new tab and the DevTools protocol to it over a socket of its own. (One socket to the whole browser
 * with a session per tab is tidier, but Chrome 109 on Android closes it without a word.)
 */
async function openTab() {
  // Newer Chromes want PUT here, older ones only know GET.
  let made = await fetch(`${DEVTOOLS}/json/new?about:blank`, { method: "PUT" });
  if (!made.ok) made = await fetch(`${DEVTOOLS}/json/new?about:blank`);
  if (!made.ok) throw new Error(`Chrome would not open a tab: ${made.status} ${await made.text()}`);
  const { id, webSocketDebuggerUrl } = await made.json();
  const ws = new WebSocket(webSocketDebuggerUrl.replace("localhost", "127.0.0.1"));
  let next = 0;
  const waiting = new Map();
  const listeners = [];
  let shut = false;
  await new Promise((ok, fail) => {
    const late = setTimeout(() => fail(new Error("the tab's debugging socket did not open in 20 s")), 20_000);
    ws.onopen = () => {
      clearTimeout(late);
      ok();
    };
    ws.onerror = (e) => fail(new Error(`the tab's debugging socket failed: ${e.message ?? e.type}`));
    ws.onclose = (e) => {
      const gone = new Error(`the tab's debugging socket closed (${e.code} ${e.reason})`);
      fail(gone);
      if (!shut) for (const w of waiting.values()) w.fail(gone);
    };
  });
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && waiting.has(msg.id)) {
      const { ok, fail, method } = waiting.get(msg.id);
      waiting.delete(msg.id);
      msg.error ? fail(new Error(`${method}: ${msg.error.message}`)) : ok(msg.result);
    } else for (const l of listeners) l(msg);
  };
  const send = (method, params = {}) =>
    new Promise((ok, fail) => {
      const id = ++next;
      waiting.set(id, { ok, fail, method });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const close = async () => {
    shut = true;
    ws.close();
    await fetch(`${DEVTOOLS}/json/close/${id}`).catch(() => {});
  };
  return { send, on: (l) => listeners.push(l), close };
}

// What the page is asked: is `text` really on show (drawn, not see-through, nothing lying over it)?
// Written for old browsers: no syntax or method newer than 2017.
const SEEN = `(function (text) {
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  var found = false, why = "the text is not in the page";
  for (var n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue.indexOf(text) < 0) continue;
    found = true;
    var el = n.parentElement, r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) { why = "it has no size"; continue; }
    el.scrollIntoView({ block: "center" });
    r = el.getBoundingClientRect();
    var hidden = false;
    for (var a = el; a; a = a.parentElement) {
      var s = getComputedStyle(a);
      if (s.display === "none" || s.visibility === "hidden" || parseFloat(s.opacity) < 0.1) { hidden = true; why = "it is hidden (" + (a.className || a.tagName) + ")"; break; }
    }
    if (hidden) continue;
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!top || !(top === el || el.contains(top) || top.contains(el))) { why = "something lies over it (" + (top && (top.className || top.tagName)) + ")"; continue; }
    var c = getComputedStyle(el).color;
    if (/rgba\\(.*, 0\\)$/.test(c) || c === "transparent") { why = "its letters are see-through"; continue; }
    return "";
  }
  return why;
})`;

async function main() {
  const { code, session } = await seed();
  await startChrome();
  const failures = [];
  const fail = (step, what) => {
    failures.push(`${step}: ${what}`);
    console.log(`  ✗ ${what}`);
  };

  /** A tab of its own for each visitor, so nothing of the one before is left. */
  async function visitor(name, signedIn) {
    const cdp = await openTab();
    const tab = cdp.send;
    const thrown = [];
    cdp.on((msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        const d = msg.params.exceptionDetails;
        thrown.push(`${d.exception?.description ?? d.text} (${d.url ?? ""}:${d.lineNumber})`);
      }
      if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error")
        console.log(`    [page] ${msg.params.entry.text} ${msg.params.entry.url ?? ""}`);
    });
    for (const d of ["Page", "Runtime", "Log", "Network"]) await tab(`${d}.enable`);
    await tab("Network.clearBrowserCookies");
    if (signedIn) await tab("Network.setCookie", { name: "jb_member", value: session, url: SITE });
    // The pictures are for Ke Li to look at: in Chinese, whatever the emulator is set to.
    await tab("Page.addScriptToEvaluateOnNewDocument", {
      source: `try { if (location.origin === "${SITE}") localStorage.setItem("lang", "zh-CN"); } catch (e) {}`,
    });
    const evaluate = async (expression) => {
      const r = await tab("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };

    /** Opens `path` and waits until `text` is on show (or a quarter of a minute has gone by). */
    async function open(path, text) {
      const step = `${name} ${path}`;
      console.log(step);
      thrown.length = 0;
      await tab("Page.navigate", { url: SITE + path });
      let why = "";
      for (let i = 0; i < 30; i++) {
        await sleep(500);
        try {
          why = await evaluate(
            `document.readyState === "complete" ? ${SEEN}(${JSON.stringify(text)}) : "still loading"`,
          );
        } catch (e) {
          why = String(e.message); // between two pages
        }
        if (!why) break;
      }
      await sleep(500);
      const shot = await tab("Page.captureScreenshot", { format: "png" });
      const file = `${OUT}/${name}${path.replace(/\W+/g, "-").replace(/-$/, "") || "-home"}.png`;
      writeFileSync(file, Buffer.from(shot.data, "base64"));
      // For reading a picture where the artifacts cannot be fetched: the page as a small JPEG in the log.
      if (process.env.ANDROID_LOOK_PRINT === "1") {
        const small = await tab("Page.captureScreenshot", { format: "jpeg", quality: 35 });
        console.log(`    [picture ${file}] ${small.data}`);
      }
      if (why) {
        fail(step, `「${text}」 cannot be seen: ${why}`);
        const body = await evaluate("document.body.innerText.slice(0, 400)").catch(() => "");
        console.log(`    the page says: ${JSON.stringify(body)}`);
      } else console.log(`  ✓ 「${text}」 is on show`);
      for (const t of thrown) fail(step, `the page's script broke: ${t}`);
    }
    return { open, evaluate, close: cdp.close };
  }

  // Signed out: the group's first page with the event on it, and the event's own page.
  const guest = await visitor("signed-out", false);
  await guest.open("/", VENUE);
  await guest.open(`/e/${code}`, VENUE);
  await guest.close();

  // Signed in: 活动 with the event, the event's page, then every tab of the bar at the bottom.
  const member = await visitor("signed-in", true);
  await member.open("/", VENUE);
  const tabs = await member.evaluate(
    `Array.prototype.map.call(document.querySelectorAll("nav a[href]"), function (a) { return [a.getAttribute("href"), a.textContent.trim()]; })`,
  );
  if (tabs.length < 3) fail("signed-in /", `the bar at the bottom has ${tabs.length} tabs, not 活动 · 排行榜 · 我的`);
  await member.open(`/e/${code}`, VENUE);
  for (const [href, label] of tabs) if (href !== "/" && label) await member.open(href, label);
  await member.close();

  finished = true;
  if (failures.length) {
    console.log(`\n${failures.length} thing(s) wrong in this phone's Chrome:\n- ${failures.join("\n- ")}`);
    process.exit(1);
  }
  console.log("\nEvery page showed what it should in this phone's Chrome.");
}

// Never a quiet end: a socket that closes can leave nothing to wait for, and node then stops as if all were well.
let finished = false;
process.on("exit", (code) => {
  if (!finished && code === 0) {
    console.error("The look stopped before it was through.");
    process.exitCode = 1;
  }
});
setTimeout(() => {
  console.error("The look took more than 8 minutes.");
  process.exit(1);
}, 8 * 60_000).unref();

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
