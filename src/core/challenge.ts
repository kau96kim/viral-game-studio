export interface ChallengePayload {
  g: string;
  s: number;
  c: number;
  r: string;
  n?: string;
}

const B64URL_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64URL_CHARS[(n >> 18) & 63];
    out += B64URL_CHARS[(n >> 12) & 63];
    if (hasB1) out += B64URL_CHARS[(n >> 6) & 63];
    if (hasB2) out += B64URL_CHARS[n & 63];
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9\-_]+$/.test(input)) return null;
  const rev = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64URL_CHARS.length; i++) {
    rev[B64URL_CHARS.charCodeAt(i)] = i;
  }
  const len = input.length;
  const mod = len % 4;
  if (mod === 1) return null;
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = rev[input.charCodeAt(i)];
    const c1 = rev[input.charCodeAt(i + 1)];
    const c2 = i + 2 < len ? rev[input.charCodeAt(i + 2)] : 0;
    const c3 = i + 3 < len ? rev[input.charCodeAt(i + 3)] : 0;
    if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) return null;
    const n = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < outLen) out[outIdx++] = (n >> 16) & 255;
    if (outIdx < outLen && i + 2 < len) out[outIdx++] = (n >> 8) & 255;
    if (outIdx < outLen && i + 3 < len) out[outIdx++] = n & 255;
  }
  return out;
}

function fnv1aHex(str: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function encodeChallengePayload(payload: ChallengePayload): string {
  const clean: ChallengePayload = {
    g: String(payload.g).slice(0, 24),
    s: Math.max(0, Math.floor(payload.s)),
    c: Math.max(0, Math.floor(payload.c)),
    r: String(payload.r).slice(0, 12)
  };
  if (payload.n && payload.n.trim()) {
    clean.n = payload.n.trim().slice(0, 20);
  }
  const json = JSON.stringify(clean);
  const bytes = new TextEncoder().encode(json);
  const b64 = bytesToBase64Url(bytes);
  const chk = fnv1aHex(`vgs1:${b64}`);
  return `v1.${b64}.${chk}`;
}

export function decodeChallengePayload(searchOrToken: string): ChallengePayload | null {
  if (!searchOrToken) return null;
  let token = searchOrToken.trim();
  if (token.includes('c=')) {
    const queryPart = token.includes('?') ? token.split('?').slice(1).join('?') : token;
    const params = new URLSearchParams(queryPart);
    const paramVal = params.get('c');
    if (!paramVal) return null;
    token = paramVal;
  }
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  const [, b64, chk] = parts;
  if (fnv1aHex(`vgs1:${b64}`) !== chk) return null;
  const bytes = base64UrlToBytes(b64);
  if (!bytes) return null;
  try {
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<ChallengePayload>;
    if (
      typeof parsed.g !== 'string' ||
      typeof parsed.s !== 'number' ||
      typeof parsed.c !== 'number' ||
      typeof parsed.r !== 'string'
    ) {
      return null;
    }
    return {
      g: parsed.g,
      s: parsed.s,
      c: parsed.c,
      r: parsed.r,
      ...(typeof parsed.n === 'string' ? { n: parsed.n } : {})
    };
  } catch {
    return null;
  }
}

export function buildChallengeUrl(baseUrl: string, payload: ChallengePayload): string {
  const url = new URL(baseUrl);
  url.searchParams.set('c', encodeChallengePayload(payload));
  return url.toString();
}
