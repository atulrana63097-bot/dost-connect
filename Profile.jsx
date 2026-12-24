import { useEffect, useMemo, useState } from 'react'
import { supabase as db } from './supabase'

export function Avatar({ u, online }) {
  return <span className={online ? 'avatar online' : 'avatar'}>
    {u?.avatar_url ? <img src={u.avatar_url} alt="" /> : (u?.username?.[0] || '?').toUpperCase()}
  </span>
}

export default function Profile({ profile, reload, friends = [], me }) {
  const [tab, setTab] = useState('posts')
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(profile.full_name || '')
  const [bio, setBio] = useState(profile.bio || '')
  const [posts, setPosts] = useState([])
  const [saved, setSaved] = useState([])
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [privateAccount, setPrivateAccount] = useState(!!profile.is_private)
  const [showQr, setShowQr] = useState(false)

  const profileUrl = useMemo(() => window.location.origin + '/?user=' + encodeURIComponent(profile.username), [profile.username])

  useEffect(() => {
    let live = true
    async function loadPosts() {
      const { data, error } = await db.from('posts')
        .select('id,user_id,body,created_at')
        .eq('user_id', profile.id).order('created_at', { ascending: false }).limit(60)
      if (!live) return
      if (error) setMsg(error.message)
      else setPosts(data || [])
    }
    async function loadSaved() {
      const { data, error } = await db.from('saved_posts')
        .select('post_id,posts(id,user_id,body,created_at)')
        .eq('user_id', profile.id).order('created_at', { ascending: false }).limit(60)
      if (!live) return
      if (error) setMsg(error.message)
      else setSaved((data || []).map(x => x.posts).filter(Boolean))
    }
    loadPosts()
    if (tab === 'saved') loadSaved()
    return () => { live = false }
  }, [profile.id, tab])

  async function saveProfile() {
    setBusy(true); setMsg('')
    const { error } = await db.from('profiles').update({ full_name: name.trim(), bio: bio.trim() }).eq('id', profile.id)
    setBusy(false)
    setMsg(error ? error.message : 'Profile updated')
    if (!error) { setEditing(false); await reload() }
  }

  async function upload(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 2097152) return setMsg('Choose a photo under 2 MB.')
    const path = profile.id + '/avatar'
    const bucket = db.storage.from('avatars')
    const { error } = await bucket.upload(path, file, { upsert: true, contentType: file.type })
    if (error) return setMsg(error.message)
    const { error: updateError } = await db.from('profiles').update({ avatar_url: bucket.getPublicUrl(path).data.publicUrl + '?v=' + Date.now() }).eq('id', profile.id)
    setMsg(updateError ? updateError.message : 'Profile photo updated')
    if (!updateError) reload()
  }

  async function togglePrivacy() {
    const next = !privateAccount
    setPrivateAccount(next)
    const { error } = await db.from('profiles').update({ is_private: next }).eq('id', profile.id)
    if (error) { setPrivateAccount(!next); setMsg(error.message) }
    else setMsg(next ? 'Private profile enabled' : 'Public profile enabled')
  }

  async function copy(text, success) {
    try { await navigator.clipboard.writeText(text); setMsg(success) }
    catch { setMsg(text) }
  }

  async function share() {
    if (navigator.share) {
      try { await navigator.share({ title: 'WORLD CONNECT', text: 'Connect with @' + profile.username, url: profileUrl }) }
      catch {}
    } else copy(profileUrl, 'Profile link copied')
  }

  async function unsave(postId) {
    const { error } = await db.from('saved_posts').delete().eq('user_id', me || profile.id).eq('post_id', postId)
    if (error) setMsg(error.message)
    else setSaved(old => old.filter(p => p.id !== postId))
  }

  const visiblePosts = tab === 'saved' ? saved : posts
  const dateLabel = value => new Date(value).toLocaleDateString([], { day: 'numeric', month: 'short' })

  return <div className="profile-screen">
    <div className="profile-topline">
      <div><span className="profile-kicker">WORLD CONNECT</span><h2>My Profile</h2></div>
      <div className="profile-top-actions">
        <button className="profile-icon-btn" onClick={() => setShowQr(true)} aria-label="Show QR code">▦</button>
        <button className="profile-icon-btn" onClick={() => setEditing(v => !v)} aria-label="Edit profile">⚙</button>
      </div>
    </div>

    <div className="profile-hero">
      <div className="profile-cover-art"><span>✦</span><b>Dream Big...</b></div>
      <div className="profile-identity">
        <label className="profile-avatar-wrap"><Avatar u={profile}/><span className="camera-dot">📷</span><input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} hidden /></label>
        <div className="profile-name-block"><h3>{profile.full_name || profile.username}</h3><b className="profile-handle">@{profile.username}</b><p>{profile.bio || 'Living my own story ✨'}</p></div>
      </div>
      <div className="profile-actions">
        <button className="profile-primary" onClick={() => setEditing(v => !v)}>✎　Edit Profile</button>
        <button className="profile-share" onClick={share} aria-label="Share profile">↗</button>
      </div>
    </div>

    {editing && <div className="profile-edit-panel">
      <h3>Edit profile</h3>
      <label>Display name<input value={name} onChange={e => setName(e.target.value)} maxLength="50" /></label>
      <label>Bio<textarea value={bio} onChange={e => setBio(e.target.value)} maxLength="120" placeholder="Write something about yourself..." /></label>
      <label className="upload-avatar-label">Change profile photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} /></label>
      <button className="profile-primary" disabled={busy} onClick={saveProfile}>{busy ? 'Saving…' : 'Save changes'}</button>
    </div>}

    <div className="profile-stats">
      <div><b>{posts.length}</b><span>Posts</span></div>
      <div><b>{friends.length}</b><span>Friends</span></div>
      <div><b>{friends.length}</b><span>Connections</span></div>
    </div>

    <div className="profile-tabs">
      <button className={tab === 'posts' ? 'active' : ''} onClick={() => setTab('posts')}>▣　My Posts</button>
      <button className={tab === 'saved' ? 'active' : ''} onClick={() => setTab('saved')}>♧　Saved</button>
    </div>

    {tab === 'friends' ? <div className="profile-friends">{friends.map(f => <div key={f.id} className="profile-friend"><Avatar u={f}/><span>{f.full_name || f.username}<small>@{f.username}</small></span></div>)}</div> :
      <div className="profile-post-grid">
        {visiblePosts.map(post => <article key={post.id} className="profile-post-tile"><p>{post.body}</p><small>{dateLabel(post.created_at)}</small>{tab === 'saved' && <button onClick={() => unsave(post.id)}>Remove saved</button>}</article>)}
        {!visiblePosts.length && <p className="profile-empty">{tab === 'saved' ? 'Your saved posts will appear here.' : 'Your posts will appear here after you share something.'}</p>}
      </div>}

    <div className="profile-menu">
      <button onClick={() => setTab('saved')}><span>▣</span><b>Saved Posts</b><i>›</i></button>
      <button onClick={() => setTab('friends')}><span>♧</span><b>Friends</b><i>›</i></button>
      <button onClick={togglePrivacy}><span>⬡</span><b>Privacy &amp; Security</b><small>{privateAccount ? 'Private account' : 'Public account'}</small><i>›</i></button>
      <button onClick={() => setShowQr(true)}><span>▦</span><b>QR Code &amp; Share Profile</b><i>›</i></button>
      <button onClick={() => setEditing(true)}><span>✎</span><b>Edit Profile</b><i>›</i></button>
    </div>
    {msg && <p className="profile-message">{msg}</p>}

    {showQr && <div className="profile-modal-backdrop" onClick={() => setShowQr(false)}><div className="profile-qr-modal" onClick={e => e.stopPropagation()}><button className="profile-modal-close" onClick={() => setShowQr(false)}>×</button><h3>Share your profile</h3><p>@{profile.username}</p><img src={'https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=' + encodeURIComponent(profileUrl)} alt="Profile QR code"/><button className="profile-primary" onClick={share}>Share profile link</button></div></div>}
  </div>
}
