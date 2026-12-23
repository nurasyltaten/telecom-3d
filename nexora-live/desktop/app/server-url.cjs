/** The app may only talk to an https server, or to plain http inside a private network. */
const PRIVATE = /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)$/;

function serverOrigin(input) {
  let text = String(input ?? "").trim();
  if (!text) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = (PRIVATE.test(text.split(/[:/]/)[0]) ? "http://" : "https://") + text;
  let url;
  try { url = new URL(text); } catch { return null; }
  if (url.username || url.password || !url.hostname) return null;
  if (url.protocol === "https:" || (url.protocol === "http:" && PRIVATE.test(url.hostname))) return url.origin;
  return null;
}
const sameOrigin = (url, origin) => { try { return new URL(url).origin === origin; } catch { return false; } };

module.exports = { serverOrigin, sameOrigin };
