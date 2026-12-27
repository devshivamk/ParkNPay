import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Car, Wallet, Star, Heart, CheckCircle2, Trash2, Pencil, Download } from 'lucide-react';
import { api, asset } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { State, Stat, Badge, Table, Tabs, Modal, Field, Empty, Stars, PageHeader, useAction } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { VEHICLE_TYPES, inr, date, dateTime, range, ticket, downloadSlip, title } from '../../utils/format.js';

export function Overview() {
  const { user } = useAuth();
  const { data: d, loading, error } = useFetch('/users/overview');
  return (
    <State loading={loading} error={error}>
      {d && <>
        <PageHeader heading={`Welcome, ${user.name.split(' ')[0]} 👋`} sub="Here's your parking summary"><Link to="/search" className="btn-primary">Find parking</Link></PageHeader>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat icon={Car} value={d.totalBookings} label="Total Bookings" />
          <Stat icon={Wallet} value={inr(d.totalSpent)} label="Total Spent" tone="green" />
          <Stat icon={Star} value={d.rating || '—'} label="Your Rating" tone="amber" />
          <Stat icon={Heart} value={d.favourites} label="Favorites" tone="red" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="card">
            <h2 className="mb-3 font-bold">Upcoming Booking</h2>
            {!d.upcoming.length && <Empty>No upcoming bookings.</Empty>}
            {d.upcoming.map((b) => (
              <div key={b._id} className="mb-2 flex gap-3 rounded-lg border border-slate-200 p-3">
                <img src={asset(b.parkingLocationId.images[0])} alt="" className="h-16 w-16 rounded-lg object-cover" />
                <div className="min-w-0 flex-1 text-sm">
                  <div className="flex justify-between gap-2"><b>{b.parkingLocationId.parkingName}</b><Badge value={b.bookingStatus} /></div>
                  <p className="text-xs text-slate-500">{range(b)} • Slot {b.parkingSlotId.slotNumber}</p>
                  <div className="text-right"><Link to={`/booking/${b._id}`} className="btn-primary btn-sm">View Details</Link></div>
                </div>
              </div>
            ))}
          </div>
          <div className="card">
            <h2 className="mb-3 font-bold">Recent Activity</h2>
            {!d.activity.length && <Empty>No activity yet.</Empty>}
            {d.activity.map((n) => <div key={n._id} className="mb-3 flex gap-3 text-sm"><CheckCircle2 className="shrink-0 text-emerald-500" /><div><b>{n.title}</b><p className="text-xs text-slate-500">{n.message}</p></div></div>)}
          </div>
        </div>
      </>}
    </State>
  );
}

