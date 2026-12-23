import { useEffect, useRef, useState } from 'react'
import { supabase as db } from './supabase'
import { Avatar } from './Profile.jsx'

const merge = (list, rows) => [...new Map([...list, ...rows].map(m => [m.id, m])).values()].sort((a, b) => a.id - b.id)

export default function Chat({ me, friend, online, close }) {
  const [msgs, setMsgs] = useState([])
  const [text, setText] = useState('')
  const [more, setMore] = useState(false)
  const [error, setError] = useState('')
  const end = useRef()
  const pair = `and(sender_id.eq.${me},receiver_id.eq.${friend.id}),and(sender_id.eq.${friend.id},receiver_id.eq.${me})`

  async function fetchPage(before) {
    let query = db.from('messages').select('*').or(pair).order('id', { ascending: false }).limit(50)
    if (before) query = query.lt('id', before)
    const { data, error } = await query
    if (error) return setError(error.message)
    setMsgs(l => merge(l, data))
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
        setMsgs(l => merge(l, [m]))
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

  return (
    <main>
      <header>
        <button onClick={close} aria-label="Back">←</button>
        <Avatar u={friend} online={online} />
        <div className="who"><b>{friend.full_name || friend.username}</b><small>{online ? 'Online' : 'Offline'}</small></div>
      </header>
      <section className="thread">
        {more && <button className="ghost" onClick={() => fetchPage(msgs[0]?.id)}>Load older messages</button>}
        {msgs.map(m => <div key={m.id} className={m.sender_id === me ? 'msg mine' : 'msg'}>
          {m.body}
          <time>{new Date(m.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{m.sender_id === me && (m.read_at ? ', read' : ', sent')}</time>
        </div>)}
        <div ref={end} />
      </section>
      {error && <p className="error">{error}</p>}
      <form className="bar" onSubmit={send}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Message" maxLength="2000" />
        <button>Send</button>
      </form>
    </main>
  )
}
