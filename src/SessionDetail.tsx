import { useEffect, useRef } from 'react';
import L from 'leaflet';

export type SavedRoute = [number, number][][];
type Props = { title: string; date: string; stats: [string, string][]; route?: SavedRoute; onClose: () => void; onDelete: () => void };

export default function SessionDetail({ title, date, stats, route, onClose, onDelete }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const hasRoute = !!route?.some(s => s.length);
  useEffect(() => {
    if (!el.current || !route || !hasRoute) return;
    const map = L.map(el.current);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '&copy; OpenStreetMap contributors', maxZoom: 19 }).addTo(map);
    const line = L.polyline(route, { color: '#4f8f1f', weight: 5 }).addTo(map);
    const all = route.flat();
    map.fitBounds(line.getBounds(), { padding: [24, 24], maxZoom: 17 });
    L.circleMarker(all[0], { radius: 7, color: '#fff', fillColor: '#2e9e44', fillOpacity: 1 }).bindTooltip('Start').addTo(map);
    L.circleMarker(all[all.length - 1], { radius: 7, color: '#fff', fillColor: '#e0503c', fillOpacity: 1 }).bindTooltip('End').addTo(map);
    return () => { map.remove(); };
  }, [route, hasRoute]);
  return <div className="overlay" onClick={onClose}>
    <div className="detail panel" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}>
      <div className="history-head"><div><h2>{title}</h2><p className="detail-date">{date}</p></div><button className="text-btn" onClick={onClose}>Close</button></div>
      <div className="detail-stats">{stats.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
      {hasRoute ? <div ref={el} className="detail-map" /> : <p className="detail-date">No GPS route saved for this activity.</p>}
      <button className="text-btn danger" onClick={onDelete}>Delete record</button>
    </div>
  </div>;
}
