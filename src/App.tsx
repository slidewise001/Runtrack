import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { createStepDetector } from './steps';
import SessionDetail, { type SavedRoute } from './SessionDetail';
import { Activity, ArrowUpRight, Clock3, Footprints, LocateFixed, MapPin, Pause, Play, Route, RotateCcw, Square, TrendingUp } from 'lucide-react';

type Point = { lat: number; lng: number; accuracy: number; at: number };
type Session = { id: string; kind: 'Run' | 'Walk'; date: string; distance: number; seconds: number; pace: string; steps?: number; route?: SavedRoute };
const savedKey = 'runtrack-phase1-sessions';
const fmtTime = (s: number) => `${String(Math.floor(s/3600)).padStart(2,'0')}:${String(Math.floor((s%3600)/60)).padStart(2,'0')}:${String(s%60).padStart(2,'0')}`;
const fmtDistance = (m: number) => (m/1000).toFixed(2);
const paceText = (seconds: number, meters: number) => meters < 10 ? '--:--' : `${Math.floor(seconds/(meters/1000)/60)}:${String(Math.floor(seconds/(meters/1000))%60).padStart(2,'0')}`;
const distanceBetween = (a: Point, b: Point) => {
 const rad = Math.PI/180, dLat=(b.lat-a.lat)*rad, dLng=(b.lng-a.lng)*rad;
 const x=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(x),Math.sqrt(1-x));
};
export default function App() {
 const [kind,setKind]=useState<'Run'|'Walk'>('Run');
 const [status,setStatus]=useState<'idle'|'tracking'|'paused'|'finished'>('idle');
 const [seconds,setSeconds]=useState(0);
 const [meters,setMeters]=useState(0);
 const [points,setPoints]=useState<Point[][]>([]);
 const [steps,setSteps]=useState(0);
 const [sensorNote,setSensorNote]=useState('');
 const [gps,setGps]=useState<'off'|'searching'|'ready'|'error'>('off');
 const [gpsMessage,setGpsMessage]=useState('Location access is needed to record your route.');
 const [sessions,setSessions]=useState<Session[]>(()=>{try{return JSON.parse(localStorage.getItem(savedKey)||'[]')}catch{return[]}});
 const watchId=useRef<number|null>(null), mapRef=useRef<L.Map|null>(null), lineRef=useRef<L.Polyline|null>(null), markerRef=useRef<L.CircleMarker|null>(null), lastPoint=useRef<Point|null>(null), newSegment=useRef(true), bankedMs=useRef(0), detector=useRef(createStepDetector(n=>setSteps(v=>v+n)));
 const [openId,setOpenId]=useState<string|null>(null);
 const open=sessions.find(s=>s.id===openId);
 const remove=(id:string)=>{if(window.confirm('Delete this record? This cannot be undone.')){setSessions(list=>list.filter(s=>s.id!==id));setOpenId(null)}};
 const elapsed=useMemo(()=>fmtTime(seconds),[seconds]);
 useEffect(()=>{try{localStorage.setItem(savedKey,JSON.stringify(sessions))}catch{setGpsMessage('Phone storage is full. Delete old records.')}},[sessions]);
 useEffect(()=>{
  if(status!=='tracking')return;
  const started=Date.now();
  const now=()=>bankedMs.current+Date.now()-started;
  const timer=window.setInterval(()=>setSeconds(Math.floor(now()/1000)),500);
  let heard=false;
  const onMotion=(e:DeviceMotionEvent)=>{
   const a=e.accelerationIncludingGravity;
   if(a?.x==null||a.y==null||a.z==null)return;
   if(!heard){heard=true;setSensorNote('')}
   detector.current(a.x,a.y,a.z,e.timeStamp);
  };
  window.addEventListener('devicemotion',onMotion);
  const check=window.setTimeout(()=>{if(!heard)setSensorNote('No motion sensor data. Steps need a phone with motion access allowed.')},3000);
  let lock:WakeLockSentinel|undefined, done=false;
  const keepAwake=()=>{if(document.visibilityState==='visible')navigator.wakeLock?.request('screen').then(l=>{if(done)l.release();else lock=l}).catch(()=>{})};
  keepAwake();document.addEventListener('visibilitychange',keepAwake);
  return ()=>{done=true;bankedMs.current=now();window.clearInterval(timer);window.clearTimeout(check);window.removeEventListener('devicemotion',onMotion);document.removeEventListener('visibilitychange',keepAwake);lock?.release()};
 },[status]);
 useEffect(()=>()=>stopGPS(),[]);
 useEffect(()=>{
  const el=document.getElementById('route-map'); if(!el||mapRef.current)return;
  const map=L.map(el,{zoomControl:false}).setView([13.0827,80.2707],13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors',maxZoom:19}).addTo(map);
  L.control.zoom({position:'bottomright'}).addTo(map);
  mapRef.current=map; lineRef.current=L.polyline([],{color:'#b6f36a',weight:5,lineCap:'round'}).addTo(map);
  return ()=>{map.remove();mapRef.current=null};
 },[]);
 useEffect(()=>{
  const map=mapRef.current; if(!map)return;
  lineRef.current?.setLatLngs(points.map(seg=>seg.map(p=>[p.lat,p.lng] as L.LatLngTuple)));
 },[points]);
 const showPosition=(p:Point)=>{
  const map=mapRef.current; if(!map)return;
  if(markerRef.current)markerRef.current.setLatLng([p.lat,p.lng]); else markerRef.current=L.circleMarker([p.lat,p.lng],{radius:7,color:'#101812',weight:3,fillColor:'#b6f36a',fillOpacity:1}).addTo(map);
  map.setView([p.lat,p.lng],Math.max(map.getZoom(),16));
 };
 const stopGPS=()=>{if(watchId.current!==null){navigator.geolocation.clearWatch(watchId.current);watchId.current=null}};
 const startGPS=()=>{
  if(!('geolocation' in navigator)){setGps('error');setGpsMessage('This browser does not support GPS location.');return false}
  if(!window.isSecureContext){setGps('error');setGpsMessage('GPS requires HTTPS or localhost. Open the deployed site over HTTPS.');return false}
  setGps('searching');setGpsMessage('Waiting for an accurate GPS signal…');
  watchId.current=navigator.geolocation.watchPosition(pos=>{
   const p:Point={lat:pos.coords.latitude,lng:pos.coords.longitude,accuracy:pos.coords.accuracy,at:Date.now()};
   const good=p.accuracy<=30;
   setGps(good?'ready':'searching');setGpsMessage(`GPS accuracy ±${Math.round(p.accuracy)} m${good?'':' · waiting for a better signal'}`);
   showPosition(p);
   if(!good)return;
   const prev=lastPoint.current;
   if(newSegment.current||!prev){newSegment.current=false;lastPoint.current=p;setPoints(old=>[...old,[p]]);return}
   const d=distanceBetween(prev,p), dt=(p.at-prev.at)/1000;
   if(d<Math.max(3,p.accuracy*0.4))return; // standing-still jitter
   if(dt>0&&d/dt>12)return; // impossible jump on foot
   lastPoint.current=p;setMeters(m=>m+d);
   setPoints(old=>[...old.slice(0,-1),[...(old[old.length-1]||[]),p]]);
  },err=>{
   if(err.code===1){setGps('error');setGpsMessage('Location permission was denied. Allow location access in browser settings.');stopGPS();setStatus('paused')}
   else{setGps('searching');setGpsMessage('GPS signal weak. Still trying… move to an open area.')}
  },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
  return true;
 };
 const askMotion=()=>{ // iOS only allows this directly from a tap
  const M=window.DeviceMotionEvent as unknown as {requestPermission?:()=>Promise<string>}|undefined;
  if(!M){setSensorNote('This device has no motion sensor support.');return}
  M.requestPermission?.().then(r=>{if(r!=='granted')setSensorNote('Motion access denied, so steps are not counted.')}).catch(()=>setSensorNote('Motion access unavailable.'));
 };
 const clearSession=()=>{setSeconds(0);setMeters(0);setSteps(0);setPoints([]);setSensorNote('');bankedMs.current=0;lastPoint.current=null;newSegment.current=true;detector.current=createStepDetector(n=>setSteps(v=>v+n));markerRef.current?.remove();markerRef.current=null};
 const begin=()=>{askMotion();clearSession();if(startGPS())setStatus('tracking')};
 const pause=()=>{stopGPS();setStatus('paused');setGpsMessage('Tracking paused.')};
 const resume=()=>{askMotion();newSegment.current=true;if(startGPS())setStatus('tracking')};
 const finish=()=>{
  stopGPS();setStatus('finished');
  if(meters>0||seconds>0||steps>0){const s:Session={id:String(Date.now()),kind,date:new Date().toLocaleString(),distance:meters,seconds,pace:paceText(seconds,meters),steps,route:points.map(seg=>seg.map(p=>[+p.lat.toFixed(5),+p.lng.toFixed(5)] as [number,number]))};setSessions(prev=>[s,...prev].slice(0,100))}
 };
 const reset=()=>{stopGPS();setStatus('idle');clearSession();setGps('off');setGpsMessage('Location access is needed to record your route.')};
 const totalKm=sessions.reduce((a,s)=>a+s.distance,0)/1000;
 return <div className="app-shell">
  <header className="topbar"><a className="brand" href="#"><span className="brand-mark"><Footprints size={20}/></span><span>run<span className="brand-accent">track</span></span></a><div className="top-right"><span className="personal-pill"><span/> PERSONAL TRACKER</span><div className="avatar">A</div></div></header>
  <main>
   <section className="welcome"><div><p className="eyebrow">YOUR MOVEMENT, YOUR MOMENT</p><h1>Keep moving<span>.</span></h1><p className="subhead">A little progress every day adds up.</p></div><div className="date-chip"><Clock3 size={15}/>{new Date().toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})}</div></section>
   <section className="summary-grid">
    <div className="summary-card"><div className="summary-icon"><Route size={18}/></div><span className="metric-label">TOTAL DISTANCE</span><strong>{totalKm.toFixed(2)} <small>km</small></strong><span className="metric-foot">Across saved activities</span></div>
    <div className="summary-card"><div className="summary-icon"><Activity size={18}/></div><span className="metric-label">ACTIVITIES</span><strong>{sessions.length}</strong><span className="metric-foot">Your recorded sessions</span></div>
    <div className="summary-card"><div className="summary-icon"><TrendingUp size={18}/></div><span className="metric-label">LATEST PACE</span><strong>{sessions[0]?.pace||'--:--'} <small>/km</small></strong><span className="metric-foot">Minutes per kilometre</span></div>
   </section>
   <section className="workout-layout">
    <div className="panel tracker-panel">
     <div className="panel-heading"><div><p className="eyebrow">LIVE SESSION</p><h2>Ready when you are</h2></div><span className={`status-tag ${status}`}>{status==='tracking'?'● LIVE':status==='paused'?'Ⅱ PAUSED':status==='finished'?'✓ SAVED':'○ READY'}</span></div>
     <div className="mode-switch"><button className={kind==='Run'?'selected':''} onClick={()=>status==='idle'&&setKind('Run')} disabled={status!=='idle'}><Activity size={16}/> Run</button><button className={kind==='Walk'?'selected':''} onClick={()=>status==='idle'&&setKind('Walk')} disabled={status!=='idle'}><Footprints size={16}/> Walk</button></div>
     <div className="step-count"><strong>{steps.toLocaleString()}</strong><span>STEPS (ESTIMATE)</span></div>
     <div className="live-metrics"><div><span>DISTANCE</span><strong>{fmtDistance(meters)}</strong><small>km</small></div><div><span>TIME</span><strong className="time-value">{elapsed}</strong></div><div><span>PACE</span><strong>{paceText(seconds,meters)}</strong><small>min/km</small></div></div>
     <div className="gps-state"><span className={`gps-dot ${gps}`}></span><span>{gpsMessage}</span></div>
     {sensorNote&&<p className="sensor-note">{sensorNote}</p>}
     <div className="controls">
      {status==='idle'||status==='finished'?<button className="round-btn start" onClick={begin}><Play size={30} fill="currentColor"/>START</button>:<>
       <button className="round-btn pause" onClick={status==='tracking'?pause:resume}>{status==='tracking'?<><Pause size={24} fill="currentColor"/>PAUSE</>:<><Play size={24} fill="currentColor"/>RESUME</>}</button>
       <button className="round-btn end" onClick={finish}><Square size={22} fill="currentColor"/>END</button></>}
     </div>
     {status==='finished'&&<button className="reset-btn" onClick={reset}><RotateCcw size={14}/> New session</button>}
     <p className="helper">Keep this page open and the screen on while tracking.</p>
     
    </div>
    <div className="panel map-panel"><div className="map-heading"><div><p className="eyebrow">YOUR ROUTE</p><h2>Live GPS map</h2></div><span className="map-pin"><MapPin size={16}/></span></div><div className="map-canvas"><div id="route-map"/>{!points.length&&<div className="map-placeholder"><LocateFixed size={24}/><span>Your route will appear here</span><small>Start a session to begin GPS tracking</small></div>}</div><div className="map-foot"><span><span className="legend-dot"></span> Recorded route</span><span>GPS powered</span></div></div>
   </section>
   <section className="panel history-panel"><div className="history-head"><div><p className="eyebrow">YOUR JOURNEY</p><h2>Recent activities</h2></div><span className="history-count">{sessions.length} saved</span></div>
    {sessions.length===0?<div className="empty-state"><div className="empty-icon"><Footprints size={22}/></div><div><strong>Your first activity starts here</strong><p>Complete a walk or run and it will show up here.</p></div></div>:<div className="session-list">{sessions.map(s=><div className="session-row" key={s.id}><button className="session-open" onClick={()=>setOpenId(s.id)}><div className="session-symbol">{s.kind==='Run'?<Activity size={18}/>:<Footprints size={18}/>}</div><div className="session-info"><strong>{s.kind}</strong><span>{s.date}</span></div><div className="session-stat"><strong>{fmtDistance(s.distance)} km</strong><span>{fmtTime(s.seconds)}{s.steps!=null&&` · ${s.steps} steps`}</span></div><ArrowUpRight size={17} className="row-arrow"/></button><button className="text-btn danger" onClick={()=>remove(s.id)}>Delete</button></div>)}</div>}
   </section>
   <footer>RUNTRACK <span>·</span> MOVE AT YOUR OWN PACE <span>·</span> PHASE 01</footer>
  </main>
  {open&&<SessionDetail title={open.kind} date={open.date} route={open.route} onClose={()=>setOpenId(null)} onDelete={()=>remove(open.id)} stats={[['STEPS',open.steps?.toLocaleString()??'--'],['DISTANCE',`${fmtDistance(open.distance)} km`],['TIME',fmtTime(open.seconds)],['PACE',`${open.pace} /km`]]}/>}
 </div>;
}