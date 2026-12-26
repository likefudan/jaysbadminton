// What the app (iPhone and Android) needs to know that isn't a secret (Ke Li 2026-12-09: fill in once the developer
// account is set up; see README.md). The pages of each group's site read it through the app.
window.APP_CONFIG = {
  // The 总入口: the app signs in there once for every group (ops/src/app.ts).
  hub: "https://badminton.llmat.dev",
  // Google Cloud › 凭据 › OAuth 客户端 ID of type iOS (…apps.googleusercontent.com). Empty: no Google sign-in.
  googleIosClientId: "468014941494-1pt3rujha7k5vv3o5ukut38hmam8iav5.apps.googleusercontent.com",
  // The website's own OAuth client ID (GOOGLE_CLIENT_ID, …apps.googleusercontent.com; not secret).
  // Android: needed for Google sign-in (the token is made out to it). iPhone: optional.
  googleWebClientId: "",
  // Groups offered by name before any is added. None in the build for the App Store: people join theirs by its
  // 群号 or QR code. A development build may name some, e.g. to open the test site on a simulator (no camera):
  //   { origin: "https://staging.jaysbadminton.llmat.dev", name: "测试网站", color: "#8b6fc0", test: true }
  groups: [],
  // Groups that moved to the website of all groups (scripts/move-group.mjs): a phone that knows one by its old
  // address, or scans its old QR code, goes to the new one.
  moved: {
    "https://jaysbadminton.llmat.dev": "https://badminton.llmat.dev/g/jays",
    "https://coco.llmat.dev": "https://badminton.llmat.dev/g/coco",
    "https://bewithyou.llmat.dev": "https://badminton.llmat.dev/g/bewithyou",
  },
};
