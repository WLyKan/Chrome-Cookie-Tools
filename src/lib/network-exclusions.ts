export interface ExclusionRule {
  url: URL;
  protocol: string;
  port: string;
}

function effectivePort(url: URL) {
  return url.port || (url.protocol === 'https:' ? '443' : '80');
}

export function parseExclusions(input: string) {
  const rules = new Map<string, ExclusionRule>();
  const invalid = new Set<string>();
  for (const item of input.split(/\r\n|[\r\n]/)) {
    const raw = item.trim();
    if (!raw) continue;
    const explicit = /^https?:\/\//i.test(raw);
    try {
      const address = explicit ? raw.replace(/^https?:\/\//i, '') : raw;
      const authority = address.split(/[/?#]/, 1)[0];
      if (!authority || /[,，]/.test(authority) || /[\s\\*@]/.test(raw.split(/[?#]/, 1)[0]) ||
          (!explicit && raw.includes('://')) || authority.endsWith(':')) throw new Error();
      const url = new URL(explicit ? raw : 'https://' + raw);
      if (!url.hostname) throw new Error();
      url.hash = '';
      url.pathname = url.pathname.replace(/\/+$/, '') || '/';
      const port = explicit || /:\d+$/.test(authority) ? effectivePort(url) : '';
      const protocol = explicit ? url.protocol : '';
      const pairs = [...url.searchParams].sort();
      const key = JSON.stringify([protocol, url.hostname, port, url.pathname, pairs]);
      rules.set(key, { url, protocol, port });
    } catch {
      invalid.add(raw);
    }
  }
  return { rules: [...rules.values()], invalid: [...invalid] };
}

export function isExcluded(raw: string, rules: ExclusionRule[]) {
  if (!rules.length || !URL.canParse(raw)) return false;
  const target = new URL(raw);
  if (!['http:', 'https:'].includes(target.protocol)) return false;
  return rules.some(({ url, protocol, port }) => {
    if (target.hostname !== url.hostname || (protocol && target.protocol !== protocol) ||
        (port && effectivePort(target) !== port)) return false;
    if (url.pathname !== '/' && target.pathname !== url.pathname &&
        !target.pathname.startsWith(url.pathname + '/')) return false;
    const remaining = new URLSearchParams(target.search);
    for (const name of new Set(url.searchParams.keys())) {
      const values = remaining.getAll(name);
      for (const required of url.searchParams.getAll(name)) {
        const index = values.indexOf(required);
        if (index < 0) return false;
        values.splice(index, 1);
      }
    }
    return true;
  });
}
