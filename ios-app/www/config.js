// What the iPhone app needs to know that isn't a secret (Ke Li 2026-12-09: fill in once the developer
// account is set up; see README.md). The pages of each group's site read it through the app.
window.APP_CONFIG = {
  // Google Cloud › 凭据 › OAuth 客户端 ID of type iOS (…apps.googleusercontent.com). Empty: no Google sign-in.
  googleIosClientId: "",
  // The website's own OAuth client ID (GOOGLE_CLIENT_ID): Google makes the app's token out to the iOS
  // client, and this one is optional. Leave empty.
  googleWebClientId: "",
  // The groups the app knows for now. Later: join by invite link / QR code instead of a list
  // (groups are not listed publicly), see docs in README.md.
  groups: [
    { origin: "https://jaysbadminton.llmat.dev", name: "Jay's 羽毛球", color: "#d38a6c" },
    { origin: "https://sbbc.llmat.dev", name: "SBBC 羽毛球", color: "#7393b3" },
    { origin: "https://coco.llmat.dev", name: "Coco 羽毛球", color: "#9b86c4" },
    { origin: "https://bewithyou.llmat.dev", name: "Be With You 羽毛球", color: "#7fae8c" },
    { origin: "https://staging.jaysbadminton.llmat.dev", name: "测试网站", color: "#8b6fc0", test: true },
  ],
};
