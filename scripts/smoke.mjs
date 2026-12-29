// CI helper: after a deploy, check the live site from the outside. Read-only; changes nothing.
// Retries for a minute while the new version reaches every Cloudflare location.
const site = process.env.SITE_ORIGIN ?? "https://jaysbadminton.llmat.dev";

const checks = [
  [
    "home page",
    "/",
    (r, body) => r.status === 200 && body.includes('<div id="app">') && r.headers.get("x-frame-options") === "DENY",
  ],
  ["home page has its link preview", "/", (r, body) => body.includes('property="og:url"')],
  ["icon manifest", "/manifest.webmanifest", (r, body) => r.status === 200 && body.includes("icon-512.png")],
  ["health", "/api/health", (r, body) => r.status === 200 && JSON.parse(body).ok === true],
  ["public home", "/api/public/home", (r, body) => r.status === 200 && Array.isArray(JSON.parse(body).currentEvents)],
  ["admin needs a valid link", "/api/admin/not-a-real-link/members", (r) => r.status === 404],
  ["export needs a valid key", "/export/not-a-real-key/all.json", (r) => r.status === 403],
  [
    "Telegram webhook needs the secret",
    "/api/telegram/webhook",
    (r) => r.status === 403,
    { method: "POST", body: "{}" },
  ],
];

// The website of all groups (sites.json "groups": true) shares its address with the 总入口: its own pages, and
// that the 总入口 still has the rest.
if (process.env.GROUPS_SITE === "true") {
  const page = (r, body) => r.status === 200 && body.includes('<div id="app">');
  const kept = checks.filter(([, path]) =>
    ["/manifest.webmanifest", "/api/health", "/api/telegram/webhook"].includes(path),
  );
  checks.length = 0;
  checks.push(
    ...kept,
    // As the pages ask for it: with a query the route has to match too, or Android can't install the app.
    [
      "icon manifest in a language",
      "/manifest.webmanifest?lang=en",
      (r, body) => r.status === 200 && JSON.parse(body).short_name === "Badminton Rally",
    ],
    ["my groups", "/groups", page],
    ["applying for a group", "/groups/apply", page],
    ["groups need signing in", "/api/groups", (r) => r.status === 401],
    ["no such group", "/g/nobody-here/api/public/site", (r) => r.status === 404],
    ["the 总入口's questions need its signature", "/api/hub/groups", (r) => r.status === 401],
    ["the 总入口's home page", "/", (r, body) => r.status === 200 && !body.includes('<div id="app">')],
    ["the 总入口's key", "/.well-known/jwks.json", (r, body) => r.status === 200 && JSON.parse(body).keys.length === 1],
    ["the app's sign-in", "/api/app/groups", (r) => r.status === 401, { method: "POST", body: "{}" }],
  );
}

let failed = 0;
for (const [name, path, ok, init] of checks) {
  let passed = false;
  let detail = "";
  for (let attempt = 0; attempt < 6 && !passed; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, 10_000));
    try {
      const res = await fetch(site + path, init);
      const body = await res.text();
      passed = ok(res, body);
      detail = `HTTP ${res.status}`;
    } catch (err) {
      detail = err.message;
    }
  }
  console.log(`${passed ? "✓" : "✗"} ${name} (${detail})`);
  if (!passed) failed++;
}
if (failed) {
  console.error(`${failed} smoke check(s) failed against ${site}`);
  process.exit(1);
}
