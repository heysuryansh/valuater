// Forwards one Gemini request so the API key stays on the server.
// Set GEMINI_API_KEY in the host's environment. Optional: ALLOWED_ORIGINS, a
// comma-separated list of other sites that may call this function.
const GLA = 'https://generativelanguage.googleapis.com';
const PATHS = [/^\/v1beta2?\/interactions$/, /^\/v1beta\/models\/[\w.-]+:generateContent$/];
const MAX_BODY = 6 * 1024 * 1024;
const json = (status, body, headers) => ({ statusCode: status, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) });

exports.handler = async event => {
  const origin = event.headers.origin || '';
  const allowed = [process.env.URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')].map(s => (s || '').trim()).filter(Boolean);
  const cors = allowed.includes(origin)
    ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    : {};
  if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers: cors, body: '' };
  if (event.httpMethod !== 'POST') return json(405, { error: { message: 'POST only' } }, cors);
  // A browser on another site sends an Origin header; refuse it unless it is on the list.
  if (origin && !allowed.includes(origin)) return json(403, { error: { message: 'origin not allowed' } });
  if (!process.env.GEMINI_API_KEY) return json(500, { error: { message: 'GEMINI_API_KEY is not set' } }, cors);
  if ((event.body || '').length > MAX_BODY) return json(413, { error: { message: 'request too large' } }, cors);

  let path, body, pass, credential;
  try { ({ path, body, pass, credential } = JSON.parse(event.body)); } catch { return json(400, { error: { message: 'invalid JSON' } }, cors); }
  // Same check as api/gemini.js: a Google sign-in token buys a pass, and every request needs the pass.
  const { newPass, validPass } = await import('../../lib/session.mjs');
  if (credential) {
    try {
      const made = await newPass(credential);
      return made ? json(200, { pass: made }, cors) : json(401, { error: { message: 'sign-in needed' } }, cors);
    } catch { return json(503, { error: { message: 'could not check the sign-in' } }, cors); }
  }
  if (!await validPass(pass)) return json(401, { error: { message: 'sign-in needed' } }, cors);
  if (typeof path !== 'string' || !PATHS.some(p => p.test(path))) return json(400, { error: { message: 'path not allowed' } }, cors);

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000); // Netlify stops a function at 10 s
  try {
    const r = await fetch(GLA + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    return { statusCode: r.status, headers: { 'Content-Type': 'application/json', ...cors }, body: await r.text() };
  } catch {
    return json(504, { error: { message: 'model took too long, retry with a lighter model' } }, cors);
  } finally {
    clearTimeout(timer);
  }
};
