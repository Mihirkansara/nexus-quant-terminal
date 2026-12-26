import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { sendMessage } from '../lib/auth'

const EMPTY = { name: '', email: '', phone: '', message: '', website: '' }
const TODAY = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })

const problem = (f) => {
  if (!f.name.trim()) return ['name', 'Please add your name.']
  if (!/^[^\s,;<>@]+@[^\s,;<>@]+\.[^\s,;<>@]+$/.test(f.email.trim())) return ['email', 'Please check your email address, so you can get a reply.']
  const digits = f.phone.replace(/\D/g, '').length
  if (!/^\+?[0-9 ().-]+$/.test(f.phone.trim()) || digits < 7 || digits > 15) return ['phone', 'Please add your phone number, including the country code.']
  if (!f.message.trim()) return ['message', 'Please write a message.']
  return null
}

// The contact form, set as a paper cheque that gets stamped once the message is on its way.
export default function ContactNote() {
  const [form, setForm] = useState(EMPTY)
  const [state, setState] = useState('open') // open | busy | sent
  const [err, setErr] = useState(null) // [field, text]
  const done = useRef(null)
  useEffect(() => { if (state === 'sent') done.current?.focus({ preventScroll: true }) }, [state])

  const field = (k) => ({
    id: 'cn-' + k, name: k, value: form[k], required: true, 'aria-invalid': err?.[0] === k, 'aria-describedby': 'cn-note',
    onChange: e => { setForm(f => ({ ...f, [k]: e.target.value })); setErr(null) },
  })

  async function submit(e) {
    e.preventDefault()
    if (state === 'busy') return
    const bad = problem(form)
    if (bad) { setErr(bad); document.getElementById('cn-' + bad[0])?.focus(); return }
    setState('busy'); setErr(null)
    try { await sendMessage(form); setState('sent') } catch (x) { setErr(['', x.message]); setState('open') }
  }

  return (
    <div className="cn">
      <div className="cn-head">
        <div>
          <h2 id="contact-h">Write to us.</h2>
          <p>Questions, ideas, or a desk you wish existed.</p>
        </div>
        <div className="cn-no" aria-hidden="true">Nº 000 031<br />{TODAY}</div>
      </div>

      {state === 'sent' ? (
        <div className="cn-done" role="status" tabIndex={-1} ref={done}>
          <div className="cn-stamp" aria-hidden="true">RECEIVED<small>{TODAY}</small></div>
          <div>
            <p>Thank you, {form.name.trim()}. Your message is on its way, and any reply will go to <b>{form.email.trim()}</b>.</p>
            <button type="button" className="cn-again" onClick={() => { setForm(EMPTY); setState('open') }}>Write another</button>
          </div>
        </div>
      ) : (
        <form className="cn-form" onSubmit={submit} noValidate aria-label="Contact form, all fields required">
          <div className="cn-field"><label htmlFor="cn-name">Your name</label><input {...field('name')} autoComplete="name" maxLength={100} /></div>
          <div className="cn-field"><label htmlFor="cn-email">Your email</label><input {...field('email')} type="email" autoComplete="email" maxLength={300} /></div>
          <div className="cn-field"><label htmlFor="cn-phone">Your phone, with country code</label><input {...field('phone')} type="tel" autoComplete="tel" maxLength={30} /></div>
          <div className="cn-field cn-wide"><label htmlFor="cn-message">Message</label><textarea {...field('message')} rows={3} maxLength={2900} /></div>
          <div className="cn-trap" aria-hidden="true"><label htmlFor="cn-website">Leave this empty</label><input {...field('website')} required={false} tabIndex={-1} autoComplete="off" /></div>
          <div className="cn-foot">
            <p id="cn-note" role={err ? 'alert' : undefined} className={err ? 'cn-err' : undefined}>{err ? err[1] : 'All fields are required. Your details are only used to reply to you.'}</p>
            <button className="cn-send" type="submit" disabled={state === 'busy'}>{state === 'busy' ? 'Sending…' : <>Send message<ArrowRight size={16} aria-hidden="true" /></>}</button>
          </div>
        </form>
      )}
    </div>
  )
}
