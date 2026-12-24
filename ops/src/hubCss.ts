// What Rally's pages (home.ts) have that a group's pages lack. The look itself is the groups' own
// stylesheet (/api/groups/look.css), so every colour here is one of its variables.
export const HUB_CSS = `
body{margin:0}
.hub-langs{margin:16px 0 0;text-align:center;color:var(--muted);font-size:14px}.hub-langs a{color:inherit}
.app-tabs a{position:relative}
.dotn{position:absolute;top:4px;left:50%;min-width:18px;height:18px;margin-left:8px;padding:0 5px;border-radius:9px;background:var(--danger);color:#fff;font-size:11px;font-style:normal;font-weight:700;line-height:18px;text-align:center}
.section-title{margin:18px 4px 10px}
`;
