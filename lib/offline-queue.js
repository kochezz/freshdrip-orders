// Browser-side outbox for the field screens: saves and visit logs made with
// no signal wait here (localStorage) and are sent, in order, when the phone
// is back online. Each item carries a client_ref, so the server ignores a
// resend that already arrived.
//
// Item: { id, url, method, body, label, at, note?, blocked?, error?, reply? }
// blocked items (the server refused them) wait for the salesperson to retry
// or discard; everything else is retried automatically.

const KEY = "fd_outbox_v1";
const listeners = new Set();

const read = () => {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; }
};
const write = (items) => {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
  for (const fn of listeners) fn(items);
};

export const outbox = () => read();
export function onOutboxChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function clearOutbox() { write([]); }

export function newRef() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

// Try to send now; if there is no connection, keep it for later.
// Returns { sent: true, status, data } or { queued: true } or { sent: false, status, data } (server said no).
export async function send({ url, method = "POST", body, label }) {
  const pending = read();
  // Keep order: if older items are waiting, queue behind them.
  if (pending.length || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    write([...pending, { id: newRef(), url, method, body, label, at: new Date().toISOString() }]);
    flush();
    return { queued: true };
  }
  try {
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status >= 500 || res.status === 401) throw Object.assign(new Error("retry"), { status: res.status });
    return { sent: res.ok, status: res.status, data };
  } catch (e) {
    write([...read(), { id: newRef(), url, method, body, label, at: new Date().toISOString(), note: e.status === 401 ? "Sign in again to send" : undefined }]);
    return { queued: true };
  }
}

let flushing = null;
// Send waiting items in order. Stops at the first network failure.
// A 4xx answer (e.g. a duplicate warning) stays in the outbox with the
// server's message, so the salesperson can fix or discard it.
export function flush() {
  if (flushing) return flushing;
  flushing = (async () => {
    let sentAny = false;
    try {
      for (const item of read()) {
        if (item.blocked) continue;
        let res, data;
        try {
          res = await fetch(item.url, { method: item.method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(item.body) });
          data = await res.json().catch(() => ({}));
        } catch {
          break; // still offline
        }
        if (res.status === 401) { note(item.id, "Sign in again to send"); break; }
        if (res.status >= 500) break;
        if (res.ok) { remove(item.id); sentAny = true; continue; }
        if (res.status === 404 && pendingCreateFor(item)) continue; // its prospect is still waiting further up
        mark(item.id, data?.error || `Not saved (${res.status})`, data);
      }
    } finally {
      flushing = null;
    }
    return sentAny;
  })();
  return flushing;
}

function remove(id) { write(read().filter((i) => i.id !== id)); }
function mark(id, error, data) { write(read().map((i) => (i.id === id ? { ...i, error, blocked: true, reply: data } : i))); }
function note(id, text) { write(read().map((i) => (i.id === id ? { ...i, note: text } : i))); }
// A visit logged for a prospect added offline waits until that prospect is saved.
function pendingCreateFor(item) {
  const m = /\/api\/staff\/prospects\/([0-9a-f-]{36})\//i.exec(item.url);
  return !!m && read().some((i) => i.blocked && i.body?.client_ref === m[1]);
}
export function discard(id) { remove(id); }
export function retry(id, patchBody) {
  write(read().map((i) => (i.id === id ? { ...i, error: undefined, blocked: false, note: undefined, reply: undefined, body: { ...i.body, ...(patchBody || {}) } } : i)));
  return flush();
}
