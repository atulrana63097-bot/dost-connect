import { useEffect, useState } from 'react'
import { supabase as db } from './supabase'
import { Avatar } from './Profile.jsx'

export default function Posts({ me }) {
  const [body, setBody] = useState('')
  const [items, setItems] = useState([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [savedIds, setSavedIds] = useState(new Set())

  async function load() {
    const { data, error } = await db.from('posts')
      .select('id,user_id,body,created_at,profiles(username,full_name,avatar_url)')
      .order('created_at', { ascending: false }).limit(60)
    if (error) setError(error.message)
    else setItems(data || [])
    const savedResult = await db.from('saved_posts').select('post_id').eq('user_id', me)
    if (!savedResult.error) setSavedIds(new Set((savedResult.data || []).map(x => x.post_id)))
  }
  useEffect(() => { load() }, [])

  async function toggleSave(postId) {
    const isSaved = savedIds.has(postId)
    const { error } = isSaved
      ? await db.from('saved_posts').delete().eq('user_id', me).eq('post_id', postId)
      : await db.from('saved_posts').insert({ user_id: me, post_id: postId })
    if (error) setError(error.message)
    else setSavedIds(old => { const next = new Set(old); isSaved ? next.delete(postId) : next.add(postId); return next })
  }

  async function publish(e) {
    e.preventDefault()
    const clean = body.trim()
    if (!clean || busy) return
    setBusy(true); setError('')
    const { error } = await db.from('posts').insert({ user_id: me, body: clean })
    if (error) setError(error.message)
    else { setBody(''); await load() }
    setBusy(false)
  }

  return <div className="feed">
    <div className="section-heading"><h2>Share your thoughts</h2><p>Post a short update for your friends.</p></div>
    <form className="post-composer" onSubmit={publish}>
      <textarea value={body} onChange={e => setBody(e.target.value)} maxLength={500} placeholder="What's happening?" />
      <div className="composer-footer"><small>{body.length}/500</small><button disabled={!body.trim() || busy}>{busy ? 'Posting…' : 'Share post'}</button></div>
    </form>
    {error && <p className="error">{error}</p>}
    <div className="post-list">
      {items.map(post => <article className="post-card" key={post.id}>
        <div className="post-author"><Avatar u={post.profiles || { username: 'u' }} /><div className="who"><b>{post.profiles?.full_name || post.profiles?.username || 'Member'}</b><small>@{post.profiles?.username || 'member'} · {new Date(post.created_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</small></div></div>
        <p>{post.body}</p>
        <div className="post-actions"><button className="ghost" onClick={() => toggleSave(post.id)}>{savedIds.has(post.id) ? '★ Saved' : '☆ Save post'}</button></div>
      </article>)}
      {!items.length && <p className="empty">No posts yet. Be the first to share something!</p>}
    </div>
  </div>
}
