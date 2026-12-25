// Who may use the shared Gemini key: someone who has signed in with Google.
// Google's own token lasts an hour, so it is checked once and traded for a pass that lasts 30 days.
// A pass is "<expiry>.<signature>". It says nothing about the person, and nothing is stored here.
// Changing GEMINI_API_KEY ends every pass.
const CLIENT_ID = process.env.GOOGLE_CLIENT_ID || '1095184874215-s0opn131es9ugg30c0701s7dqs0jtfce.apps.googleusercontent.com';
const CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
const DAYS = 30;
const text = s => new TextEncoder().encode(s);
const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const json = s => JSON.parse(new TextDecoder().decode(bytes(s)));
const now = () => Math.floor(Date.now() / 1000);

/* True when Google signed this token for this app and it has not expired. Throws if Google's keys cannot be read. */
async function fromGoogle(token) {
  let head, claims, sig;
  const [h, c, s] = String(token).split('.');
  try { head = json(h); claims = json(c); sig = bytes(s); } catch { return false; }
  if (head.alg !== 'RS256' || claims.aud !== CLIENT_ID || !(claims.exp > now())
    || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) return false;
  const r = await fetch(CERTS);
  if (!r.ok) throw new Error('certs ' + r.status);
  const jwk = (await r.json()).keys.find(k => k.kid === head.kid);
  if (!jwk) return false;
  const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ['verify']);
  return crypto.subtle.verify(rsa.name, key, sig, text(h + '.' + c));
}
const secret = () => crypto.subtle.importKey('raw', text(process.env.GEMINI_API_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
const message = exp => text('valuater-pass:' + exp);

/* A new pass for a valid Google token, or null */
export async function newPass(token) {
  if (!await fromGoogle(token)) return null;
  const exp = String(now() + DAYS * 86400);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await secret(), message(exp)));
  return exp + '.' + btoa(String.fromCharCode(...sig));
}
export async function validPass(pass) {
  const [exp, sig] = String(pass).split('.');
  if (!/^\d{10}$/.test(exp) || !(exp > now()) || !sig) return false;
  try { return await crypto.subtle.verify('HMAC', await secret(), bytes(sig), message(exp)); } catch { return false; }
}
