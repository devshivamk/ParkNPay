import { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { MapPin, Star, LocateFixed, Heart, SlidersHorizontal } from 'lucide-react';
import { api, asset } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import useLiveAvailability from '../../hooks/useLiveAvailability.js';
import MapView from '../../components/MapView.jsx';
import { State, Empty, useAction, useToast } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { FACILITIES, VEHICLE_TYPES, inr } from '../../utils/format.js';

export default function Search({ mapOnly = false }) {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const [homeCity, setHomeCity] = useState(!params.has('q') && user?.role === 'customer' ? user.city || '' : '');
  const [form, setForm] = useState({ q: params.get('q') || homeCity, vehicleType: '', facilities: [], sort: '' });
  const [applied, setApplied] = useState(form);
  const [pos, setPos] = useState(null);
  const [more, setMore] = useState(false);
  const act = useAction();
  const toast = useToast();

  const query = new URLSearchParams(Object.entries({ ...applied, city: homeCity, facilities: applied.facilities.join(','), ...(pos && { lat: pos[0], lng: pos[1] }) }).filter(([, v]) => v !== ''));
  const { data, loading, error, reload } = useFetch(`/parking?${query}`);
  const favs = useFetch(user?.role === 'customer' ? '/users/favourites' : null, { initial: [] });
  const list = data || [];
  useLiveAvailability(list.map((l) => l._id), useCallback(() => reload(), [reload]));

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const apply = (next) => { setForm(next); setApplied(next); };
  const locate = () => {
    if (!navigator.geolocation) return toast('Location is not supported on this device', 'error');
    return navigator.geolocation.getCurrentPosition(
      (p) => { setPos([p.coords.latitude, p.coords.longitude]); setHomeCity(''); apply({ ...form, q: '', sort: 'distance' }); },
      () => toast('Allow location access to find parking near you', 'error'),
    );
  };

  return (
    <div>
      <h1 className="mb-3 text-xl font-bold">{mapOnly ? 'Live Parking Map' : 'Nearby Parking Locations'}</h1>
      <form className="mb-4 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); setHomeCity(''); setApplied(form); }}>
        <div className="relative min-w-48 flex-1">
          <MapPin size={16} className="absolute left-3 top-2.5 text-brand" />
          <input aria-label="City, area, landmark or PIN code" className="input !pl-9" placeholder="City, area, landmark or PIN code" value={form.q} onChange={set('q')} />
        </div>
        <select aria-label="Vehicle type" className="input !w-auto" value={form.vehicleType} onChange={set('vehicleType')}>
          <option value="">All Types</option>{Object.entries(VEHICLE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select aria-label="Sort by" className="input !w-auto" value={form.sort} onChange={(e) => apply({ ...form, sort: e.target.value })}>
          <option value="">Sort: {pos ? 'Distance' : 'Rating'}</option><option value="price">Price</option><option value="rating">Rating</option>{pos && <option value="distance">Distance</option>}
        </select>
        <button type="button" className="btn-outline" onClick={() => setMore(!more)}><SlidersHorizontal size={15} />Facilities{form.facilities.length > 0 && ` (${form.facilities.length})`}</button>
        <button type="button" className="btn-outline" onClick={locate}><LocateFixed size={15} />Near me</button>
        <button type="submit" className="btn-primary">Search</button>
      </form>
      {more && (
        <div className="card mb-4 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {FACILITIES.map((f) => (
            <label key={f} className="flex items-center gap-1.5"><input type="checkbox" checked={form.facilities.includes(f)} onChange={(e) => apply({ ...form, facilities: e.target.checked ? [...form.facilities, f] : form.facilities.filter((x) => x !== f) })} />{f}</label>
          ))}
        </div>
      )}
      <State loading={loading && !data} error={error}>
        <div className={mapOnly ? '' : 'grid gap-4 xl:grid-cols-[1.1fr_1fr]'}>
          {!mapOnly && (
            <div className="space-y-3">
              {!list.length && <Empty>No parking matches your search.</Empty>}
              {list.map((l) => (
                <article key={l._id} className="card flex gap-3 !p-3">
                  <img src={asset(l.images[0])} alt="" className="h-24 w-24 shrink-0 rounded-lg object-cover sm:w-28" />
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-bold">{l.parkingName}</h2>
                    <p className="flex items-center gap-1 text-xs text-slate-500"><Star size={13} className="fill-amber-400 text-amber-400" /><b className="text-ink">{l.rating || 'New'}</b> ({l.reviewCount} reviews)</p>
                    <p className="truncate text-xs text-slate-500">{l.distance != null ? `${l.distance} km • ` : ''}{l.area ? `${l.area}, ` : ''}{l.city}</p>
                    <p className={`mt-1 text-sm font-semibold ${l.available ? 'text-emerald-600' : 'text-red-600'}`}>Available: {l.available} / {l.total}</p>
                  </div>
                  <div className="flex flex-col items-end justify-between">
                    <span className="font-bold">{inr(l.price)}<span className="text-xs font-medium text-slate-500">/hr</span></span>
                    {user?.role === 'customer' && (
                      <button type="button" aria-label="Save to favourites" onClick={() => act(async () => { await api.post(`/users/favourites/${l._id}`); favs.reload(); })}>
                        <Heart size={18} className={favs.data?.some((f) => f._id === l._id) ? 'fill-red-500 text-red-500' : 'text-slate-400'} />
                      </button>
                    )}
                    <Link to={`/parking/${l._id}`} className="btn-primary btn-sm">View Details</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
          <MapView points={list} me={pos} className={mapOnly ? 'h-[70vh]' : 'h-80 xl:sticky xl:top-20 xl:h-[72vh]'} />
        </div>
      </State>
    </div>
  );
}
