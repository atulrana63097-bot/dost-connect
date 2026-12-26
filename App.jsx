import React, { useEffect, useState, useCallback } from 'react'
import { App as Native } from '@capacitor/app'
import { supabase as db } from './supabase'
import Auth from './Auth.jsx'
import Chat from './Chat.jsx'
import Profile, { Avatar } from './Profile.jsx'
import Stories from './Stories.jsx'
import Posts from './Posts.jsx'
import Reels from './Reels.jsx'

const APP_VERSION = '1.1.0'

class AppErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { error: null } }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error, info) { console.error('WORLD CONNECT render error:', error, info) }
  render() {
    if (this.state.error) return (
      <main className="error-screen">
        <h2>Something went wrong</h2>
        <p>Add friend screen error: {this.state.error.message || 'Unknown rendering error'}</p>
        <button onClick={() => window.location.reload()}>Reload app</button>
      </main>
    )
    return this.props.children
  }
}

export default function App() {
  const [session, setSession] = useState()
  const [runtimeError, setRuntimeError] = useState('')
  useEffect(() => {
    const onError = event => setRuntimeError(event.message || 'Unknown JavaScript error')
    const onRejection = event => setRuntimeError(event.reason?.message || String(event.reason || 'Unknown async error'))
    window.addEventListener('error', onError)
    window.addEventListener('unhandledrejection', onRejection)
    db.auth.getSession().then(({ data }) => setSession(data.session)).catch(err => setRuntimeError(err?.message || 'Session loading failed'))
    const { data } = db.auth.onAuthStateChange((_, s) => setSession(s))
    return () => {
      window.removeEventListener('error', onError)
      window.removeEventListener('unhandledrejection', onRejection)
      data.subscription.unsubscribe()
    }
  }, [])
  if (runtimeError) return <main style={{padding:24,color:'#fff',background:'#171025'}}><h2>WORLD CONNECT error</h2><p>{runtimeError}</p><button onClick={() => window.location.reload()}>Reload app</button></main>
  if (session === undefined) return <p className="empty">Loading…</p>
  return <AppErrorBoundary>{session ? <Home key={session.user.id} me={session.user.id} /> : <Auth />}</AppErrorBoundary>
}

