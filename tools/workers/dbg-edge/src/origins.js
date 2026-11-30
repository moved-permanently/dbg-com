/** The showcase's brand hosts and their Edge Delivery origins (env.ORIGINS: "host=origin,..."). */

/** The aem.live origin of a brand host, or null. */
export function originFor(host, env) {
  const wanted = String(host || '').toLowerCase();
  const entry = String(env.ORIGINS || '').split(',')
    .map((pair) => pair.split('=').map((s) => s.trim()))
    .find(([h]) => h && h.toLowerCase() === wanted);
  return entry ? entry[1] : null;
}

/** Brand keys of the hosts: deutsche-boerse.* -> dbg, eurex.* -> eurex. */
export function brands(env) {
  return String(env.ORIGINS || '').split(',')
    .map((pair) => pair.split('=').map((s) => s.trim()))
    .filter(([h, o]) => h && o)
    .map(([host, origin]) => ({ brand: host.startsWith('eurex.') ? 'eurex' : 'dbg', host, origin }));
}
