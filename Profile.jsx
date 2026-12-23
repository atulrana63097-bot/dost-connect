import { useState } from 'react'
import { supabase as db } from './supabase'

export function Avatar({ u, online }) {
  return <span className={online ? 'avatar online' : 'avatar'}>
    {u.avatar_url ? <img src={u.avatar_url} alt="" /> : u.username[0].toUpperCase()}
  </span>
}

export default function Profile({ profile, reload }) {
  const [name, setName] = useState(profile.full_name)
  const [msg, setMsg] = useState('')

  async function copyUsername() {
    try {
      await navigator.clipboard.writeText('@' + profile.username)
      setMsg('Username copied!')
    } catch {
      setMsg('Copy not available on this browser. Username: @' + profile.username)
    }
  }

  async function save(changes) {
    const { error } = await db.from('profiles').update(changes).eq('id', profile.id)
    setMsg(error ? error.message : 'Saved')
    if (!error) reload()
  }
  async function upload(e) {
    const file = e.target.files[0]
    if (!file) return
    if (file.size > 2097152) return setMsg('Choose a photo under 2 MB.')
    const path = `${profile.id}/avatar`
    const bucket = db.storage.from('avatars')
    const { error } = await bucket.upload(path, file, { upsert: true, contentType: file.type })
    if (error) return setMsg(error.message)
    save({ avatar_url: bucket.getPublicUrl(path).data.publicUrl + '?v=' + Date.now() })
  }

  return <div className="profile">
    <Avatar u={profile} />
    <b>@{profile.username}</b>
    <button className="ghost" onClick={copyUsername}>Copy username</button>
    <label>Change photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} hidden /></label>
    <input value={name} onChange={e => setName(e.target.value)} maxLength="50" aria-label="Your name" />
    <button onClick={() => save({ full_name: name.trim() })}>Save name</button>
    <button className="ghost" onClick={() => db.auth.signOut()}>Log out</button>
    <p>{msg}</p>
  </div>
}
