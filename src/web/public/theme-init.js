// Apply the remembered appearance before the first paint (site.ts keeps it up to date).
(function () {
  var d = document.documentElement;
  try {
    // Looks from before these schemes (shared/themes.ts LEGACY_THEMES).
    var old = {
      "minimal-coral": "court-coral",
      "minimal-ocean": "court-blue",
      "minimal-forest": "court-green",
      "minimal-grape": "court-violet",
      "aurora-violet": "court-violet",
      "aurora-sunset": "court-flame",
      "aurora-sea": "court-blue",
      "aurora-mint": "court-teal",
      lagoon: "court-coral",
      ocean: "court-blue",
      grape: "court-violet",
      sunset: "court-coral",
      sakura: "court-flame",
      forest: "court-green",
      graphite: "court-blue",
      "court-berry": "court-flame",
      "court-volt": "court-night",
    };
    // Each group's own on the website of all groups (base.ts).
    var g = /^\/g\/[a-z0-9-]+(?=\/|$)/.exec(location.pathname);
    g = g ? g[0] + ":" : "";
    // One's own pick is the same in every group and in Rally; without one, the group's. An old coral
    // of a group was nobody's pick, so it is today's default (normalizeSiteTheme).
    var mine = localStorage.getItem("my-theme");
    var site = localStorage.getItem(g + "site-theme");
    if (site === "minimal-coral" || site === "lagoon" || site === "sunset") site = "";
    var t = mine || site || "court-night";
    t = old[t] || t;
    var p = t.split("-");
    if (p.length === 2) {
      d.setAttribute("data-style", p[0]);
      d.setAttribute("data-accent", p[1]);
    }
  } catch (e) {}
  var m = null;
  try {
    m = localStorage.getItem("my-mode");
  } catch (e) {}
  if (m !== "light" && m !== "dark")
    m = window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  d.setAttribute("data-mode", m);
})();
