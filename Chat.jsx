import { useEffect, useRef, useState } from 'react'
import { supabase as db } from './supabase'
import { Avatar } from './Profile.jsx'
import CallPanel from './CallPanel.jsx'

const merge = (list, rows) => [...new Map([...list, ...rows].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id)

async function withPhotoUrls(rows) {
  return Promise.all(rows.map(async m => {
    if (!m.attachment_path) return m
    const { data } = await db.storage.from('chat-media').createSignedUrl(m.attachment_path, 3600)
    return { ...m, photoUrl: data?.signedUrl || '' }
  }))
}

export default function Chat({ me, friend, online, close }) {
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [more, setMore] = useState(false)
  const [showCalls, setShowCalls] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const end = useRef()
  const pair = `and(sender_id.eq.${me},receiver_id.eq.${friend.id}),and(sender_id.eq.${friend.id},receiver_id.eq.${me})`

  async function fetchPage(before) {
    let query = db.from('messages').select('*').or(pair).order('id', { ascending: false }).limit(50)
    if (before) query = query.lt('id', before)
    const { data, error } = await query
    if (error) return setError(error.message)
    const prepared = await withPhotoUrls(data)
    setMsgs(l => merge(l, prepared))
    if (before || data.length < 50) setMore(data.length === 50)
    else if (!msgs.length) setMore(true)
  }
  const markRead = () => !document.hidden && db.from('messages').update({ read_at: new Date().toISOString() })
    .eq('sender_id', friend.id).eq('receiver_id', me).is('read_at', null).then(({ error }) => error && setError(error.message))

  useEffect(() => {
    const sync = () => { if (!document.hidden) { fetchPage(); markRead() } }
    const channel = db.channel(`chat-${friend.id}-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, ({ new: m }) => {
        const mine = m.sender_id === me && m.receiver_id === friend.id
        const theirs = m.sender_id === friend.id && m.receiver_id === me
        if (!mine && !theirs) return
        withPhotoUrls([m]).then(rows => setMsgs(l => merge(l, rows)))
        if (theirs && !m.read_at) markRead()
      })
      .subscribe(s => s === 'SUBSCRIBED' && sync())
    sync()
    document.addEventListener('visibilitychange', sync)
    return () => { document.removeEventListener('visibilitychange', sync); db.removeChannel(channel) }
  }, [friend.id])

  const lastId = msgs.at(-1)?.id
  useEffect(() => { end.current?.scrollIntoView() }, [lastId])

  async function send(e) {
    e.preventDefault()
    const body = text.trim()
    if (!body) return
    setText(''); setError('')
    const { data, error } = await db.from('messages').insert({ sender_id: me, receiver_id: friend.id, body }).select().single()
    if (error) { setText(body); setError('Message not sent. ' + error.message) }
    else setMsgs(l => merge(l, [data]))
  }

  async function sendPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return setError('Choose a JPG, PNG or WebP photo.')
    if (file.size > 5 * 1024 * 1024) return setError('Photo must be under 5 MB.')
    setError('Uploading photo…')
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `${me}/chat/${friend.id}/${(crypto.randomUUID ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2))}.${ext}`
    const { error: uploadError } = await db.storage.from('chat-media').upload(path, file, { contentType: file.type, upsert: false })
    if (uploadError) return setError(uploadError.message)
    const { data, error: insertError } = await db.from('messages').insert({ sender_id: me, receiver_id: friend.id, body: '📷 Photo', attachment_path: path, attachment_type: file.type }).select().single()
    if (insertError) return setError(insertError.message)
    const [prepared] = await withPhotoUrls([data])
    setMsgs(l => merge(l, [prepared]))
    setError('')
  }

  return (
    <main>
      <header className="chat-header">
        <button onClick={close} aria-label="Back">←</button>
        <Avatar u={friend} online={online} />
        <div className="who"><b>{friend.full_name || friend.username}</b><small>{online ? 'Online' : 'Offline'}</small></div>
        <div className="chat-header-actions" style={{display:'flex',alignItems:'center',gap:8,marginLeft:'auto',flexShrink:0}}>
          <div className="chat-more-wrap" style={{position:'relative'}}>
            <button type="button" className="chat-more-button" style={{display:'grid',placeItems:'center',width:40,height:40,minWidth:40,padding:0,fontSize:26,background:'#302044',color:'#fff',border:'1px solid #704c91',borderRadius:12}} onClick={() => setMenuOpen(v => !v)} aria-label="More options" aria-expanded={menuOpen}>⋮</button>
            {menuOpen && <div className="chat-more-menu" style={{display:'block',position:'absolute',right:0,top:46,zIndex:9999,width:184,padding:7,background:'#171124',border:'1px solid #704c91',borderRadius:14,boxShadow:'0 12px 32px #000a'}}>
              <button type="button" onClick={() => { setMenuOpen(false); setError('Block option is coming soon.') }}>🚫 <span>Block user</span></button>
              <button type="button" onClick={() => { setMenuOpen(false); setError('Report option is coming soon.') }}>⚑ <span>Report user</span></button>
              <button type="button" onClick={() => { setMenuOpen(false); setError('Clear chat option is coming soon.') }}>⌫ <span>Clear chat</span></button>
            </div>}
          </div>
          <button type="button" className="call-header-button" style={{display:'grid',placeItems:'center',width:40,height:40,minWidth:40,padding:0,borderRadius:12}} onClick={() => setShowCalls(v => !v)} aria-label="Voice and video calls" title="Voice / Video call">☎</button>
        </div>
      </header>
      {showCalls && <CallPanel me={me} friend={friend} onClose={() => setShowCalls(false)} />}
      <section className="thread">
        {more && <button className="ghost" onClick={() => fetchPage(msgs[0]?.id)}>Load older messages</button>}
        {msgs.map(m => <div key={m.id} className={m.sender_id === me ? 'msg mine' : 'msg'}>
          {m.photoUrl ? <img className="chat-photo" src={m.photoUrl} alt="Shared photo" /> : m.body}
          <time>{new Date(m.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.sender_id === me && (m.read_at ? ', read' : ', sent')}</time>
        </div>)}
        <div ref={end} />
      </section>
      {error && <p className="error">{error}</p>}
      <form className="bar" onSubmit={send}>
        <label className="photo-pick" title="Send photo">＋<input type="file" accept="image/jpeg,image/png,image/webp" onChange={sendPhoto} hidden /></label>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Message" maxLength="2000" />
        <button>Send</button>
      </form>
    </main>
  )
}
