import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { Activity, ArrowUpRight, Clock3, Footprints, LocateFixed, MapPin, Pause, Play, Route, RotateCcw, ShieldCheck, Square, Timer, TrendingUp } from 'lucide-react';

type Point = { lat: number; lng: number; accuracy: number; at: number };
type Session = { id: string; kind: 'Run' | 'Walk'; date: string; distance: number; seconds: number; pace: string };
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
 const [points,setPoints]=useState<Point[]>([]);
 const [gps,setGps]=useState<'off'|'searching'|'ready'|'error'>('off');
 const [gpsMessage,setGpsMessage]=useState('Location access is needed to record your route.');
 const [sessions,setSessions]=useState<Session[]>(()=>{try{return JSON.parse(localStorage.getItem(savedKey)||'[]')}catch{return[]}});
 const watchId=useRef<number|null>(null), timer=useRef<number|null>(null), mapRef=useRef<L.Map|null>(null), lineRef=useRef<L.Polyline|null>(null), markerRef=useRef<L.CircleMarker|null>(null), lastPoint=useRef<Point|null>(null);
 const elapsed=useMemo(()=>fmtTime(seconds),[seconds]);
 useEffect(()=>{localStorage.setItem(savedKey,JSON.stringify(sessions))},[sessions]);
 useEffect(()=>{
  if(status==='tracking'){timer.current=window.setInterval(()=>setSeconds(v=>v+1),1000)}
  else if(timer.current!==null){window.clearInterval(timer.current);timer.current=null}
  return ()=>{if(timer.current!==null)window.clearInterval(timer.current)};
 },[status]);
 useEffect(()=>{
  const el=document.getElementById('route-map'); if(!el||mapRef.current)return;
  const map=L.map(el,{zoomControl:false}).setView([13.0827,80.2707],13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'&copy; OpenStreetMap contributors',maxZoom:19}).addTo(map);
  L.control.zoom({position:'bottomright'}).addTo(map);
  mapRef.current=map; lineRef.current=L.polyline([],{color:'#b6f36a',weight:5,lineCap:'round'}).addTo(map);
  return ()=>{map.remove();mapRef.current=null};
 },[]);
 useEffect(()=>{
  if(!mapRef.current||!points.length)return;
  const latlngs=points.map(p=>[p.lat,p.lng] as L.LatLngTuple);
  lineRef.current?.setLatLngs(latlngs);
  const p=points[points.length-1];
  if(markerRef.current)markerRef.current.setLatLng([p.lat,p.lng]); else markerRef.current=L.circleMarker([p.lat,p.lng],{radius:7,color:'#101812',weight:3,fillColor:'#b6f36a',fillOpacity:1}).addTo(mapRef.current);
  mapRef.current.setView([p.lat,p.lng],Math.max(mapRef.current.getZoom(),16));
 },[points]);
 const stopGPS=()=>{if(watchId.current!==null){navigator.geolocation.clearWatch(watchId.current);watchId.current=null}};
 const startGPS=()=>{
  if(!('geolocation' in navigator)){setGps('error');setGpsMessage('This browser does not support GPS location.');return false}
  if(!window.isSecureContext){setGps('error');setGpsMessage('GPS requires HTTPS or localhost. Open the deployed site over HTTPS.');return false}
  setGps('searching');setGpsMessage('Waiting for an accurate GPS signal…');
  watchId.current=navigator.geolocation.watchPosition(pos=>{
   const p:Point={lat:pos.coords.latitude,lng:pos.coords.longitude,accuracy:pos.coords.accuracy,at:Date.now()};
   setGps(pos.coords.accuracy<=50?'ready':'searching');setGpsMessage(`GPS accuracy ±${Math.round(pos.coords.accuracy)} m`);
   setPoints(old=>{
    const prev=lastPoint.current;
    if(prev && p.accuracy<=50 && distanceBetween(prev,p)>=2){setMeters(d=>d+distanceBetween(prev,p));lastPoint.current=p;return [...old,p]}
    if(!prev){lastPoint.current=p;return [...old,p]}
    if(p.accuracy<=50 && distanceBetween(prev,p)<2){return old}
    return old;
   });
  },err=>{setGps('error');setGpsMessage(err.code===1?'Location permission was denied. Allow location access in browser settings.':err.code===2?'GPS position is unavailable. Try moving to an open area.':'GPS request timed out. Try again.');stopGPS();setStatus('paused')},{enableHighAccuracy:true,maximumAge:1000,timeout:15000});
  return true;
 };
 const begin=()=>{setSeconds(0);setMeters(0);setPoints([]);lastPoint.current=null; if(startGPS())setStatus('tracking')};
 const pause=()=>{stopGPS();setStatus('paused');setGpsMessage('Tracking paused.')};
 const resume=()=>{if(startGPS())setStatus('tracking')};
 const finish=()=>{
  stopGPS();setStatus('finished');
  if(meters>0||seconds>0){const s:Session={id:String(Date.now()),kind,date:new Date().toLocaleString(),distance:meters,seconds,pace:paceText(seconds,meters)};setSessions(prev=>[s,...prev].slice(0,20))}
 };
 const reset=()=>{stopGPS();setStatus('idle');setSeconds(0);setMeters(0);setPoints([]);lastPoint.current=null;setGps('off');setGpsMessage('Location access is needed to record your route.');lineRef.current?.setLatLngs([]);if(markerRef.current){markerRef.current.remove();markerRef.current=null}};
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
     <div className="live-metrics"><div><span>DISTANCE</span><strong>{fmtDistance(meters)}</strong><small>km</small></div><div><span>TIME</span><strong className="time-value">{elapsed}</strong></div><div><span>PACE</span><strong>{paceText(seconds,meters)}</strong><small>min/km</small></div></div>
     <div className="gps-state"><span className={`gps-dot ${gps}`}></span><span>{gpsMessage}</span></div>
     <div className="controls">
      {status==='idle'||status==='finished'?<button className="primary-btn" onClick={begin}><Play size={18} fill="currentColor"/> Start {kind.toLowerCase()}</button>:status==='tracking'?<><button className="primary-btn" onClick={pause}><Pause size={18} fill="currentColor"/> Pause</button><button className="finish-btn" onClick={finish}><Square size={16} fill="currentColor"/> Finish</button></>:<><button className="primary-btn" onClick={resume}><Play size={18} fill="currentColor"/> Resume</button><button className="finish-btn" onClick={finish}><Square size={16} fill="currentColor"/> Finish</button></>}
      {status==='finished'&&<button className="reset-btn" onClick={reset}><RotateCcw size={16}/> New session</button>}
     </div>
     <p className="helper"><ShieldCheck size={14}/> Your activity history is saved on this device.</p>
    </div>
    <div className="panel map-panel"><div className="map-heading"><div><p className="eyebrow">YOUR ROUTE</p><h2>Live GPS map</h2></div><span className="map-pin"><MapPin size={16}/></span></div><div id="route-map" className="map-canvas"><div className="map-placeholder"><LocateFixed size={24}/><span>Your route will appear here</span><small>Start a session to begin GPS tracking</small></div></div><div className="map-foot"><span><span className="legend-dot"></span> Recorded route</span><span>GPS powered</span></div></div>
   </section>
   <section className="panel history-panel"><div className="history-head"><div><p className="eyebrow">YOUR JOURNEY</p><h2>Recent activities</h2></div><span className="history-count">{sessions.length} saved</span></div>
    {sessions.length===0?<div className="empty-state"><div className="empty-icon"><Footprints size={22}/></div><div><strong>Your first activity starts here</strong><p>Complete a walk or run and it will show up here.</p></div></div>:<div className="session-list">{sessions.slice(0,5).map(s=><div className="session-row" key={s.id}><div className="session-symbol">{s.kind==='Run'?<Activity size={18}/>:<Footprints size={18}/>}</div><div className="session-info"><strong>{s.kind}</strong><span>{s.date}</span></div><div className="session-stat"><strong>{fmtDistance(s.distance)} km</strong><span>{fmtTime(s.seconds)}</span></div><ArrowUpRight size={17} className="row-arrow"/></div>)}</div>}
   </section>
   <footer>RUNTRACK <span>·</span> MOVE AT YOUR OWN PACE <span>·</span> PHASE 01</footer>
  </main>
 </div>;
}