function Home({ me }) {
  const [profile, setProfile] = useState(null)
  const [links, setLinks] = useState([])
  const [unread, setUnread] = useState({})
  const [online, setOnline] = useState(new Set())
  const [view, setView] = useState('chats')
  const [friend, setFriend] = useState(null)
  const [q, setQ] = useState('')
  const [found, setFound] = useState([])
  const [error, setError] = useState('')
  const [chatSearch, setChatSearch] = useState('')
  const [chatFilter, setChatFilter] = useState('all')

  const load = useCallback(async () => {
    const [p, f, m] = await Promise.all([
      db.from('profiles').select('*').eq('id', me).single(),
      db.from('friendships').select('*, requester:profiles!requester_id(*), addressee:profiles!addressee_id(*)'),
      db.from('messages').select('sender_id').eq('receiver_id', me).is('read_at', null)
    ])
    const e = p.error || f.error || m.error
    setError(e ? e.message : '')
    if (e) return
    setProfile(p.data); setLinks(f.data)
    setUnread(m.data.reduce((a, x) => ({ ...a, [x.sender_id]: (a[x.sender_id] || 0) + 1 }), {}))
  }, [me])

  useEffect(() => {
    load()
    const changes = db.channel('home-' + Date.now())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'friendships' }, load)
      .subscribe(s => s === 'SUBSCRIBED' && load())
    const presence = db.channel('online', { config: { private: true, presence: { key: me } } })
    presence.on('presence', { event: 'sync' }, () => setOnline(new Set(Object.keys(presence.presenceState()))))
    db.realtime.setAuth().then(() => presence.subscribe(s => {
      if (s === 'SUBSCRIBED' && !document.hidden) presence.track({})
    }))
    const visible = () => {
      if (document.hidden) presence.untrack()
      else { presence.track({}); load() }
    }
    document.addEventListener('visibilitychange', visible)
    return () => {
      document.removeEventListener('visibilitychange', visible)
      db.removeChannel(changes); db.removeChannel(presence)
    }
  }, [me, load])

  useEffect(() => {
    const h = Native.addListener('backButton', () => {
      if (friend) setFriend(null)
      else if (view !== 'chats') setView('chats')
      else Native.exitApp()
    })
    return () => { h.then(x => x.remove()) }
  }, [friend, view])

  async function search(e) {
    e.preventDefault()
    const term = q.toLowerCase().replace(/[^a-z0-9_]/g, '')
    if (!term) return setFound([])
    const { data, error } = await db.from('profiles').select('*').ilike('username', term + '%').neq('id', me).limit(20)
    if (error) setError(error.message); else setFound(data)
    if (data && !data.length) setError('No user found with that username.'); else if (data) setError('')
  }
  async function act(request) {
    setError('')
    try {
      const { error } = await request
      if (error) {
        setError('Could not complete this action: ' + error.message)
        return
      }
      await load()
    } catch (err) {
      setError('Something went wrong. Please try again. ' + (err?.message || ''))
    }
  }

  async function acceptRequest(id) {
    setError('')
    try {
      const { data, error } = await db.from('friendships')
        .update({ status: 'accepted' })
        .eq('id', id)
        .eq('addressee_id', me)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (error) {
        setError('Accept failed: ' + error.message)
        return
      }
      if (!data) {
        setError('This request is no longer pending. Refreshing requests…')
      }
      await load()
      setView('add')
    } catch (err) {
      setError('Could not accept friend request. ' + (err?.message || 'Please try again.'))
    }
  }

  if (!profile) return <div className="empty">{error || 'Loading…'}<button onClick={() => db.auth.signOut()}>Log out</button></div>
  const other = l => l.requester_id === me ? l.addressee : l.requester
  const friends = links.filter(l => l.status === 'accepted')
  const incoming = links.filter(l => l.status === 'pending' && l.addressee_id === me)
  const visibleFriends = friends.filter(l => { const u = other(l); const term = chatSearch.trim().toLowerCase(); return (!term || `${u.full_name || ''} ${u.username || ''}`.toLowerCase().includes(term)) && (chatFilter === 'all' || (unread[u.id] || 0) > 0) })

  if (friend) return <Chat me={me} friend={friend} online={online.has(friend.id)} close={() => { setFriend(null); load() }} />

  const Row = ({ u, children, onClick }) => {
    if (!u || !u.id) return null
    const isOnline = online.has(u.id)
    return (
      <li onClick={onClick}>
        <Avatar u={u} online={isOnline} />
        <div className="who"><b>{u.full_name || u.username || 'Unknown user'}</b><small>{u.username ? '@' + u.username : 'Profile unavailable'}{isOnline && ', online'}</small></div>
        {children}
      </li>
    )
  }

  return (
    <main>
      <header className="home-header">
        <div className="brand-lockup"><span className="brand-mark">W</span><div><h1>WORLD CONNECT</h1><small>Messages that bring us closer</small></div></div>
        <div className="header-actions">
          <button className={view === 'add' ? 'header-action selected' : 'header-action'} onClick={() => setView('add')} aria-label="Add friends" title="Add friends">
            <span aria-hidden="true">♙+</span><small>Add friend</small>{incoming.length > 0 && <i>{incoming.length}</i>}
          </button>
          <button className={view === 'settings' ? 'header-action selected settings-action' : 'header-action settings-action'} onClick={() => setView('settings')} aria-label="Settings" title="Settings">
            <span aria-hidden="true">⚙</span><small>Settings</small>
          </button>
        </div>
      </header>
      {error && <p className="error">{error}</p>}
      {view === 'chats' && <div className="chat-tools">
        <label className="chat-search"><span>⌕</span><input value={chatSearch} onChange={e => setChatSearch(e.target.value)} placeholder="Search chats or people" aria-label="Search chats" /></label>
        <div className="chat-filters"><button className={chatFilter === 'all' ? 'active' : ''} onClick={() => setChatFilter('all')}>All chats</button><button className={chatFilter === 'unread' ? 'active' : ''} onClick={() => setChatFilter('unread')}>Unread</button><span>{friends.length} chats</span></div>
      </div>}
      <section>
        {view === 'chats' && <ul className="chat-list">
          {visibleFriends.map(l => { const u = other(l); return (
            <Row key={l.id} u={u} onClick={() => setFriend(u)}>
              <div className="chat-row-meta">{unread[u.id] > 0 && <span className="badge">{unread[u.id]}</span>}<small>{online.has(u.id) ? "online" : ""}</small></div>
            </Row>) })}
          {!friends.length && <p className="empty">No chats yet. Tap Add friend to connect with someone.</p>}
          {!!friends.length && !visibleFriends.length && <p className="empty">No chats match this search.</p>}
        </ul>}
        {view === 'add' && <>
          <div className="section-heading"><h2>Find people</h2><p>Search by username and connect with friends.</p></div>
          <form className="bar" onSubmit={search}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search username" autoCapitalize="none" />
            <button>Search</button>
          </form>
          <ul>
            {incoming.map(l => <Row key={l.id} u={l.requester}>
              <button type="button" onClick={() => acceptRequest(l.id)}>Accept</button>
              <button className="ghost" onClick={() => act(db.from('friendships').delete().eq('id', l.id))}>Decline</button>
            </Row>)}
            {found.map(u => { const l = links.find(x => other(x).id === u.id); return (
              <Row key={u.id} u={u}>
                {!l ? <button onClick={() => act(db.from('friendships').insert({ requester_id: me, addressee_id: u.id }))}>Add</button>
                  : <small>{l.status === 'accepted' ? 'Friends' : l.requester_id === me ? 'Requested' : 'Accept above'}</small>}
              </Row>) })}
          </ul>
        </>}
        {view === 'stories' && <Stories me={me} friends={friends.map(other)} />}
        {view === 'share' && <Posts me={me} />}
        {view === 'reels' && <Reels me={me} />}
        {view === 'profile' && <Profile profile={profile} reload={load} friends={friends.map(other)} me={me} />}
        {view === 'settings' && <div className="settings-page">
          <div className="section-heading"><h2>Settings</h2><p>App information and account</p></div>
          <div className="settings-card"><span className="settings-symbol">⚙</span><div><b>WORLD CONNECT</b><small>App version</small></div><strong>v{APP_VERSION}</strong></div>
          <button className="settings-card settings-link" onClick={() => setView('about')}><span className="settings-symbol">✦</span><div><b>About App</b><small>Developer, app details and credits</small></div><strong>›</strong></button>
          <div className="settings-card"><span className="settings-symbol">♙</span><div><b>Signed in as</b><small>@{profile.username}</small></div></div>
          <button className="logout-button" onClick={() => db.auth.signOut()}>Log out</button>
        </div>}
        {view === 'about' && <div className="about-page">
          <button className="about-back" onClick={() => setView('settings')}>←　Settings</button>
          <div className="about-brand">
            <div className="about-logo">♛<b>WC</b></div>
            <h2>WORLD <span>CONNECT</span></h2>
            <span className="about-version">Version {APP_VERSION}</span>
            <p>Connect · Share · Explore</p>
          </div>
          <div className="about-founder">
            <span className="about-crown">♛</span>
            <small>CREATED &amp; DEVELOPED BY</small>
            <h3>ATUL RANA</h3>
            <b>Founder &amp; Developer</b>
            <p>An independent creation ✦</p>
          </div>
          <div className="about-detail"><span>⌘</span><div><b>Developer</b><small>Atul Rana</small></div></div>
          <div className="about-detail"><span>©</span><div><b>Copyright</b><small>© 2026 Atul Rana</small></div></div>
          <div className="about-detail"><span>ⓘ</span><div><b>About WORLD CONNECT</b><small>A social space to connect with friends, chat and share moments.</small></div></div>
          <div className="about-detail"><span>✦</span><div><b>App Features</b><small>Chats, Friends, Stories and Posts</small></div></div>
          <p className="about-footer">Made with ♥ by Atul Rana</p>
        </div>}
      </section>
      <nav className="bottom-nav">
        {[['profile', '♙', 'Profile'], ['chats', '▢', 'Chats'], ['stories', '◉', 'Stories'], ['reels', '▶', 'Reels'], ['share', '↗', 'Share']].map(([id, icon, label]) =>
          <button key={id} className={view === id ? 'on' : ''} onClick={() => setView(id)}>
            <span className="nav-icon" aria-hidden="true">{icon}</span><span>{label}</span>
            {id === 'chats' && Object.values(unread).reduce((a, b) => a + b, 0) > 0 && <i className="nav-badge" />}
          </button>)}
      </nav>
    </main>
  )
}
