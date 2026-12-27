import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { api } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import useLiveAvailability from '../../hooks/useLiveAvailability.js';
import { State, Badge, Table, Modal, Field, Empty, Stars, PageHeader, useAction } from '../../components/ui.jsx';
import { VEHICLE_TYPES, date, dateTime, inr } from '../../utils/format.js';

function useMyLocation() {
  const { data, loading } = useFetch('/parking/mine', { initial: [] });
  const [params, setParams] = useSearchParams();
  const loc = data.find((l) => l._id === params.get('location')) || data[0];
  const picker = data.length > 0 && <select aria-label="Location" className="input !w-auto" value={loc._id} onChange={(e) => setParams({ location: e.target.value })}>{data.map((l) => <option key={l._id} value={l._id}>{l.parkingName}</option>)}</select>;
  return { list: data, loc, picker, loading };
}

export function Slots() {
  const { loc, picker, loading } = useMyLocation();
  const slots = useFetch(loc ? `/slots/${loc._id}` : null);
  const act = useAction();
  const [form, setForm] = useState({ prefix: 'A', start: 1, count: 10, floorNumber: 0, vehicleType: 'four_wheeler' });
  const [open, setOpen] = useState(null);
  useLiveAvailability([loc?._id], useCallback(() => slots.reload(), [slots.reload]));
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const slot = slots.data?.slots.find((s) => s._id === open);
  const change = (body) => act(async () => { await api.put(`/slots/${slot._id}`, body); slots.reload(); }, 'Slot updated');
  const tone = { available: 'border-emerald-300 bg-emerald-50 text-emerald-700', occupied: 'border-blue-300 bg-blue-100 text-blue-700', reserved: 'border-amber-300 bg-amber-50 text-amber-700', disabled: 'border-slate-200 bg-slate-100 text-slate-400' };

  return (
    <State loading={loading} error={slots.error}>
      <PageHeader heading="Manage Parking Slots" sub={slots.data && `${slots.data.total} total • ${slots.data.available} available • ${slots.data.occupied} occupied • ${slots.data.reserved} reserved • ${slots.data.disabled} disabled`}>{picker}</PageHeader>
      {!loc ? <Empty>Add a parking location first.</Empty> : <>
        <form className="card mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-6" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post('/slots', { ...form, parkingLocationId: loc._id }), 'Slots created')) slots.reload(); }}>
          <Field label="Prefix"><input className="input" value={form.prefix} onChange={set('prefix')} /></Field>
          <Field label="Start at"><input className="input" type="number" min={0} value={form.start} onChange={set('start')} /></Field>
          <Field label="How many"><input className="input" type="number" min={1} max={200} value={form.count} onChange={set('count')} /></Field>
          <Field label="Floor"><input className="input" type="number" value={form.floorNumber} onChange={set('floorNumber')} /></Field>
          <Field label="Category"><select className="input" value={form.vehicleType} onChange={set('vehicleType')}>{Object.entries(VEHICLE_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <button type="submit" className="btn-primary">Add slots</button>
        </form>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-10">
          {slots.data?.slots.map((s) => <button type="button" key={s._id} onClick={() => setOpen(s._id)} className={`rounded-lg border py-2 text-xs font-bold ${tone[s.state]}`}>{s.slotNumber}<span className="block text-[10px] font-medium">{s.state}</span></button>)}
        </div>
      </>}
      {slot && (
        <Modal heading={`Slot ${slot.slotNumber}`} onClose={() => setOpen(null)}>
          <p className="mb-3 text-sm">{VEHICLE_TYPES[slot.vehicleType]} • Floor {slot.floorNumber} • <Badge value={slot.state} /></p>
          <div className="mb-4 flex flex-wrap gap-2">
            {[['available', 'Mark available'], ['occupied', 'Mark occupied'], ['reserved', 'Reserve'], ['disabled', 'Disable']].map(([k, label]) => <button type="button" key={k} disabled={slot.slotStatus === k} className="btn-outline btn-sm" onClick={() => change({ slotStatus: k })}>{label}</button>)}
            <button type="button" className="btn-danger btn-sm" onClick={() => act(async () => { await api.delete(`/slots/${slot._id}`); setOpen(null); slots.reload(); }, 'Slot removed')}><Trash2 size={13} />Delete</button>
          </div>
          <h3 className="text-sm font-bold">Open bookings</h3>
          {!slot.bookings.length && <p className="text-sm text-slate-500">None.</p>}
          {slot.bookings.map((b) => <p key={b._id} className="border-t py-1 text-sm">{b.bookingId} • {b.vehicleNumber} • {dateTime(b.entryDateTime)}</p>)}
        </Modal>
      )}
    </State>
  );
}

