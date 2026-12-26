import { useEffect, useRef, useState } from 'react'
import { supabase as db } from './supabase'

export default function Reels({ me }) {
  const [items,setItems]=useState([])
  const [caption,setCaption]=useState('')
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  const [comment,setComment]=useState({})
  const [comments,setComments]=useState({})
  const [showComments,setShowComments]=useState(null)
  const picker=useRef()
  async function load(){
    const {data,error}=await db.from('reels').select('*, profiles(username,full_name,avatar_url), reel_likes(user_id), reel_comments(id,body,user_id,created_at,profiles(username))').order('created_at',{ascending:false}).limit(60)
    if(error){setError(error.message);return}
    setItems((data||[]).map(r=>({...r,url:db.storage.from('reels').getPublicUrl(r.video_path).data.publicUrl})))
  }
  useEffect(()=>{load();const ch=db.channel('reels-feed').on('postgres_changes',{event:'*',schema:'public',table:'reels'},load).subscribe();return()=>db.removeChannel(ch)},[])
  async function upload(e){
    const file=e.target.files?.[0];e.target.value=''
    if(!file)return
    if(!file.type.startsWith('video/')||!['video/mp4','video/webm','video/quicktime'].includes(file.type)){setError('Choose an MP4, WebM or MOV video.');return}
    if(file.size>50*1024*1024){setError('Video must be under 50 MB.');return}
    setBusy(true);setError('Uploading video…')
    const ext=file.type==='video/webm'?'webm':file.type==='video/quicktime'?'mov':'mp4'
    const path=me+'/'+crypto.randomUUID()+'.'+ext
    const up=await db.storage.from('reels').upload(path,file,{contentType:file.type,upsert:false})
    if(up.error){setError(up.error.message);setBusy(false);return}
    const ins=await db.from('reels').insert({user_id:me,video_path:path,caption:caption.trim()}).select().single()
    if(ins.error){setError(ins.error.message);setBusy(false);return}
    setCaption('');setError('');setBusy(false);await load()
  }
  async function like(r){
    const liked=r.reel_likes.some(x=>x.user_id===me)
    const result=liked?await db.from('reel_likes').delete().eq('reel_id',r.id).eq('user_id',me):await db.from('reel_likes').insert({reel_id:r.id,user_id:me})
    if(result.error)setError(result.error.message);else load()
  }
  async function addComment(id){
    const body=(comment[id]||'').trim();if(!body)return
    const {error}=await db.from('reel_comments').insert({reel_id:id,user_id:me,body})
    if(error)setError(error.message);else{setComment(v=>({...v,[id]:''}));load()}
  }
  return <div className="reels-page">
    <div className="reels-top"><div><h2>Reels</h2><small>Short videos from everyone</small></div><button onClick={()=>picker.current?.click()} disabled={busy}>＋ Create</button><input ref={picker} hidden type="file" accept="video/mp4,video/webm,video/quicktime" onChange={upload}/></div>
    <div className="reel-caption"><input value={caption} onChange={e=>setCaption(e.target.value)} maxLength={300} placeholder="Write a caption (optional)"/></div>
    {error&&<p className="error">{error}</p>}
    {busy&&<p className="reel-status">Uploading… please keep the app open.</p>}
    {!items.length&&!busy&&<p className="empty">No reels yet. Create the first one!</p>}
    <div className="reels-feed">{items.map(r=><article className="reel-card" key={r.id}>
      <video src={r.url} controls playsInline loop preload="metadata"/>
      <div className="reel-info"><b>@{r.profiles?.username||'user'}</b>{r.caption&&<p>{r.caption}</p>}</div>
      <div className="reel-actions"><button onClick={()=>like(r)}>{r.reel_likes.some(x=>x.user_id===me)?'♥':'♡'} {r.reel_likes.length}</button><button onClick={()=>setShowComments(showComments===r.id?null:r.id)}>Comments {r.reel_comments.length}</button><button onClick={()=>navigator.share?.({title:'WORLD CONNECT Reel',url:r.url}).catch(()=>{})}>Share</button></div>
      {showComments===r.id&&<div className="reel-comments">{r.reel_comments.map(c=><p key={c.id}><b>@{c.profiles?.username||'user'}</b> {c.body}</p>)}<form onSubmit={e=>{e.preventDefault();addComment(r.id)}}><input value={comment[r.id]||''} onChange={e=>setComment(v=>({...v,[r.id]:e.target.value}))} placeholder="Add a comment" maxLength={500}/><button>Send</button></form></div>}
    </article>)}</div>
  </div>
}
