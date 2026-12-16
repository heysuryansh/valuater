// Vercel version of the proxy: forwards one Gemini request so the API key stays on the server.
// Set GEMINI_API_KEY in the project's environment. ALLOWED_ORIGINS is a comma-separated
// list of other sites that may call this function, such as a GitHub Pages copy.
const GLA = 'https://generativelanguage.googleapis.com';
const PATHS = [/^\/v1beta2?\/interactions$/, /^\/v1beta\/models\/[\w.-]+:generateContent$/];
const MAX_BODY = 4 * 1024 * 1024; // Vercel refuses request bodies over 4.5 MB

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  const own = [process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL].filter(Boolean).map(h => 'https://' + h);
  const allowed = [...own, ...(process.env.ALLOWED_ORIGINS || '').split(',')].map(s => s.trim()).filter(Boolean);
  const ok = allowed.includes(origin);
  if (ok) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Vary', 'Origin');
  }
  const fail = (status, message) => res.status(status).json({ error: { message } });
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return fail(405, 'POST only');
  // Only pages on the list may use the key. A request with no Origin header is refused too.
  if (!ok) return fail(403, 'origin not allowed');
  if (!process.env.GEMINI_API_KEY) return fail(500, 'GEMINI_API_KEY is not set');
  if (Number(req.headers['content-length'] || 0) > MAX_BODY) return fail(413, 'request too large');

  let data = req.body;
  if (typeof data === 'string') { try { data = JSON.parse(data); } catch { data = null; } }
  if (!data || typeof data !== 'object') return fail(400, 'invalid JSON');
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
    res.status(r.status).setHeader('Content-Type', 'application/json');
    return res.send(await r.text());
  } catch {
    return fail(504, 'model took too long, retry with a lighter model');
  } finally {
    clearTimeout(timer);
  }
};
