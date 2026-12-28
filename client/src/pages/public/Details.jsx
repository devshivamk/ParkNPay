import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, MapPin, Clock, Car, CircleParking, Lock, Navigation, Heart } from 'lucide-react';
import { api, asset } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import useLiveAvailability from '../../hooks/useLiveAvailability.js';
import MapView, { directionsUrl } from '../../components/MapView.jsx';
import { State, Stars, useAction, useToast } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { VEHICLE_TYPES, clockTime, inr, date } from '../../utils/format.js';

export default function Details() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const act = useAction();
  const toast = useToast();
  const { data: l, loading, error, reload } = useFetch(`/parking/${id}`);
  const reviews = useFetch(`/reviews/${id}`, { initial: [] });
  const offers = useFetch(`/coupons/for/${id}`, { initial: [] });
  const [photo, setPhoto] = useState(0);
  const [all, setAll] = useState(false);
  const [pass, setPass] = useState({ vehicleType: 'four_wheeler', subscriptionType: 'monthly' });
  useLiveAvailability([id], useCallback(() => reload(), [reload]));

  const buyPass = async () => {
    if (user?.role !== 'customer') return navigate('/login', { state: { from: `/parking/${id}` } });
    const sub = await act(() => api.post('/subscriptions', { ...pass, parkingLocationId: id }));
    if (sub) navigate(`/customer/pay-pass/${sub._id}?amount=${sub.amount}`);
    return null;
  };

  return (
    <State loading={loading && !l} error={error}>
      {l && (
        <div>
          <button type="button" onClick={() => navigate(-1)} className="mb-3 flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={16} />Back</button>
          <div className="card grid gap-6 !p-5 lg:grid-cols-[2fr_3fr]">
            <div>
              <img src={asset(l.images[photo])} alt={l.parkingName} className="h-64 w-full rounded-lg object-cover" />
              <div className="mt-2 grid grid-cols-4 gap-2">
                {l.images.slice(0, 8).map((src, i) => <button type="button" key={i} onClick={() => setPhoto(i)}><img src={asset(src)} alt="" className={`h-14 w-full rounded-md object-cover ${i === photo ? 'ring-2 ring-brand' : ''}`} /></button>)}
              </div>
              <MapView points={[l]} className="mt-4 h-48" />
              <a className="btn-outline mt-2 w-full" href={directionsUrl(l)} target="_blank" rel="noreferrer"><Navigation size={15} />Navigate</a>
            </div>
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h1 className="text-2xl font-bold">{l.parkingName}</h1>
                  <p className="flex items-center gap-2 text-sm text-slate-500"><Stars value={l.rating} /><b className="text-ink">{l.rating || 'New'}</b>({l.reviewCount} reviews)</p>
                  <p className="mt-1 flex items-center gap-1 text-sm"><MapPin size={15} />{l.address}, {l.city} - {l.pincode}</p>
                  <p className="flex items-center gap-1 text-sm text-slate-500"><Clock size={15} />{l.openingTime === '00:00' && l.closingTime >= '23:59' ? 'Open 24 hours' : `${clockTime(l.openingTime)} – ${clockTime(l.closingTime)}`}</p>
                </div>
                <div className="text-right">
                  <span className="text-3xl font-extrabold text-emerald-600">{inr(l.price)}</span><span className="text-sm font-semibold">/hr</span>
                  {user?.role === 'customer' && <button type="button" className="mt-1 flex items-center gap-1 text-xs font-semibold text-brand" onClick={() => act(() => api.post(`/users/favourites/${id}`), 'Favourites updated')}><Heart size={13} />Favourite</button>}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {(all ? l.facilities : l.facilities.slice(0, 4)).map((f) => <span key={f} className="chip">{f}</span>)}
                {l.facilities.length > 4 && <button type="button" className="chip" onClick={() => setAll(!all)}>{all ? 'Less' : `+${l.facilities.length - 4} more`}</button>}
              </div>
              <div>
                <h2 className="mb-2 font-bold">Available Slots <span className="text-xs font-normal text-slate-500">live • {l.total} total</span></h2>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[[Car, l.available, 'Available', 'text-emerald-600'], [CircleParking, l.booked, 'Booked', 'text-red-600'], [CircleParking, l.occupied, 'Occupied', 'text-red-600'], [Lock, l.reserved, 'Reserved', 'text-amber-600']].map(([Icon, n, label, tone]) => (
                    <div key={label} className="flex items-center justify-center gap-3 rounded-lg border border-slate-200 p-3"><Icon className={tone} /><div><b className="block text-lg leading-none">{n}</b><span className="text-xs text-slate-500">{label}</span></div></div>
                  ))}
                </div>
              </div>
              <div><h2 className="font-bold">About this Parking</h2><p className="text-sm text-slate-600">{l.description || 'No description yet.'}</p></div>
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Vehicle</th><th>Hour</th><th>Day</th><th>Overnight</th><th>Week</th><th>Month</th></tr></thead>
                <tbody>{l.vehicleTypes.map((t) => {
                  const r = l.pricing?.rates?.[t] || l.rates;
                  return <tr key={t} className="border-t border-slate-100"><td className="py-1.5 font-medium">{VEHICLE_TYPES[t]}</td><td>{inr(r.hourly)}</td><td>{inr(r.daily)}</td><td>{inr(r.overnight)}</td><td>{inr(r.weekly)}</td><td>{inr(r.monthly)}</td></tr>;
                })}</tbody>
              </table>
              {offers.data.length > 0 && <div className="flex flex-wrap gap-2">{offers.data.map((o) => <button type="button" key={o.couponCode} className="chip !bg-emerald-50 !text-emerald-700" onClick={() => { navigator.clipboard?.writeText(o.couponCode); toast(`${o.couponCode} copied`); }}>{o.couponCode}: {o.discountType === 'percent' ? `${o.discountValue}%` : inr(o.discountValue)} off above {inr(o.minimumAmount)}</button>)}</div>}
              {(!user || user.role === 'customer') && <Link to={user ? `/book/${id}` : '/login'} state={{ from: `/book/${id}` }} className="btn-primary w-full !py-3">Book Now <ArrowRight size={17} /></Link>}
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-brand-light p-3 text-sm">
                <b>Parking pass:</b>
                <select aria-label="Pass vehicle type" className="input !w-auto" value={pass.vehicleType} onChange={(e) => setPass({ ...pass, vehicleType: e.target.value })}>{l.vehicleTypes.map((t) => <option key={t} value={t}>{VEHICLE_TYPES[t]}</option>)}</select>
                <select aria-label="Pass duration" className="input !w-auto" value={pass.subscriptionType} onChange={(e) => setPass({ ...pass, subscriptionType: e.target.value })}><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select>
                <button type="button" className="btn-outline" onClick={buyPass}>Buy pass</button>
              </div>
            </div>
          </div>
          <div className="card mt-4">
            <h2 className="mb-2 font-bold">Reviews</h2>
            {!reviews.data.length && <p className="text-sm text-slate-500">No reviews yet.</p>}
            <ul className="divide-y divide-slate-100">{reviews.data.map((r) => <li key={r._id} className="py-2 text-sm"><Stars value={r.rating} size={13} /> <b>{r.userId?.name}</b> <span className="text-xs text-slate-400">{date(r.createdAt)}</span><p className="text-slate-600">{r.comment}</p></li>)}</ul>
          </div>
        </div>
      )}
    </State>
  );
}
