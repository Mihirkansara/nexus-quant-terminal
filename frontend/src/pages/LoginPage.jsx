import { useState, useEffect, useRef } from 'react'
import { ArrowLeft, ArrowRight, TriangleAlert } from 'lucide-react'
import { EngravedSeal } from '../components/BookSeal'
import { DESKS } from '../desks'
import { requestCode, verifyCode, saveSession } from '../lib/auth'

const BOOKS = [
  { delta: -0.12, gamma: 0.018, vega: 0.32 },
  { delta: 0.48, gamma: 0.004, vega: 0.7 },
  { delta: -0.36, gamma: -0.028, vega: -0.55 },
  { delta: 0.05, gamma: 0.032, vega: 0.12 },
]

export default function LoginPage({ onLogin, onBack, ended }) {
  const [step, setStep] = useState('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [shake, setShake] = useState(false)
  const [busy, setBusy] = useState(false)
  const [slow, setSlow] = useState(false)
  const [wait, setWait] = useState(0)
  const [book, setBook] = useState(0)
  const codeRef = useRef(null)

  useEffect(() => {
    if (wait <= 0) return
    const id = setTimeout(() => setWait(w => w - 1), 1000)
    return () => clearTimeout(id)
  }, [wait])

  useEffect(() => {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const id = setInterval(() => setBook(b => (b + 1) % BOOKS.length), 3800)
    return () => clearInterval(id)
  }, [])

  // Runs one request at a time and explains a long wait instead of looking stuck.
  async function run(job) {
    if (busy) return
    setBusy(true); setErr('')
    const t = setTimeout(() => setSlow(true), 5000)
    try { await job() } catch (e) {
      setErr(e.message)
      if (e.retry) setWait(e.retry)
      setShake(true); setTimeout(() => setShake(false), 600)
    } finally { clearTimeout(t); setSlow(false); setBusy(false) }
  }

  const send = () => run(async () => {
    const r = await requestCode(email)
    setCode(''); setStep('code'); setWait(r.resend_in)
    codeRef.current?.focus()
  })

  const check = (value) => run(async () => {
    try {
      saveSession(await verifyCode(email, value))
    } catch (e) { setCode(''); codeRef.current?.focus(); throw e }
    onLogin()
  })

  const onCode = (e) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6)
    setCode(digits); setErr('')
    if (digits.length === 6 && code.length < 6) check(digits)
  }
  const onSubmit = (e) => { e.preventDefault(); if (step === 'email') send(); else check(code) }
  const minutes = wait >= 120 ? `${Math.ceil(wait / 60)} min` : `${wait}s`

  return (
    <main className="lg">
      <div className={`lg-note${shake ? ' lg-shake' : ''}`}>
        <section className="lg-face" aria-hidden="true">
          <div className="lp-note-micro lp-note-micro-top">{'NEXUS · DELTA · GAMMA · VEGA · THETA · RHO · VANNA · VOLGA · '.repeat(8)}</div>
          <div className="lg-face-body">
            <EngravedSeal greeks={BOOKS[book]} size={250} />
            <div className="lg-face-title">
              <b>NEXUS</b>
              <span>Options terminal · FX, crypto, metals</span>
            </div>
          </div>
          <div className="lg-serial"><span>Nº {String(DESKS.length).padStart(3, '0')} DESKS</span><span>ACCESS NOTE</span></div>
          <div className="lp-note-micro lp-note-micro-bottom">{'NEXUS · DELTA · GAMMA · VEGA · THETA · RHO · VANNA · VOLGA · '.repeat(8)}</div>
        </section>

        <form className="lg-form" onSubmit={onSubmit} noValidate>
          <button className="lg-back" type="button" onClick={onBack}><ArrowLeft size={14} aria-hidden="true" />Home</button>
          {step === 'email' ? (
            <>
              <h1>Sign in</h1>
              <p>{ended ? 'Your session has ended. Sign in again to continue.' : 'Enter your email and we will send you a 6-digit code. No password needed.'}</p>
              <div className="lg-field">
                <label htmlFor="lg-email">Email</label>
                <input id="lg-email" className="input-field" type="email" autoComplete="email" inputMode="email" autoFocus
                  value={email} onChange={e => { setEmail(e.target.value); setErr('') }} placeholder="you@example.com" />
              </div>
            </>
          ) : (
            <>
              <h1>Check your email</h1>
              <p>If <b>{email.trim()}</b> has access, a 6-digit code is on its way. It expires in 10 minutes. Look in spam too.</p>
              <div className="lg-field">
                <label htmlFor="lg-code">Sign-in code</label>
                <input id="lg-code" ref={codeRef} className="input-field lg-code" autoComplete="one-time-code" inputMode="numeric" autoFocus
                  value={code} onChange={onCode} placeholder="000000" aria-describedby="lg-resend" />
              </div>
            </>
          )}

          {err && <div className="lg-error" role="alert"><TriangleAlert size={15} aria-hidden="true" style={{ flexShrink: 0, marginTop: 1 }} />{err}</div>}

          <button className="btn-primary lg-submit" type="submit" disabled={busy || (step === 'email' ? !email.trim() || wait > 0 : code.length < 6)}>
            {busy ? (step === 'email' ? 'Sending code…' : 'Checking…') : <>{step === 'email' ? (wait > 0 ? `Try again in ${minutes}` : 'Send code') : 'Sign in'}<ArrowRight size={15} aria-hidden="true" /></>}
          </button>
          <p className="lg-slow" role="status">{slow ? 'Waking the server. The first sign-in of the day can take about a minute.' : ''}</p>
          {step === 'code' && (
            <div className="lg-resend" id="lg-resend">
              <button type="button" onClick={send} disabled={busy || wait > 0}>{wait > 0 ? `Resend code in ${minutes}` : 'Resend code'}</button>
              <button type="button" disabled={busy} onClick={() => { setStep('email'); setErr(''); setCode(''); setWait(0) }}>Use a different email</button>
            </div>
          )}
        </form>
      </div>
    </main>
  )
}
