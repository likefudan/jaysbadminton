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
  // The groups offered before any is added (development); members join theirs by its QR code.
  groups: [
    { origin: "https://jaysbadminton.llmat.dev", name: "Jay's 羽毛球", color: "#d38a6c" },
    { origin: "https://sbbc.llmat.dev", name: "SBBC 羽毛球", color: "#7393b3" },
    { origin: "https://coco.llmat.dev", name: "Coco 羽毛球", color: "#9b86c4" },
    { origin: "https://bewithyou.llmat.dev", name: "Be With You 羽毛球", color: "#7fae8c" },
    { origin: "https://staging.jaysbadminton.llmat.dev", name: "测试网站", color: "#8b6fc0", test: true },
  ],
};