export function Pricing() {
  const { loc, picker, loading } = useMyLocation();
  const act = useAction();
  const [p, setP] = useState(null);
  useEffect(() => {
    if (!loc) return;
    const x = loc.pricing || {};
    setP({
      rates: Object.fromEntries(Object.keys(VEHICLE_TYPES).map((t) => [t, x.rates?.[t] || loc.rates])),
      freeMinutes: x.freeMinutes ?? 15, weekendMultiplier: x.weekendMultiplier ?? 1, holidayMultiplier: x.holidayMultiplier ?? 1, extraTimeMultiplier: x.extraTimeMultiplier ?? 1.5,
      holidays: (x.holidays || []).join(', '), events: (x.events || []).map((e) => ({ ...e, from: e.from.slice(0, 10), to: e.to.slice(0, 10) })),
      peak: x.peakHours?.[0] || { start: 17, end: 21, multiplier: 1 }, demand: { enabled: false, threshold: 80, multiplier: 1.2, ...x.demand },
      cancellation: { fullRefundHours: 2, partialRefundPercent: 50, ...x.cancellation },
    });
  }, [loc?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const num = (label, value, onChange, step = 1) => <Field label={label}><input className="input" type="number" min={0} step={step} value={value ?? ''} onChange={(e) => onChange(e.target.value)} /></Field>;
  const save = (e) => {
    e.preventDefault();
    const { peak, holidays, events, ...rest } = p;
    act(() => api.put(`/parking/${loc._id}/pricing`, {
      ...rest, peakHours: Number(peak.multiplier) > 1 ? [peak] : [], holidays: holidays.split(/[\s,]+/).filter(Boolean),
      events: events.map((v) => ({ ...v, from: `${v.from}T00:00:00+05:30`, to: `${v.to}T23:59:59+05:30` })),
    }), 'Pricing saved');
  };
  const event = (i, k) => (e) => setP({ ...p, events: p.events.map((v, j) => (j === i ? { ...v, [k]: e.target.value } : v)) });

  return (
    <State loading={loading}>
      <PageHeader heading="Manage Pricing">{picker}</PageHeader>
      {!loc ? <Empty>Add a parking location first.</Empty> : p && (
        <form className="space-y-4" onSubmit={save}>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead className="text-left text-xs text-slate-500"><tr><th>Vehicle (₹)</th>{['Per hour', 'Per day', 'Overnight', 'Weekly pass', 'Monthly pass'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{loc.vehicleTypes.map((t) => <tr key={t}><td className="pr-3 font-medium">{VEHICLE_TYPES[t]}</td>{['hourly', 'daily', 'overnight', 'weekly', 'monthly'].map((k) => <td key={k} className="p-1"><input aria-label={`${VEHICLE_TYPES[t]} ${k}`} className="input" type="number" min={0} value={p.rates[t][k]} onChange={(e) => setP({ ...p, rates: { ...p.rates, [t]: { ...p.rates[t], [k]: e.target.value } } })} /></td>)}</tr>)}</tbody>
            </table>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="card grid grid-cols-2 gap-3">
              <h2 className="col-span-2 font-bold">Rules and dynamic pricing</h2>
              {num('Free minutes', p.freeMinutes, (v) => setP({ ...p, freeMinutes: v }))}
              {num('Extra-time multiplier', p.extraTimeMultiplier, (v) => setP({ ...p, extraTimeMultiplier: v }), 0.1)}
              {num('Weekend multiplier', p.weekendMultiplier, (v) => setP({ ...p, weekendMultiplier: v }), 0.1)}
              {num('Holiday multiplier', p.holidayMultiplier, (v) => setP({ ...p, holidayMultiplier: v }), 0.1)}
              <Field className="col-span-2" label="Holiday dates (YYYY-MM-DD, comma separated)"><input className="input" value={p.holidays} onChange={(e) => setP({ ...p, holidays: e.target.value })} /></Field>
              {num('Peak starts (hour)', p.peak.start, (v) => setP({ ...p, peak: { ...p.peak, start: v } }))}
              {num('Peak ends (hour)', p.peak.end, (v) => setP({ ...p, peak: { ...p.peak, end: v } }))}
              {num('Peak multiplier', p.peak.multiplier, (v) => setP({ ...p, peak: { ...p.peak, multiplier: v } }), 0.1)}
              <label className="col-span-2 flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={p.demand.enabled} onChange={(e) => setP({ ...p, demand: { ...p.demand, enabled: e.target.checked } })} />Raise price when demand is high</label>
              {num('When occupancy reaches %', p.demand.threshold, (v) => setP({ ...p, demand: { ...p.demand, threshold: v } }))}
              {num('Demand multiplier', p.demand.multiplier, (v) => setP({ ...p, demand: { ...p.demand, multiplier: v } }), 0.1)}
            </div>
            <div className="card space-y-3">
              <h2 className="font-bold">Cancellation policy</h2>
              <div className="grid grid-cols-2 gap-3">
                {num('Full refund if cancelled (hours before)', p.cancellation.fullRefundHours, (v) => setP({ ...p, cancellation: { ...p.cancellation, fullRefundHours: v } }))}
                {num('Refund % after that', p.cancellation.partialRefundPercent, (v) => setP({ ...p, cancellation: { ...p.cancellation, partialRefundPercent: v } }))}
              </div>
              <h2 className="pt-2 font-bold">Special event pricing</h2>
              {p.events.map((v, i) => (
                <div key={i} className="grid grid-cols-[1fr_1fr_1fr_70px_auto] gap-1">
                  <input aria-label="Event name" className="input" placeholder="Name" value={v.name} onChange={event(i, 'name')} />
                  <input aria-label="From" className="input" type="date" required value={v.from} onChange={event(i, 'from')} />
                  <input aria-label="To" className="input" type="date" required value={v.to} onChange={event(i, 'to')} />
                  <input aria-label="Multiplier" className="input" type="number" step={0.1} min={1} value={v.multiplier} onChange={event(i, 'multiplier')} />
                  <button type="button" aria-label="Remove event" onClick={() => setP({ ...p, events: p.events.filter((_, j) => j !== i) })}><Trash2 size={15} /></button>
                </div>
              ))}
              <button type="button" className="btn-outline btn-sm" onClick={() => setP({ ...p, events: [...p.events, { name: '', from: '', to: '', multiplier: 1.5 }] })}>Add event</button>
            </div>
          </div>
          <button type="submit" className="btn-primary w-full">Save pricing</button>
        </form>
      )}
    </State>
  );
}

export function Staff() {
  const list = useFetch('/owner/staff', { initial: [] });
  const locs = useFetch('/parking/mine', { initial: [] });
  const act = useAction();
  const [form, setForm] = useState(null);
  const [log, setLog] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    const { _id, name, email, phone, password, parkingLocationId, permissions } = form;
    const body = _id ? { name, phone, parkingLocationId, permissions, password: password || undefined } : { name, email, phone, password, parkingLocationId, permissions };
    if (await act(() => (_id ? api.put(`/owner/staff/${_id}`, body) : api.post('/owner/staff', body)), 'Staff saved')) { setForm(null); list.reload(); }
  };
  return (
    <>
      <PageHeader heading="Staff Management"><button type="button" className="btn-primary" disabled={!locs.data.length} onClick={() => setForm({ name: '', email: '', phone: '', password: '', parkingLocationId: locs.data[0]._id, permissions: ['scan'] })}>Add attendant</button></PageHeader>
      <State loading={list.loading} error={list.error}>
        <Table rows={list.data} empty="No attendants yet." columns={[
          { head: 'Name', cell: (s) => <>{s.name}<div className="text-xs text-slate-500">{s.email}</div></> },
          { head: 'Location', cell: (s) => s.parkingLocationId?.parkingName },
          { head: 'Permissions', cell: (s) => s.permissions.join(', ') },
          { head: 'Status', cell: (s) => <Badge value={s.isActive ? 'active' : 'blocked'} /> },
          { head: 'Actions', cell: (s) => <div className="flex gap-1">
            <button type="button" className="btn-outline btn-sm" onClick={() => setForm({ ...s, parkingLocationId: s.parkingLocationId?._id, password: '' })}>Edit</button>
            <button type="button" className="btn-outline btn-sm" onClick={() => setLog(s)}>Activity</button>
            <button type="button" className="btn-outline btn-sm" onClick={() => act(async () => { await api.put(`/owner/staff/${s._id}`, { isActive: !s.isActive }); list.reload(); })}>{s.isActive ? 'Disable' : 'Enable'}</button>
            <button type="button" className="btn-danger btn-sm" onClick={() => window.confirm(`Remove ${s.name}?`) && act(async () => { await api.delete(`/owner/staff/${s._id}`); list.reload(); })}>Remove</button>
          </div> },
        ]} />
      </State>
      {form && (
        <Modal heading={form._id ? 'Edit attendant' : 'New attendant'} onClose={() => setForm(null)}>
          <form className="space-y-3" onSubmit={save}>
            <Field label="Name"><input className="input" required value={form.name} onChange={set('name')} /></Field>
            {!form._id && <Field label="Login email"><input className="input" type="email" required value={form.email} onChange={set('email')} /></Field>}
            <Field label="Mobile"><input className="input" required pattern="[6-9][0-9]{9}" value={form.phone} onChange={set('phone')} /></Field>
            <Field label={form._id ? 'New password (optional)' : 'Password'}><input className="input" type="password" minLength={8} required={!form._id} value={form.password} onChange={set('password')} /></Field>
            <Field label="Assigned location"><select className="input" value={form.parkingLocationId} onChange={set('parkingLocationId')}>{locs.data.map((l) => <option key={l._id} value={l._id}>{l.parkingName}</option>)}</select></Field>
            <div className="flex gap-4 text-sm">{[['scan', 'QR scanning'], ['walkin', 'Walk-ins'], ['bookings', 'View bookings']].map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={form.permissions.includes(k)} onChange={(e) => setForm({ ...form, permissions: e.target.checked ? [...form.permissions, k] : form.permissions.filter((x) => x !== k) })} />{v}</label>)}</div>
            <button type="submit" className="btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
      {log && <Modal heading={`${log.name} — activity`} onClose={() => setLog(null)}>{!log.activity.length && <p className="text-sm">No activity yet.</p>}{[...log.activity].reverse().map((a, i) => <p key={i} className="border-b py-1 text-sm">{dateTime(a.at)} • {a.action} • {a.bookingId}</p>)}</Modal>}
    </>
  );
}

export function Offers({ admin }) {
  const list = useFetch('/coupons', { initial: [] });
  const locs = useFetch(admin ? null : '/parking/mine', { initial: [] });
  const act = useAction();
  const blank = { couponCode: '', discountType: 'percent', discountValue: 10, minimumAmount: 0, expiryDate: '', usageLimit: 100, parkingLocationId: '' };
  const [form, setForm] = useState(blank);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const input = (k, label, props) => <Field label={label}><input className="input" value={form[k]} onChange={set(k)} {...props} /></Field>;
  return (
    <>
      <PageHeader heading={admin ? 'Platform Coupons' : 'Offers and Discounts'} />
      <form className="card mb-4 grid grid-cols-2 items-end gap-3 md:grid-cols-4" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post('/coupons', { ...form, expiryDate: `${form.expiryDate}T23:59:59` }), 'Offer created')) { setForm(blank); list.reload(); } }}>
        {input('couponCode', 'Code', { required: true, pattern: '[A-Za-z0-9]{3,20}' })}
        <Field label="Type"><select className="input" value={form.discountType} onChange={set('discountType')}><option value="percent">Percent</option><option value="flat">Flat ₹</option></select></Field>
        {input('discountValue', 'Value', { type: 'number', min: 1, required: true })}
        {input('minimumAmount', 'Minimum amount', { type: 'number', min: 0 })}
        {input('expiryDate', 'Expires', { type: 'date', required: true })}
        {input('usageLimit', 'Usage limit', { type: 'number', min: 1 })}
        {!admin && <Field label="Location"><select className="input" value={form.parkingLocationId} onChange={set('parkingLocationId')}><option value="">All my locations</option>{locs.data.map((l) => <option key={l._id} value={l._id}>{l.parkingName}</option>)}</select></Field>}
        <button type="submit" className="btn-primary">Create</button>
      </form>
      <State loading={list.loading} error={list.error}>
        <Table rows={list.data} empty="No offers yet." columns={[
          { head: 'Code', cell: (c) => <b>{c.couponCode}</b> },
          { head: 'Discount', cell: (c) => (c.discountType === 'percent' ? `${c.discountValue}%` : inr(c.discountValue)) },
          { head: 'Applies to', cell: (c) => c.parkingLocationId?.parkingName || (c.ownerId ? 'All owner locations' : 'Platform-wide') },
          { head: 'Used', cell: (c) => `${c.usedCount}/${c.usageLimit}` },
          { head: 'Expires', cell: (c) => date(c.expiryDate) },
          { head: 'Status', cell: (c) => <button type="button" className="btn-outline btn-sm" onClick={() => act(async () => { await api.put(`/coupons/${c._id}/toggle`); list.reload(); })}>{c.isActive ? 'Active — disable' : 'Disabled — enable'}</button> },
        ]} />
      </State>
    </>
  );
}

export function OwnerReviews() {
  const { data, loading, error } = useFetch('/owner/reviews', { initial: [] });
  return (
    <>
      <PageHeader heading="Reviews and Feedback" />
      <State loading={loading} error={error}>
        {!data.length && <Empty>No reviews yet.</Empty>}
        <div className="grid gap-3 md:grid-cols-2">{data.map((r) => <div key={r._id} className="card"><Stars value={r.rating} /><p className="text-sm">{r.comment}</p><p className="text-xs text-slate-500">{r.userId?.name} • {r.parkingLocationId?.parkingName} • {date(r.createdAt)}</p></div>)}</div>
      </State>
    </>
  );
}
