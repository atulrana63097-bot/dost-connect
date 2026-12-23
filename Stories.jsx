import { useEffect, useState } from 'react'
import { supabase as db } from './supabase'

export default function Stories({ me, friends }) {
  const [items, setItems] = useState([])
  const [active, setActive] = useState(null)
  const [error, setError] = useState('')

  async function load() {
    const ids = [me, ...friends.map(f => f.id)]
    const { data, error } = await db.from('stories').select('id,user_id,image_path,created_at,expires_at,profiles(username,full_name)')
      .in('user_id', ids).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })
    if (error) return setError(error.message)
    const rows = await Promise.all((data || []).map(async s => {
      const { data: signed } = await db.storage.from('chat-media').createSignedUrl(s.image_path, 3600)
      return { ...s, url: signed?.signedUrl || '' }
    }))
    setItems(rows.filter(s => s.url))
  }

  useEffect(() => {
    load()
    const channel = db.channel('stories-' + me)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, load)
      .subscribe()
    return () => { db.removeChannel(channel) }
  }, [me, friends.map(f => f.id).join(',')])

  async function addStory(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/jpeg','image/png','image/webp'].includes(file.type)) return setError('Choose a JPG, PNG or WebP photo.')
    if (file.size > 5 * 1024 * 1024) return setError('Story photo must be under 5 MB.')
    setError('Uploading story…')
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${me}/stories/${(crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))}.${ext}`
    const { error: upError } = await db.storage.from('chat-media').upload(path, file, { contentType: file.type, upsert: false })
    if (upError) return setError(upError.message)
    const { error: rowError } = await db.from('stories').insert({ user_id: me, image_path: path })
    if (rowError) return setError(rowError.message)
    setError('')
    load()
  }

  return <>
    <div className="story-strip">
      <label className="story-card">
        <span className="story-add">＋</span>
        <span className="story-name">Your story</span>
        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={addStory} hidden />
      </label>
      {items.map(s => <button className="story-card" key={s.id} onClick={() => setActive(s)}>
        <span className="story-ring"><img src={s.url} alt="" /></span>
        <span className="story-name">{s.user_id === me ? 'Your story' : '@' + (s.profiles?.username || 'friend')}</span>
      </button>)}
    </div>
    {error && <p className="error">{error}</p>}
    {active && <div className="story-viewer" onClick={() => setActive(null)}>
      <img src={active.url} alt="Story" />
      <button onClick={() => setActive(null)}>Close</button>
    </div>}
  </>
}
