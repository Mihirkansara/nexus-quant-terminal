// Session from email sign-in. The server verifies the token on every request; what is kept
// here only decides which screen to show.
const KEY = 'nx-session'
export const API_ROOT = import.meta.env.VITE_API_URL || ''
export const SIGNED_OUT = 'nx-signed-out'
let memory = null // used when the browser refuses storage

export function session() {
  let s = memory
  try { s = JSON.parse(localStorage.getItem(KEY)) ?? memory } catch { /* keep memory */ }
  return s?.token && s.expires * 1000 > Date.now() ? s : null
}
export function saveSession(s) { memory = s; try { localStorage.setItem(KEY, JSON.stringify(s)) } catch { /* lasts until the tab closes */ } }
export function clearSession() { memory = null; try { localStorage.removeItem(KEY) } catch { /* nothing stored */ } }

export function expireSession() {
  if (!session()) return // several requests can fail together; announce it once
  clearSession()
  window.dispatchEvent(new Event(SIGNED_OUT))
}

export const authHeader = () => { const s = session(); return s ? { Authorization: `Bearer ${s.token}` } : {} }

// fetch() for our own API, for the few places that do not use the axios client.
export async function apiFetch(path, init = {}) {
  const r = await fetch(API_ROOT + path, { ...init, headers: { ...init.headers, ...authHeader() } })
  if (r.status === 401) expireSession()
  return r
}

async function post(path, body) {
  let r
  try {
    r = await fetch(`${API_ROOT}/api/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(100000) })
  } catch { throw Object.assign(new Error('The server did not answer. Check your connection and try again.'), { retry: 0 }) }
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw Object.assign(new Error(typeof d.detail === 'string' ? d.detail : 'Something went wrong. Try again.'), { retry: d.retry_after ?? 0 })
  return d
}
export const requestCode = (email) => post('auth/request', { email })
export const verifyCode = (email, code) => post('auth/verify', { email, code })
export const sendMessage = (form) => post('contact', form)
// The free server sleeps when idle; waking it while the person types hides most of the wait.
export const wakeServer = () => { if (API_ROOT) fetch(API_ROOT + '/').catch(() => {}) }
