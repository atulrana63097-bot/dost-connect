import {useEffect,useRef,useState} from 'react'
import {supabase as db} from './supabase'

export default function CallPanel({me,friend,onClose}){
 const [call,setCall]=useState(null),[incoming,setIncoming]=useState(null),[kind,setKind]=useState('voice'),[status,setStatus]=useState('Ready'),[error,setError]=useState('')
 const pc=useRef(null),local=useRef(null),remote=useRef(null),seen=useRef(new Set()),callId=useRef(null),poll=useRef(null),pendingIce=useRef([])
 const remoteVideo=useRef(null),localVideo=useRef(null)
 function stopMedia(){if(poll.current)clearInterval(poll.current);pc.current?.close();pc.current=null;local.current?.getTracks().forEach(t=>t.stop());local.current=null}
 async function setup(type){
  const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:type==='video'})
  local.current=stream;if(localVideo.current)localVideo.current.srcObject=stream
  const peer=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
  pc.current=peer;stream.getTracks().forEach(t=>peer.addTrack(t,stream))
  peer.ontrack=e=>{remote.current=e.streams[0];if(remoteVideo.current)remoteVideo.current.srcObject=e.streams[0]}
  peer.onicecandidate=async e=>{if(!e.candidate)return;const candidate=e.candidate.toJSON();if(callId.current)await db.from('call_ice_candidates').insert({call_id:callId.current,user_id:me,candidate});else pendingIce.current.push(candidate)}
  peer.onconnectionstatechange=()=>{if(peer.connectionState==='connected')setStatus('Connected');if(['failed','disconnected'].includes(peer.connectionState))setStatus('Connection interrupted')}
  return peer
 }
 async function start(type){
  try{setError('');setKind(type);setStatus('Calling…');const peer=await setup(type);const offer=await peer.createOffer();await peer.setLocalDescription(offer)
   const {data,error}=await db.from('calls').insert({caller_id:me,callee_id:friend.id,call_type:type,offer:peer.localDescription.toJSON()}).select().single()
   if(error)throw error;callId.current=data.id;for(const candidate of pendingIce.current.splice(0))await db.from('call_ice_candidates').insert({call_id:data.id,user_id:me,candidate});setCall(data);setStatus('Ringing…');watch(data.id,true)
  }catch(e){setError(e.message||'Could not start call. Check camera/microphone permission.');stopMedia()}
 }
 async function accept(c){
  try{setError('');setStatus('Connecting…');callId.current=c.id;const peer=await setup(c.call_type);await peer.setRemoteDescription(c.offer);const answer=await peer.createAnswer();await peer.setLocalDescription(answer)
   const {error}=await db.from('calls').update({answer:peer.localDescription.toJSON(),status:'accepted'}).eq('id',c.id)
   if(error)throw error;for(const candidate of pendingIce.current.splice(0))await db.from('call_ice_candidates').insert({call_id:c.id,user_id:me,candidate});setCall(c);setIncoming(null);watch(c.id,false)
  }catch(e){setError(e.message||'Could not accept call.');stopMedia()}
 }
 async function watch(id,caller){
  let last=0
  poll.current=setInterval(async()=>{
   const {data}=await db.from('calls').select('*').eq('id',id).maybeSingle()
   if(!data)return
   if(data.status==='rejected'||data.status==='ended'||data.status==='missed'){setStatus(data.status==='rejected'?'Call declined':'Call ended');stopMedia();setCall(null);return}
   if(caller&&data.answer&&pc.current?.remoteDescription==null){await pc.current.setRemoteDescription(data.answer);setStatus('Connecting…')}
   const {data:ice}=await db.from('call_ice_candidates').select('*').eq('call_id',id).gt('id',last).order('id')
   for(const row of ice||[]){last=Math.max(last,row.id);if(row.user_id!==me&&pc.current?.remoteDescription)try{await pc.current.addIceCandidate(row.candidate)}catch{}}
  },1200)
 }
 useEffect(()=>{
  let alive=true
  async function check(){const {data}=await db.from('calls').select('*').eq('callee_id',me).eq('caller_id',friend.id).eq('status','ringing').order('created_at',{ascending:false}).limit(1).maybeSingle();if(alive&&data&&!callId.current)setIncoming(data)}
  check();const t=setInterval(check,2500);return()=>{alive=false;clearInterval(t);stopMedia()}
 },[me,friend.id])
 async function decline(){if(incoming)await db.from('calls').update({status:'rejected'}).eq('id',incoming.id);setIncoming(null)}
 async function hangup(){const id=callId.current;if(id)await db.from('calls').update({status:'ended'}).eq('id',id);callId.current=null;setCall(null);stopMedia();setStatus('Call ended')}
 return <div className="call-panel">
  <div className="call-head"><b>Calls · {friend.full_name||friend.username}</b><button className="ghost" onClick={()=>{hangup();onClose()}}>✕</button></div>
  {incoming&&<div className="incoming-call"><b>Incoming {incoming.call_type} call</b><p>From @{friend.username}</p><div><button onClick={()=>accept(incoming)}>Accept</button><button className="ghost" onClick={decline}>Decline</button></div></div>}
  {!incoming&&!call&&<><p className="call-status">{status}</p><div className="call-start"><button onClick={()=>start('voice')}>☎ Voice call</button><button onClick={()=>start('video')}>▣ Video call</button></div></>}
  {call&&<><p className="call-status">{status}</p><div className="call-videos"><video ref={remoteVideo} autoPlay playsInline/><video ref={localVideo} autoPlay muted playsInline/></div><button className="hangup" onClick={hangup}>End call</button></>}
  {error&&<p className="error">{error}</p>}
  <small className="call-note">Calls work between accepted friends. Allow microphone/camera access when prompted.</small>
 </div>
}