export function MyBookings() {
  const [tab, setTab] = useState('upcoming');
  const { data, loading, error, reload } = useFetch(`/bookings?status=${tab}`, { initial: [] });
  const act = useAction();
  const [reviewing, setReviewing] = useState(null);
  const [review, setReview] = useState({ rating: 5, comment: '' });

  const cancel = (b) => {
    if (window.confirm(`Cancel booking ${b.bookingId}? Refunds follow the parking's cancellation policy.`)) {
      act(async () => { const r = await api.put(`/bookings/${b._id}/cancel`); reload(); return r; }, 'Booking cancelled. Check Payments for refund status.');
    }
  };
  return (
    <>
      <PageHeader heading="My Bookings" />
      <Tabs options={[['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled']]} value={tab} onChange={setTab} />
      <State loading={loading} error={error}>
        <Table rows={data} columns={[
          { head: 'Booking', cell: (b) => <Link className="font-semibold text-brand" to={`/booking/${b._id}`}>{b.bookingId}</Link> },
          { head: 'Parking', cell: (b) => <>{b.parkingLocationId?.parkingName}<div className="text-xs text-slate-500">Slot {b.parkingSlotId?.slotNumber} • {b.vehicleNumber}</div></> },
          { head: 'When', cell: range },
          { head: 'Amount', cell: (b) => inr(b.finalAmount) },
          { head: 'Status', cell: (b) => <Badge value={b.bookingStatus} /> },
          { head: 'Actions', cell: (b) => <div className="flex flex-wrap gap-1">
            {['pending_payment', 'payment_due'].includes(b.bookingStatus) && <Link to={`/pay/${b._id}`} className="btn-primary btn-sm">Pay</Link>}
            {['confirmed', 'active'].includes(b.bookingStatus) && <button type="button" className="btn-outline btn-sm" onClick={() => ticket(b)}>Ticket</button>}
            {['pending_payment', 'confirmed'].includes(b.bookingStatus) && <button type="button" className="btn-danger btn-sm" onClick={() => cancel(b)}>Cancel</button>}
            {b.bookingStatus === 'completed' && <>
              <button type="button" className="btn-outline btn-sm" onClick={() => { setReview({ rating: 5, comment: '' }); setReviewing(b); }}>Rate</button>
              <button type="button" className="btn-outline btn-sm" onClick={() => downloadSlip(`receipt-${b.bookingId}`, 'Payment receipt', [['Booking ID', b.bookingId], ['Parking', b.parkingLocationId.parkingName], ['Vehicle', b.vehicleNumber], ['Entry', dateTime(b.actualEntryTime)], ['Exit', dateTime(b.actualExitTime)], ['Parking charge', `Rs. ${b.baseAmount}`], ['Discount', `Rs. ${b.discount}`], ['Extra time', `Rs. ${b.extraCharges}`], ['Total', `Rs. ${b.finalAmount}`]])}><Download size={13} />Receipt</button>
            </>}
          </div> },
        ]} />
      </State>
      {reviewing && (
        <Modal heading={`Rate ${reviewing.parkingLocationId.parkingName}`} onClose={() => setReviewing(null)}>
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post('/reviews', { ...review, bookingId: reviewing._id }), 'Thanks for your review')) setReviewing(null); }}>
            <Stars value={review.rating} size={30} onChange={(rating) => setReview({ ...review, rating })} />
            <Field label="Comment"><textarea className="input" rows={3} maxLength={600} value={review.comment} onChange={(e) => setReview({ ...review, comment: e.target.value })} /></Field>
            <button type="submit" className="btn-primary w-full">Submit review</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Vehicles() {
  const { data, loading, error, reload } = useFetch('/vehicles', { initial: [] });
  const act = useAction();
  const [form, setForm] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const { _id, vehicleNumber, vehicleType, vehicleName, vehicleColor } = form;
    const body = { vehicleNumber, vehicleType, vehicleName, vehicleColor };
    if (await act(() => (_id ? api.put(`/vehicles/${_id}`, body) : api.post('/vehicles', body)), 'Vehicle saved')) { setForm(null); reload(); }
  };
  return (
    <>
      <PageHeader heading="My Vehicles"><button type="button" className="btn-primary" onClick={() => setForm({ vehicleType: 'four_wheeler', vehicleNumber: '', vehicleName: '', vehicleColor: '' })}>Add vehicle</button></PageHeader>
      <State loading={loading} error={error}>
        {!data.length && <Empty>No vehicles yet.</Empty>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((v) => (
            <div key={v._id} className="card flex items-center gap-3">
              <span className="rounded-lg bg-brand-light p-3 text-brand"><Car /></span>
              <div className="flex-1"><b>{v.vehicleNumber}</b><p className="text-xs text-slate-500">{[v.vehicleName, v.vehicleColor, VEHICLE_TYPES[v.vehicleType]].filter(Boolean).join(' • ')}</p></div>
              <button type="button" aria-label="Edit" onClick={() => setForm(v)}><Pencil size={16} /></button>
              <button type="button" aria-label="Delete" className="text-red-500" onClick={() => window.confirm('Remove this vehicle?') && act(async () => { await api.delete(`/vehicles/${v._id}`); reload(); })}><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
      </State>
      {form && (
        <Modal heading="Vehicle" onClose={() => setForm(null)}>
          <form className="space-y-3" onSubmit={save}>
            <Field label="Registration number"><input className="input" required value={form.vehicleNumber} onChange={set('vehicleNumber')} placeholder="MH 12 AB 1234" /></Field>
            <Field label="Category"><select className="input" value={form.vehicleType} onChange={set('vehicleType')}>{Object.entries(VEHICLE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Model name"><input className="input" value={form.vehicleName || ''} onChange={set('vehicleName')} /></Field>
            <Field label="Colour"><input className="input" value={form.vehicleColor || ''} onChange={set('vehicleColor')} /></Field>
            <button type="submit" className="btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Favourites() {
  const { data, loading, error, reload } = useFetch('/users/favourites', { initial: [] });
  const act = useAction();
  return (
    <>
      <PageHeader heading="Favourite Parking" />
      <State loading={loading} error={error}>
        {!data.length && <Empty>Tap the heart on a parking to save it here.</Empty>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.map((l) => (
            <div key={l._id} className="card">
              <img src={asset(l.images[0])} alt="" className="h-36 w-full rounded-lg object-cover" />
              <h2 className="mt-2 font-bold">{l.parkingName}</h2><p className="text-xs text-slate-500">{l.address}, {l.city}</p>
              <div className="mt-3 flex gap-2"><Link className="btn-primary btn-sm" to={`/parking/${l._id}`}>View Details</Link>
                <button type="button" className="btn-danger btn-sm" onClick={() => act(async () => { await api.post(`/users/favourites/${l._id}`); reload(); })}>Remove</button></div>
            </div>
          ))}
        </div>
      </State>
    </>
  );
}

export function Payments() {
  const { data, loading, error } = useFetch('/payments/history', { initial: [] });
  return (
    <>
      <PageHeader heading="Payment History" sub="Transactions, receipts and refund status" />
      <State loading={loading} error={error}>
        <Table rows={data} columns={[
          { head: 'Date', cell: (p) => date(p.createdAt) },
          { head: 'For', cell: (p) => (p.purpose === 'subscription' ? 'Parking pass' : p.bookingId?.bookingId) },
          { head: 'Parking', cell: (p) => p.parkingLocationId?.parkingName },
          { head: 'Method', cell: (p) => title(p.paymentMethod) },
          { head: 'Amount', cell: (p) => inr(p.amount) },
          { head: 'Status', cell: (p) => <Badge value={p.paymentStatus} /> },
          { head: 'Refund', cell: (p) => (p.refundStatus === 'none' ? '—' : <>{inr(p.refundAmount)} <Badge value={p.refundStatus} /></>) },
          { head: '', cell: (p) => p.paymentStatus === 'success' && <button type="button" className="btn-outline btn-sm" onClick={() => downloadSlip(`receipt-${p.transactionId}`, 'Payment receipt', [['Transaction', p.transactionId], ['Date', dateTime(p.createdAt)], ['Parking', p.parkingLocationId?.parkingName], ['Booking', p.bookingId?.bookingId || 'Parking pass'], ['Method', title(p.paymentMethod)], ['Amount', `Rs. ${p.amount}`], ['Refunded', `Rs. ${p.refundAmount}`]])}>Receipt</button> },
        ]} />
      </State>
    </>
  );
}

export function Passes() {
  const { data, loading, error } = useFetch('/subscriptions', { initial: [] });
  return (
    <>
      <PageHeader heading="My Passes" sub="Weekly and monthly passes. Buy one from any parking's page." />
      <State loading={loading} error={error}>
        <Table rows={data} empty="No passes yet." columns={[
          { head: 'Parking', cell: (s) => <Link className="font-semibold text-brand" to={`/parking/${s.parkingLocationId?._id}`}>{s.parkingLocationId?.parkingName}</Link> },
          { head: 'Pass', cell: (s) => `${title(s.subscriptionType)} • ${VEHICLE_TYPES[s.vehicleType]}` },
          { head: 'Valid', cell: (s) => `${date(s.startDate)} – ${date(s.endDate)}` },
          { head: 'Paid', cell: (s) => inr(s.amount) },
          { head: 'Status', cell: (s) => <Badge value={s.subscriptionStatus} /> },
          { head: '', cell: (s) => <Link className="btn-outline btn-sm" to={`/parking/${s.parkingLocationId?._id}`}>Renew</Link> },
        ]} />
      </State>
    </>
  );
}

export function MyReviews() {
  const { data, loading, error, reload } = useFetch('/reviews/mine', { initial: [] });
  const act = useAction();
  return (
    <>
      <PageHeader heading="Reviews and Ratings" sub="Rate a parking from your completed bookings." />
      <State loading={loading} error={error}>
        {!data.length && <Empty>You have not written any reviews.</Empty>}
        <div className="space-y-2">{data.map((r) => (
          <div key={r._id} className="card flex justify-between gap-3">
            <div><b>{r.parkingLocationId?.parkingName}</b> <Stars value={r.rating} size={14} /><p className="text-sm text-slate-600">{r.comment}</p><span className="text-xs text-slate-400">{date(r.createdAt)}</span></div>
            <button type="button" aria-label="Delete review" className="text-red-500" onClick={() => act(async () => { await api.delete(`/reviews/${r._id}`); reload(); }, 'Review removed')}><Trash2 size={16} /></button>
          </div>
        ))}</div>
      </State>
    </>
  );
}
