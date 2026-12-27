// Szinkron-adapter: privát GitHub-repó data.json fájlja (GitHub REST API, fiókhoz kötött token).
const PATH = 'data.json';
const API = 'https://api.github.com';

function b64encode(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64) {
  const bin = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function gh(cfg, path, opts = {}) {
  return fetch(API + path, {
    cache: 'no-store',
    ...opts,
    headers: { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', ...(opts.headers || {}) },
  });
}
async function ghError(r) {
  let msg = '';
  try { msg = (await r.json()).message || ''; } catch { /* nincs törzs */ }
  if (r.status === 401) return new Error('A GitHub-token érvénytelen vagy lejárt.');
  if (r.status === 403) return new Error('A tokennek nincs írási joga a repóhoz (Contents: Read and write kell).' + (msg ? ` (${msg})` : ''));
  if (r.status === 404) return new Error('A repó nem található, vagy a token nem fér hozzá.');
  return new Error(`GitHub hiba ${r.status}${msg ? ': ' + msg : ''}`);
}

export async function testGithub(cfg) {
  const r = await gh(cfg, `/repos/${cfg.repo}`);
  if (!r.ok) throw await ghError(r);
  const j = await r.json();
  if (!j.private) return { warning: 'Figyelem: ez a repó nyilvános! Az adataidat mindenki láthatja. Állítsd privátra.' };
  return {};
}

export function githubAdapter(cfg) {
  return {
    async read() {
      const r = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`);
      if (r.status === 404) {
        const rr = await gh(cfg, `/repos/${cfg.repo}`);
        if (!rr.ok) throw await ghError(rr);
        return { text: null, ver: null };
      }
      if (!r.ok) throw await ghError(r);
      const j = await r.json();
      let text;
      if (j.content && j.encoding === 'base64') text = b64decode(j.content);
      else {
        // 1 MB fölött a tartalom nem jön a JSON-ban: nyersen kérjük le.
        const raw = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`, { headers: { Accept: 'application/vnd.github.raw+json' } });
        if (!raw.ok) throw await ghError(raw);
        text = await raw.text();
      }
      return { text, ver: j.sha };
    },
    /** false: közben más írt (ütközés) → a motor újraolvas és újra összefésül. */
    async write(text, ver, message) {
      const body = { message, content: b64encode(text) };
      if (ver) body.sha = ver;
      const r = await gh(cfg, `/repos/${cfg.repo}/contents/${PATH}`, {
        method: 'PUT', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
      });
      if (r.status === 409 || r.status === 422) return false;
      if (!r.ok) throw await ghError(r);
      return true;
    },
  };
}
