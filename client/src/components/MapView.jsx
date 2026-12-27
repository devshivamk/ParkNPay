import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
const PUNE = [18.5204, 73.8567];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const popup = (p) => `<b>${esc(p.parkingName)}</b><br/>₹${p.price}/hr • ${p.available} slots<br/><a href="/parking/${p._id}">View details</a>`;

let googlePromise;
const loadGoogle = () => (googlePromise ||= new Promise((resolve, reject) => {
  window.__pnpMaps = () => resolve(window.google.maps);
  const s = document.createElement('script');
  s.src = `https://maps.googleapis.com/maps/api/js?key=${KEY}&callback=__pnpMaps`;
  s.onerror = reject;
  document.head.appendChild(s);
}));

/** Google Maps when an API key is configured, OpenStreetMap otherwise. */
export default function MapView({ points = [], onPick, picked, me, className = 'h-96' }) {
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef([]);
  const pick = useRef(onPick);
  pick.current = onPick;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let dead = false;
    if (KEY) {
      loadGoogle().then((g) => {
        if (dead) return;
        map.current = new g.Map(el.current, { center: { lat: PUNE[0], lng: PUNE[1] }, zoom: 12 });
        map.current.addListener('click', (e) => pick.current?.(e.latLng.lat(), e.latLng.lng()));
        setReady(true);
      });
    } else {
      map.current = L.map(el.current).setView(PUNE, 12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap contributors', maxZoom: 19 }).addTo(map.current);
      map.current.on('click', (e) => pick.current?.(e.latlng.lat, e.latlng.lng));
      setReady(true);
    }
    return () => { dead = true; if (!KEY) map.current?.remove(); map.current = null; setReady(false); };
  }, []);

  const signature = JSON.stringify([points.map((p) => [p._id, p.available, p.price]), picked, me]);
  useEffect(() => {
    if (!ready || !map.current) return;
    const all = points.map((p) => ({ pos: [p.latitude, p.longitude], p }));
    if (picked?.[0] && picked?.[1]) all.push({ pos: picked.map(Number), label: '✓' });
    if (me) all.push({ pos: me, label: '●' });
    if (KEY) {
      const g = window.google.maps;
      layer.current.forEach((m) => m.setMap(null));
      const info = new g.InfoWindow();
      layer.current = all.map(({ pos, p, label }) => {
        const m = new g.Marker({ map: map.current, position: { lat: pos[0], lng: pos[1] }, label: label || 'P' });
        if (p) m.addListener('click', () => { info.setContent(popup(p)); info.open(map.current, m); });
        return m;
      });
      if (all.length > 1) { const b = new g.LatLngBounds(); all.forEach(({ pos }) => b.extend({ lat: pos[0], lng: pos[1] })); map.current.fitBounds(b); }
      else if (all.length) map.current.setCenter({ lat: all[0].pos[0], lng: all[0].pos[1] });
    } else {
      layer.current.forEach((m) => m.remove());
      layer.current = all.map(({ pos, p, label }) => {
        const icon = L.divIcon({ className: '', html: `<div class="pin ${p && !p.available ? 'full' : ''}"><span>${label || 'P'}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 34], popupAnchor: [0, -30] });
        const m = L.marker(pos, { icon }).addTo(map.current);
        if (p) m.bindPopup(popup(p));
        return m;
      });
      if (all.length > 1) map.current.fitBounds(all.map((a) => a.pos), { padding: [40, 40] });
      else if (all.length) map.current.setView(all[0].pos, 14);
    }
  }, [ready, signature]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={`w-full overflow-hidden rounded-xl ${className}`} />;
}
export const directionsUrl = (l) => `https://www.google.com/maps/dir/?api=1&destination=${l.latitude},${l.longitude}`;
