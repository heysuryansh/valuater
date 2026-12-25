// Vercel version of the proxy: forwards one Gemini request so the API key stays on the server.
// Runs on the edge network, close to the visitor and with no cold start.
// A caller first trades a Google sign-in token for a pass ({ credential }), then sends the pass with each request.
// Set GEMINI_API_KEY in the project's environment. ALLOWED_ORIGINS is a comma-separated
// list of other sites that may call this function, such as a GitHub Pages copy.
import { newPass, validPass } from '../lib/session.mjs';
export const config = { runtime: 'edge' };

const GLA = 'https://generativelanguage.googleapis.com';
const PATHS = [/^\/v1beta2?\/interactions$/, /^\/v1beta\/models\/[\w.-]+:generateContent$/];
const MAX_BODY = 4 * 1024 * 1024;

export default async function handler(req) {
  const origin = req.headers.get('origin') || '';
  const own = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL].filter(Boolean).map(h => 'https://' + h);
  const allowed = [...own, ...(process.env.ALLOWED_ORIGINS || '').split(',')].map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  const cors = ok ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400', // the browser remembers the permission (Chrome for up to two hours) instead of asking before every scan
    Vary: 'Origin',
  } : {};
  const fail = (status, message) => new Response(JSON.stringify({ error: { message } }), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return fail(405, 'POST only');
  // Only pages on the list may use the key. A request with no Origin header is refused too.
  if (!ok) return fail(403, 'origin not allowed');
  if (!process.env.GEMINI_API_KEY) return fail(500, 'GEMINI_API_KEY is not set');
  if (Number(req.headers.get('content-length') || 0) > MAX_BODY) return fail(413, 'request too large');

  let data = null;
  try { data = await req.json(); } catch {}
  if (!data || typeof data !== 'object') return fail(400, 'invalid JSON');
  if (data.credential) {
    try {
      const pass = await newPass(data.credential);
      return pass ? new Response(JSON.stringify({ pass }), { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } }) : fail(401, 'sign-in needed');
    } catch { return fail(503, 'could not check the sign-in'); }
  }
  if (!await validPass(data.pass)) return fail(401, 'sign-in needed');
  const { path, body } = data;
  if (typeof path !== 'string' || !PATHS.some(p => p.test(path))) return fail(400, 'path not allowed');

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 22000); // the app gives up at 25 s
  try {
    const r = await fetch(GLA + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const text = await r.text(); // read inside the time limit, so a stalled answer still ends as a 504
    return new Response(text, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  } catch {
    return fail(504, 'model took too long, retry with a lighter model');
  } finally {
    clearTimeout(timer);
  }
}
