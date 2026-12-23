import { useState } from 'react'
import { supabase as db } from './supabase'

export default function Auth() {
  const [signup, setSignup] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    const { email, password, username, full_name } = Object.fromEntries(new FormData(e.target))
    setBusy(true); setMsg('')
    try {
      if (!signup) {
        const { error } = await db.auth.signInWithPassword({ email, password })
        if (error) throw error
      } else {
        const name = username.toLowerCase()
        const check = await db.rpc('username_available', { u: name })
        if (check.error) throw check.error
        if (!check.data) throw new Error('That username is taken. Try another.')
        const { data, error } = await db.auth.signUp({ email, password, options: { data: { username: name, full_name } } })
        if (error) throw error
        if (!data.session) setMsg('Check your email to confirm your account, then log in.')
      }
    } catch (err) { setMsg(err.message) }
    setBusy(false)
  }

  return (
    <form className="auth" onSubmit={submit}>
      <h1>WORLD CONNECT</h1>
      <p>Connect with friends. Chat, share and stay close.</p>
      {signup && <>
        <input name="full_name" placeholder="Your name" maxLength="50" required />
        <input name="username" placeholder="Username (letters, numbers, _)" pattern="[A-Za-z0-9_]{3,20}" autoCapitalize="none" required />
      </>}
      <input name="email" type="email" placeholder="Email" required />
      <input name="password" type="password" placeholder="Password (8+ characters)" minLength="8" required />
      <button disabled={busy}>{signup ? 'Sign up' : 'Log in'}</button>
      {msg && <p className="error">{msg}</p>}
      <button type="button" className="ghost" onClick={() => { setSignup(!signup); setMsg('') }}>
        {signup ? 'I already have an account' : 'Create an account'}
      </button>
    </form>
  )
}
