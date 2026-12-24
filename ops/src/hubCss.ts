// What Rally's pages (home.ts) have that a group's pages lack. The look itself is the groups' own
// stylesheet (/api/groups/look.css), so every colour here is one of its variables.
export const HUB_CSS = `
body{margin:0}
.t-coral{--g:#d38a6c}.t-ocean{--g:#6d8fb0}.t-forest{--g:#6f9a7e}.t-grape{--g:#9686b8}.t-violet{--g:#9680d6}
.hub-rows>*+*{margin-top:14px;padding-top:14px;border-top:1px solid var(--line)}
.hub-g,.hub-me{display:flex;align-items:center;gap:12px}
.hub-face{flex:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--g,var(--acc));color:#fff;font-weight:800}
.hub-x{flex:1;min-width:0;position:static}.hub-g{position:relative}
.hub-x strong,.hub-me strong{display:block;overflow-wrap:anywhere}
.hub-x small,.hub-me small{display:block;color:var(--muted);font-size:13px}
.hub-x small b{color:var(--text);font-size:15px}
.hub-go{color:inherit;text-decoration:none}.hub-go::after{content:"";position:absolute;inset:0}
.hub-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
.hub-chip{display:inline-flex;align-items:center;gap:6px;min-height:26px;padding:0 10px;border-radius:999px;background:var(--surface-2);color:var(--text-2);font-size:12.5px;font-weight:600;text-decoration:none}
.hub-chip i{width:7px;height:7px;border-radius:50%;background:var(--faint)}.hub-chip i.ok{background:var(--ok-dot)}.hub-chip i.open{background:var(--warn-dot)}
.hub-chip.owe{background:var(--danger-soft);color:var(--danger)}
.hub-mng{position:relative;z-index:1;background:var(--acc-soft);color:var(--acc-ink)}
.hub-do{flex:none;color:var(--acc-ink);font-weight:700;font-size:14px}
.hub-now{display:inline-flex;align-items:center;gap:6px;color:var(--muted);font-size:14px}
.hub-pick summary{list-style:none;cursor:pointer}.hub-pick summary::-webkit-details-marker{display:none}
.hub-pick[open] .chevron{transform:rotate(90deg)}
.hub-choice{margin-top:12px;padding-left:4px;color:var(--text-2)}.hub-choice[aria-current]{color:var(--text);font-weight:700}
.hub-tick{color:var(--acc-ink)}
.hub-langs{margin:16px 0 0;text-align:center;color:var(--muted);font-size:14px}.hub-langs a{color:inherit}
.hub-ev{display:block;margin-bottom:12px;color:inherit;text-decoration:none}
.hub-grp{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:13px;font-weight:700}
.hub-dot{width:10px;height:10px;border-radius:50%;background:var(--g,var(--acc))}
.hub-date{display:block;margin-top:6px;font-size:28px;font-weight:800;letter-spacing:-.5px}
.hub-date small{margin-left:8px;color:var(--text-2);font-size:14px;font-weight:600;letter-spacing:0}
.hub-what{display:block;margin-top:2px;font-weight:600;overflow-wrap:anywhere}.hub-what small{color:var(--muted);font-weight:500}
.hub-foot{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-top:12px}
.hub-cta{margin-left:auto;min-height:36px;padding:0 18px;font-size:14px}
.app-tabs a{position:relative}
.dotn{position:absolute;top:4px;left:50%;min-width:18px;height:18px;margin-left:8px;padding:0 5px;border-radius:9px;background:var(--danger);color:#fff;font-size:11px;font-style:normal;font-weight:700;line-height:18px;text-align:center}
.section-title{margin:18px 4px 10px}
`;
