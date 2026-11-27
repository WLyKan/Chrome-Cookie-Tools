import { isExcluded, type ExclusionRule } from './network-exclusions';

type Pair = { name: string; value?: string };

export interface NetworkEntry {
  startedDateTime: string;
  time: number;
  _resourceType?: string | null;
  request: {
    method: string;
    url: string;
    headers: Pair[];
    bodySize?: number;
    postData?: { mimeType: string; text?: string; params?: Pair[] };
  };
  response: {
    status: number;
    content: { mimeType: string; size: number; text?: string; encoding?: string };
  };
  getContent?: (done: (body: string | null, encoding: string) => void) => void;
}

const sensitive = /token|password|passwd|secret|authorization|cookie|api[-_]?key|session[-_]?id|credential/i;
const masked = '[已脱敏]';
const limit = 16000;

function cleanUrl(raw: string) {
  try {
    const url = new URL(raw);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)) return url.protocol + '…';
    url.username = '';
    url.password = '';
    url.hash = '';
    for (const key of [...url.searchParams.keys()]) {
      if (sensitive.test(key)) url.searchParams.set(key, masked);
    }
    return url.href;
  } catch {
    return '[地址无法解析]';
  }
}

function cleanBody(body: string, mime: string) {
  if (/urlencoded/i.test(mime)) {
    const form = new URLSearchParams(body);
    for (const key of [...form.keys()]) if (sensitive.test(key)) form.set(key, masked);
    return form.toString();
  }
  try {
    return JSON.stringify(JSON.parse(body), (key, value) => sensitive.test(key) ? masked : value);
  } catch {
    return body.replace(/((?:[\w.-]*(?:token|password|secret|api[-_]?key|authorization|cookie|sessionid)[\w.-]*)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^&\r\n,;]+)/gi, '$1' + masked);
  }
}

function readBody(entry: NetworkEntry): Promise<string | null> {
  const { content } = entry.response;
  function decode(body: string | null, encoding?: string) {
    if (body == null || encoding !== 'base64') return body;
    try {
      return new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0)));
    } catch {
      return null;
    }
  }
  if (content.text != null) return Promise.resolve(decode(content.text, content.encoding));
  return new Promise(resolve => {
    if (!entry.getContent) return resolve(null);
    const timer = setTimeout(() => resolve(null), 2500);
    try {
      entry.getContent((body, encoding) => {
        clearTimeout(timer);
        resolve(decode(body, encoding));
      });
    } catch {
      clearTimeout(timer);
      resolve(null);
    }
  });
}

export async function exportNetwork(entries: NetworkEntry[], all: boolean, since: number, curl: boolean, rules: ExclusionRule[] = []) {
  const selected = entries.filter(entry => Date.parse(entry.startedDateTime) >= since &&
    (all || /^(xhr|fetch)$/i.test(entry._resourceType ?? '')))
    .sort((a, b) => Date.parse(a.startedDateTime) - Date.parse(b.startedDateTime));
  let truncated = 0;
  let missing = 0;
  let remaining = 500000;
  function clip(body: string) {
    const length = Math.min(limit, remaining, body.length);
    remaining -= length;
    if (length === body.length) return body;
    truncated++;
    return body.slice(0, length) + '…[已截断]';
  }
  function unavailable() {
    missing++;
    return '[正文不可用]';
  }
  const records = [];
  let excluded = 0;
  for (const entry of selected) {
    const { request, response } = entry;
    if (isExcluded(request.url, rules)) {
      excluded++;
      continue;
    }
    const url = cleanUrl(request.url);
    const post = request.postData;
    const requestBody = post?.params ? clip(JSON.stringify(post.params.map(({ name, value }) =>
      ({ name, value: sensitive.test(name) ? masked : value })))) :
      post?.text != null && !/multipart|octet-stream/i.test(post.mimeType) ?
        clip(cleanBody(post.text, post.mimeType)) :
        post || (request.bodySize ?? 0) > 0 ? unavailable() : undefined;
    const { mimeType, size } = response.content;
    let responseBody: string;
    if (/^(image|audio|video|font)\/|octet-stream|application\/(pdf|zip|wasm)|woff/i.test(mimeType)) {
      responseBody = '[二进制内容已省略]';
    } else if (request.method === 'HEAD' || [204, 304].includes(response.status)) {
      responseBody = '';
    } else if (remaining <= 0) {
      truncated++;
      responseBody = '[已截断]';
    } else {
      const body = await readBody(entry);
      responseBody = body == null || (body === '' && (size > 0 || !response.status)) ?
        unavailable() : clip(cleanBody(body, mimeType));
    }
    const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
    const args = ['curl', '-X', quote(request.method), '--url', quote(url)];
    if (curl) {
      for (const { name, value } of request.headers) {
        if (/^(accept|content-type)$/i.test(name)) args.push('-H', quote(name + ': ' + value));
      }
      if (requestBody !== undefined) args.push('--data-raw', quote(requestBody));
    }
    records.push({ id: records.length + 1, startedAt: entry.startedDateTime,
      method: request.method, url, requestBody, status: response.status, durationMs: entry.time,
      mimeType, size, responseBody, curl: curl ? args.join(' ') : undefined });
  }
  return { count: records.length, excluded, truncatedBodies: truncated, unavailableBodies: missing, records };
}
