// Rally's look (home.ts): the app's 「我的群」 and login (ios-app/www/launcher.css, 运动风) with the
// groups' sites' floating tab bar (src/web/sport.css). Light or dark as the phone is, unless 我的 says.
export const HUB_CSS = `
:root{--bg:#f5f4f1;--surface:#fff;--edge:rgba(0,0,0,.07);--fill-2:#ebeae6;--text:#0c0c0d;--muted:#6d6d73;--inv:#111113;--inv-text:#fff;--ok:#2f9e5b;--bad:#d1453b;--glass:rgba(250,250,252,.62);--glass-edge:0 10px 30px rgba(0,0,0,.14),inset 0 0 0 1px rgba(255,255,255,.5),0 0 0 1px rgba(0,0,0,.06);--acc:#d38a6c;color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-mode="light"]){--bg:#0a0a0b;--surface:#18181a;--edge:rgba(255,255,255,.08);--fill-2:#232326;--text:#fff;--muted:#9c9ca4;--inv:#f4f3f0;--inv-text:#0c0c0d;--ok:#4cd787;--bad:#ff6b61;--glass:rgba(40,40,44,.58);--glass-edge:0 10px 30px rgba(0,0,0,.4),inset 0 0 0 1px rgba(255,255,255,.1);color-scheme:dark}}
:root[data-mode="dark"]{--bg:#0a0a0b;--surface:#18181a;--edge:rgba(255,255,255,.08);--fill-2:#232326;--text:#fff;--muted:#9c9ca4;--inv:#f4f3f0;--inv-text:#0c0c0d;--ok:#4cd787;--bad:#ff6b61;--glass:rgba(40,40,44,.58);--glass-edge:0 10px 30px rgba(0,0,0,.4),inset 0 0 0 1px rgba(255,255,255,.1);color-scheme:dark}
/* Each group in its own colour, as its site's icon; the block of colour lighter at the top left. */
.t-coral{--acc:#d38a6c}.t-ocean{--acc:#6d8fb0}.t-forest{--acc:#6f9a7e}.t-grape{--acc:#9686b8}.t-violet{--acc:#8f7ae0}
:root,.tile,.ev{--fill:linear-gradient(150deg,rgba(255,255,255,.16) 0%,rgba(255,255,255,0) 40%,rgba(40,14,0,.3) 100%),linear-gradient(135deg,color-mix(in srgb,var(--acc) 88%,#fff),color-mix(in srgb,var(--acc) 82%,#000))}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:16px -apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC","Hiragino Sans GB",system-ui,"Segoe UI",Roboto,"Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums;-webkit-text-size-adjust:100%;-webkit-tap-highlight-color:transparent;padding-bottom:env(safe-area-inset-bottom)}
body.has-tabs{padding-bottom:calc(100px + env(safe-area-inset-bottom))}
a{color:inherit;text-decoration:none}
a:active,button:active{opacity:.7}
.scrim{position:fixed;top:0;left:0;right:0;z-index:30;height:env(safe-area-inset-top);background:var(--bg)}
.wrap{max-width:560px;margin:0 auto;padding:calc(env(safe-area-inset-top) + 22px) 16px 24px}
.head h1{margin:6px 4px 16px;font-size:34px;font-weight:800;letter-spacing:-.3px;line-height:1.1}
.empty{padding:22px 18px;border-radius:24px;background:var(--surface);box-shadow:0 0 0 1px var(--edge);color:var(--muted);text-align:center;line-height:1.5}
.empty b{display:block;color:var(--text);margin-bottom:6px}.empty p{margin:0;font-size:14px}
.legal{margin:26px 0 0;text-align:center;color:var(--muted);font-size:13px}.legal a{text-decoration:underline}
.chip{display:inline-flex;align-items:center;gap:5px;height:24px;padding:0 9px;border-radius:12px;background:rgba(255,255,255,.24);font-size:12.5px;font-weight:700;white-space:nowrap}
.chip i{width:6px;height:6px;border-radius:50%;background:#b5f2c8}
.chip i.ok{width:9px;height:5px;margin:-3px 1px 0;border:solid #fff;border-width:0 0 2px 2px;border-radius:0;background:none;transform:rotate(-45deg)}
.chip.owe{background:#fff;color:#9c4f33;font-weight:800}

/* ---- 我的群: tiles ---- */
.empty+.tiles{margin-top:10px}
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.tile{position:relative;display:flex;flex-direction:column;align-items:flex-start;min-width:0;min-height:186px;padding:14px;overflow:hidden;border-radius:26px;background:var(--fill);color:#fff}
.tile .go{display:block;max-width:100%}
.tile .go::after{content:"";position:absolute;inset:0;border-radius:inherit}
.tile .name{display:block;font-size:15px;font-weight:800;line-height:1.25;overflow-wrap:break-word}
.tile .mng{position:relative;z-index:1;height:24px;padding:0 10px;border-radius:12px;background:var(--inv);color:var(--inv-text);font-size:12.5px;font-weight:800;line-height:24px}
.tile .date{margin-top:auto;font-size:34px;font-weight:800;letter-spacing:-1px;line-height:1.05}
.tile small{font-size:13px;font-weight:700;opacity:.92;margin-top:2px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.tile small.who{font-weight:600;opacity:.78}
.tile .chips{display:flex;flex-wrap:wrap;gap:6px;max-width:100%;margin-top:8px}
.tile.quiet,.tile.add{background:var(--surface);color:var(--text);box-shadow:0 0 0 1px var(--edge)}
.tile.quiet .face{display:grid;place-items:center;width:34px;height:34px;margin-bottom:10px;border-radius:50%;background:var(--fill);color:#fff;font-weight:800}
.tile.quiet .later{margin-top:auto;white-space:normal}
.tile.quiet small{color:var(--muted);opacity:1}
.tile .pill{height:24px;padding:0 9px;border-radius:12px;background:var(--fill-2);color:var(--muted);font-size:12.5px;font-weight:700;line-height:24px}
.tile.quiet .chip.owe{background:var(--inv);color:var(--inv-text)}
.testsite{position:fixed;top:calc(env(safe-area-inset-top) + 10px);right:14px;z-index:60;padding:3px 10px;border-radius:999px;background:#8a63d2;color:#fff;font-size:12px;font-weight:700;font-style:normal}
.tile.add{align-items:center;justify-content:center;gap:8px;color:var(--acc);text-align:center;font-size:15px;font-weight:700}
.tile.add .plus{display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:color-mix(in srgb,var(--acc) 16%,transparent);font-size:30px;font-weight:500;line-height:1}
.bill{display:flex;align-items:center;gap:12px;width:100%;margin-top:12px;padding:14px 14px 14px 18px;border-radius:24px;background:var(--inv);color:var(--inv-text)}
.bill .text{flex:1;min-width:0}
.bill b{display:block;font-size:28px;font-weight:800;letter-spacing:-.8px;line-height:1.1}
.bill small{display:block;overflow:hidden;font-size:13px;font-weight:500;opacity:.65;text-overflow:ellipsis;white-space:nowrap}
.bill .pay{height:42px;padding:0 18px;border-radius:21px;background:var(--inv-text);color:var(--inv);font-size:15px;font-weight:800;line-height:42px;white-space:nowrap}

/* ---- 活动: one card per event, on its group's colour ---- */
.ev{display:block;margin-bottom:12px;padding:16px 16px 14px;border-radius:26px;background:var(--fill);color:#fff}
.evgrp{display:block;font-size:14px;font-weight:800;opacity:.92}
.evdate{display:block;margin-top:14px;font-size:44px;font-weight:800;letter-spacing:-1.5px;line-height:1}
.evdate small{margin-left:8px;font-size:16px;font-weight:700;letter-spacing:0;opacity:.9}
.evwhat{display:block;margin-top:6px;font-size:16px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.evwhat small{font-size:14px;font-weight:500;opacity:.85}
.evfoot{display:flex;align-items:center;gap:6px;margin-top:12px}
.evfoot .cta{margin-left:auto;height:38px;padding:0 18px;border-radius:19px;background:#fff;color:#111;font-size:15px;font-weight:800;line-height:38px}

/* ---- 我的: the account, then grouped lists as in iOS settings ---- */
.me{display:flex;align-items:center;gap:14px;padding:16px;border-radius:24px;background:var(--surface);box-shadow:0 0 0 1px var(--edge)}
.me .face{flex:none;display:grid;place-items:center;width:52px;height:52px;border-radius:50%;background:var(--fill);color:#fff;font-size:22px;font-weight:800}
.me .who{min-width:0}.me b{display:block;font-size:17px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.me small{color:var(--muted);font-size:13px}
.sect{margin:24px 18px 8px;color:var(--muted);font-size:13px;font-weight:700}
.list{overflow:hidden;border-radius:20px;background:var(--surface);box-shadow:0 0 0 1px var(--edge)}
.list form{margin:0}
.row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;min-height:52px;padding:12px 18px;border:0;border-top:1px solid var(--edge);background:none;color:var(--text);font:inherit;font-size:16px;text-align:left;cursor:pointer}
.list>:first-child .row,.list>.row:first-child{border-top:0}
.row b{display:block;font-weight:600}.row small{display:block;margin-top:2px;color:var(--muted);font-size:13px;line-height:1.4}
.row .tick{flex:none;color:var(--acc)}
.row .chev{flex:none;color:var(--muted);font-size:22px;font-style:normal}
.row .now{display:flex;align-items:center;gap:8px;color:var(--muted)}
.row .do{flex:none;padding:8px 14px;border-radius:16px;background:var(--inv);color:var(--inv-text);font-size:13px;font-weight:800}
summary.row{list-style:none}summary.row::-webkit-details-marker{display:none}
details+details>summary{border-top:1px solid var(--edge)}details:first-child>summary{border-top:0}
details[open]>summary .chev{transform:rotate(90deg)}details>a.row{padding-left:34px;background:color-mix(in srgb,var(--fill-2) 45%,transparent)}
.row.out{justify-content:center;color:var(--bad);font-weight:700}

/* ---- The tab bar: a frosted capsule at the bottom, the open tab on Rally's colour ---- */
.tabs{position:fixed;left:50%;bottom:max(10px,calc(env(safe-area-inset-bottom) - 12px));z-index:40;display:flex;gap:0;padding:5px;border-radius:999px;background:var(--glass);-webkit-backdrop-filter:blur(24px) saturate(1.8);backdrop-filter:blur(24px) saturate(1.8);box-shadow:var(--glass-edge);transform:translateX(-50%)}
.tabs a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:82px;height:54px;border-radius:999px;color:color-mix(in srgb,var(--text) 64%,transparent);font-size:10.5px;font-weight:700;-webkit-touch-callout:none;user-select:none}
.tabs a.on{background:var(--fill);color:#fff}
html[lang="en"] .tabs a{width:88px}
.tabs.four a,html[lang="en"] .tabs.four a{position:relative;width:min(74px,23vw)}
.dotn{position:absolute;top:4px;left:50%;min-width:18px;height:18px;margin-left:8px;padding:0 5px;border-radius:9px;background:#d1453b;color:#fff;font-size:11px;font-style:normal;line-height:18px;text-align:center}

/* ---- Before signing in: Rally on its colour, as the app's login ---- */
main.login{display:flex;flex-direction:column;min-height:100vh;min-height:100dvh}
.hero{padding:calc(env(safe-area-inset-top) + 13vh) 28px 36px;border-radius:0 0 44px 44px;background:var(--fill);color:#fff}
.hero .mark{display:grid;place-items:center;width:84px;height:84px;border-radius:22px;background:rgba(255,255,255,.2);box-shadow:0 10px 30px rgba(0,0,0,.18)}
.hero .mark svg{width:56px;height:56px}
.hero h1{margin:24px 0 8px;font-size:40px;font-weight:800;letter-spacing:-.8px}
.hero p{margin:0;font-size:18px;font-weight:600;line-height:1.45;opacity:.92}
.actions{display:grid;gap:12px;width:100%;max-width:560px;margin:auto auto 0;padding:28px 20px 4vh}
.big{display:block;height:56px;border-radius:28px;background:var(--inv);color:var(--inv-text);font-size:17px;font-weight:800;line-height:56px;text-align:center}
.langs{margin:4px 0 0;text-align:center;color:var(--muted);font-size:14px}.langs b{color:var(--text)}
.msg{margin:0;color:#c4532c;font-weight:600;text-align:center;line-height:1.5}
@media (min-width:700px){.tiles{grid-template-columns:1fr 1fr 1fr}.wrap{max-width:720px}}
`;
