// The addresses groups had as websites of their own, which the website of all groups answers too
// (src/worker/groupEnv.ts): a route <host>/* on its Worker, in front of the old website's own. Made and taken away
// by scripts/move-group.mjs; scripts/site-config.mjs keeps them in every release, as a deploy sets all routes anew.
const API = "https://api.cloudflare.com/client/v4";

async function api(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => null);
  if (!body?.success)
    throw new Error(`${init.method ?? "GET"} ${path}: HTTP ${res.status} ${JSON.stringify(body?.errors ?? "")}`);
  return body.result;
}

const zoneOf = (host) => host.split(".").slice(-2).join(".");
async function zoneId(host) {
  const [zone] = await api(`/zones?name=${zoneOf(host)}`);
  if (!zone) throw new Error(`no zone ${zoneOf(host)}`);
  return zone.id;
}

/** The whole-host routes among `routes` that lead to `worker`: its groups' old addresses. */
export const oldAddresses = (routes, worker) =>
  routes.filter((r) => r.script === worker && /^[a-z0-9.-]+\/\*$/.test(r.pattern)).map((r) => r.pattern.slice(0, -2));

/** As they are now, in the zone of `host`. */
export const keptAddresses = async (host, worker) =>
  oldAddresses(await api(`/zones/${await zoneId(host)}/workers/routes`), worker);

/** `host` is answered by `worker` from now on. */
export async function openAddress(host, worker) {
  const id = await zoneId(host);
  const pattern = `${host}/*`;
  const is = (await api(`/zones/${id}/workers/routes`)).find((r) => r.pattern === pattern);
  if (is?.script === worker) return;
  if (is) throw new Error(`${pattern} leads to ${is.script}`);
  await api(`/zones/${id}/workers/routes`, { method: "POST", body: JSON.stringify({ pattern, script: worker }) });
}

/** The old website answers there itself again. */
export async function closeAddress(host, worker) {
  const id = await zoneId(host);
  const is = (await api(`/zones/${id}/workers/routes`)).find((r) => r.pattern === `${host}/*` && r.script === worker);
  if (is) await api(`/zones/${id}/workers/routes/${is.id}`, { method: "DELETE" });
}
