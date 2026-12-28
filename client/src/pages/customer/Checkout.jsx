import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, ShieldCheck, CheckCircle2, MapPin, CalendarDays, Clock, Download } from 'lucide-react';
import { api } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import useLiveAvailability from '../../hooks/useLiveAvailability.js';
import { State, Field, Empty, useAction, useToast } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { VEHICLE_TYPES, dateTime, inr, inputTime, range, ticket } from '../../utils/format.js';

const slotColors = {
  available: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  reserved: 'border-amber-300 bg-amber-50 text-amber-800',
  booked: 'border-red-300 bg-red-50 text-red-700',
  occupied: 'border-red-300 bg-red-50 text-red-700',
  disabled: 'border-slate-200 bg-slate-100 text-slate-400',
};
const slotLabels = { available: 'Available', reserved: 'Reserved', booked: 'Booked', occupied: 'Occupied', disabled: 'Disabled' };

export function Book() {
  const { id } = useParams();
  const navigate = useNavigate();
  const act = useAction();
  const loc = useFetch(`/parking/${id}`);
  const vehicles = useFetch('/vehicles', { initial: [] });
  const [entry, setEntry] = useState(inputTime());
  const [exit, setExit] = useState(inputTime(new Date(Date.now() + 2 * 3600000)));
  const [vehicleId, setVehicleId] = useState('');
  const [slotId, setSlotId] = useState('');
  const [coupon, setCoupon] = useState('');
  const [discount, setDiscount] = useState(0);
  const [busy, setBusy] = useState(false);

  const vehicle = vehicles.data.find((v) => v._id === vehicleId) || vehicles.data[0];
  const valid = entry && exit && new Date(exit) > new Date(entry);
  const timeWindow = valid ? `from=${new Date(entry).toISOString()}&to=${new Date(exit).toISOString()}` : '';
  const avail = useFetch(valid ? `/parking/${id}/availability?${timeWindow}` : null);
  const quote = useFetch(valid && vehicle ? `/parking/${id}/quote?${timeWindow}&vehicleType=${vehicle.vehicleType}` : null);
  useLiveAvailability([id], useCallback(() => avail.reload(), [avail.reload]));
  useEffect(() => { setDiscount(0); setSlotId(''); }, [timeWindow, vehicle?.vehicleType]);

  const selectedSlot = avail.data?.slots.find((s) => s._id === slotId);
  const slotMatchesVehicle = selectedSlot?.vehicleType === vehicle?.vehicleType;
  const slot = selectedSlot?.state === 'available' && slotMatchesVehicle ? selectedSlot : undefined;
  const hourlyRate = loc.data?.pricing?.rates?.[selectedSlot?.vehicleType || vehicle?.vehicleType]?.hourly ?? loc.data?.rates?.hourly;
  const total = Math.max((quote.data?.amount || 0) - discount, 0);

  const confirm = async () => {
    setBusy(true);
    const b = await act(() => api.post('/bookings', { parkingSlotId: slotId, vehicleId: vehicle._id, entryDateTime: new Date(entry), expectedExitDateTime: new Date(exit), couponCode: discount ? coupon : undefined }));
    setBusy(false);
    if (b) navigate(b.bookingStatus === 'confirmed' ? `/booking/${b._id}` : `/pay/${b._id}`);
    else avail.reload();
  };

  return (
    <State loading={loc.loading || vehicles.loading} error={loc.error}>
      <button type="button" onClick={() => navigate(-1)} className="mb-3 flex items-center gap-1 text-sm font-semibold"><ArrowLeft size={16} />Back</button>
      <h1 className="mb-4 text-2xl font-bold">Book a slot at {loc.data?.parkingName}</h1>
      {!vehicles.data.length ? <Empty>Add a vehicle first. <Link className="font-semibold text-brand" to="/customer/vehicles">Add vehicle</Link></Empty> : (
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <div className="card space-y-4 !p-5">
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Vehicle"><select className="input" value={vehicle?._id} onChange={(e) => setVehicleId(e.target.value)}>{vehicles.data.map((v) => <option key={v._id} value={v._id}>{v.vehicleNumber} ({VEHICLE_TYPES[v.vehicleType]})</option>)}</select></Field>
              <Field label="Entry"><input className="input" type="datetime-local" lang="en-US" step={900} value={entry} onChange={(e) => setEntry(e.target.value)} /></Field>
              <Field label="Expected exit"><input className="input" type="datetime-local" lang="en-US" step={900} value={exit} min={entry} onChange={(e) => setExit(e.target.value)} /></Field>
            </div>
            {!valid && <p className="text-sm text-red-600">Exit time must be after entry time.</p>}
            {avail.data && !avail.data.open && <p className="text-sm text-red-600">The parking is closed for part of this time.</p>}
            <div>
              <h2 className="mb-2 font-bold">Select a slot for this time</h2>
              <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-slate-600">
                {[
                  ['Available', 'bg-emerald-500'],
                  ['Reserved', 'bg-amber-400'],
                  ['Booked / occupied', 'bg-red-500'],
                  ['Selected', 'bg-brand'],
                  ['Disabled', 'bg-slate-400'],
                  ['Other vehicle type', 'border border-violet-500 bg-white'],
                ].map(([label, color]) => <span key={label} className="flex items-center gap-1.5"><i className={`h-3 w-3 rounded-sm ${color}`} />{label}</span>)}
              </div>
              {avail.data && !avail.data.slots.length && <Empty>No parking slots have been added yet. Ask the owner to add slots.</Empty>}
              {avail.data?.slots.length > 0 && !avail.data.slots.some((s) => s.vehicleType === vehicle?.vehicleType) && (
                <p className="mb-2 rounded-lg bg-violet-50 p-2 text-sm text-violet-800">
                  This location has no {VEHICLE_TYPES[vehicle?.vehicleType]} slots. Other-category slots are shown for inspection but cannot be booked with this vehicle.
                </p>
              )}
              <div className="grid max-h-80 grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6 md:grid-cols-8">
                {avail.data?.slots.map((s) => {
                  const incompatible = s.vehicleType !== vehicle?.vehicleType;
                  return (
                  <button type="button" key={s._id} onClick={() => setSlotId(s._id)} title={`Floor ${s.floorNumber} • ${slotLabels[s.state] || s.state}`} aria-label={`${s.slotNumber}: ${slotLabels[s.state] || s.state}`}
                    className={`rounded-lg border py-2 text-xs font-bold ${slotColors[s.state] || slotColors.disabled} ${incompatible ? 'outline outline-1 outline-violet-500 outline-offset-1' : ''} ${slotId === s._id ? 'ring-2 ring-blue-600 ring-offset-1' : ''}`}>{s.slotNumber}</button>
                  );
                })}
              </div>
              {selectedSlot && (
                <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3" aria-live="polite">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold">Slot {selectedSlot.slotNumber}</h3>
                      <p className="text-sm text-slate-600">Floor {selectedSlot.floorNumber} • {VEHICLE_TYPES[selectedSlot.vehicleType]}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${slotColors[selectedSlot.state] || slotColors.disabled}`}>{slotLabels[selectedSlot.state] || selectedSlot.state}</span>
                  </div>
                  {['booked', 'occupied'].includes(selectedSlot.state) && (
                    selectedSlot.busyPeriods?.length
                      ? <div className="mt-2 text-sm"><b>Booked time:</b>{selectedSlot.busyPeriods.map((period) => <p key={period.entryDateTime} className="text-slate-600">{dateTime(period.entryDateTime)} – {dateTime(period.expectedExitDateTime)}</p>)}</div>
                      : <p className="mt-2 text-sm text-slate-600">This slot is unavailable during the selected time.</p>
                  )}
                  {selectedSlot.state === 'reserved' && <p className="mt-2 text-sm text-slate-600">Reserved by the parking operator during the selected time.</p>}
                  {selectedSlot.state === 'disabled' && <p className="mt-2 text-sm text-slate-600">This slot is currently disabled.</p>}
                  {selectedSlot.state === 'available' && slotMatchesVehicle && <p className="mt-2 text-sm text-emerald-700">Available for your selected time.</p>}
                  {!slotMatchesVehicle && <p className="mt-2 text-sm text-violet-800">This slot is for {VEHICLE_TYPES[selectedSlot.vehicleType]}, not {VEHICLE_TYPES[vehicle?.vehicleType]}. Ask the owner to add a matching slot.</p>}
                  {Number.isFinite(hourlyRate) && <p className="mt-1 text-sm"><b>Current listed rate:</b> {inr(hourlyRate)}/hr</p>}
                  {selectedSlot.state === 'available' && slotMatchesVehicle && quote.data && <p className="text-sm"><b>Estimated price for this time:</b> {inr(total)}</p>}
                  <p className="mt-1 text-xs text-slate-500">Other customers’ names and amounts paid are private; only the booked time and listed rate are shown.</p>
                </div>
              )}
            </div>
          </div>
          <aside className="card h-fit space-y-3 !p-5">
            <h2 className="font-bold">Booking summary</h2>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Slot</dt><dd className="font-semibold">{slot?.slotNumber || 'Not selected'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Duration</dt><dd className="font-semibold">{quote.data ? `${Math.floor(quote.data.minutes / 60)}h ${quote.data.minutes % 60}m` : '—'}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">Parking charge</dt><dd className="font-semibold">{inr(quote.data?.amount)}</dd></div>
              {quote.data?.applied.map((a) => <div key={a} className="text-xs text-amber-600">{a}</div>)}
              {discount > 0 && <div className="flex justify-between text-emerald-600"><dt>Discount</dt><dd>-{inr(discount)}</dd></div>}
              <div className="flex justify-between border-t pt-2 text-lg"><dt className="font-bold">Total</dt><dd className="font-extrabold">{inr(total)}</dd></div>
            </dl>
            <div className="flex gap-2">
              <input aria-label="Coupon code" className="input" placeholder="Coupon code" value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setDiscount(0); }} />
              <button type="button" className="btn-outline" disabled={!coupon || !quote.data} onClick={() => act(async () => setDiscount((await api.post('/bookings/coupon', { couponCode: coupon, parkingLocationId: id, amount: quote.data.amount })).discount), 'Coupon applied')}>Apply</button>
            </div>
            <p className="text-xs text-slate-500">An active parking pass for this location is applied automatically.</p>
            <button type="button" className="btn-primary w-full !py-3" disabled={!slot || busy || !avail.data?.open} onClick={confirm}>Confirm Booking <ArrowRight size={16} /></button>
          </aside>
        </div>
      )}
    </State>
  );
}

const loadRazorpay = () => new Promise((resolve, reject) => {
  if (window.Razorpay) return resolve();
  const s = document.createElement('script');
  s.src = 'https://checkout.razorpay.com/v1/checkout.js';
  s.onload = resolve;
  s.onerror = () => reject(new Error('Could not load Razorpay'));
  return document.body.appendChild(s);
});

export function Pay({ pass }) {
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const booking = useFetch(pass ? null : `/bookings/${id}`);
  const mode = useFetch('/payments/mode');
  const [method, setMethod] = useState('upi');
  const [busy, setBusy] = useState(false);
  const b = booking.data;
  const amount = pass ? Number(params.get('amount')) : b?.bookingStatus === 'payment_due' ? b.extraCharges : b?.finalAmount;
  const payable = pass || ['pending_payment', 'payment_due'].includes(b?.bookingStatus);
  const done = () => navigate(pass ? '/customer/passes' : `/booking/${id}`, { replace: true });

  const pay = async () => {
    setBusy(true);
    try {
      const order = await api.post('/payments/create-order', pass ? { subscriptionId: id } : { bookingId: id });
      if (order.mode === 'mock') {
        await api.post('/payments/verify', { razorpay_order_id: order.orderId, method });
      } else {
        await loadRazorpay();
        await new Promise((resolve, reject) => {
          new window.Razorpay({
            key: order.keyId, order_id: order.orderId, amount: Math.round(order.amount * 100), currency: 'INR', name: 'ParkNPay',
            prefill: { name: user.name, email: user.email, contact: user.phone, method }, theme: { color: '#0b57e3' },
            handler: (res) => api.post('/payments/verify', { ...res, method }).then(resolve, reject),
            modal: { ondismiss: () => reject(new Error('Payment cancelled')) },
          }).open();
        });
      }
      toast('Payment successful');
      done();
    } catch (e) { toast(e.message, 'error'); }
    setBusy(false);
  };

  const methods = [['upi', 'UPI (Google Pay, PhonePe)'], ['card', 'Credit / Debit Card'], ['netbanking', 'Net Banking'], ['wallet', 'Wallet (Paytm, Amazon Pay)']];
  return (
    <State loading={booking.loading || mode.loading} error={booking.error}>
      <div className="card mx-auto max-w-3xl !p-6">
        <h1 className="mb-4 text-xl font-bold">Complete Payment</h1>
        {!payable ? <Empty>Nothing to pay for this booking. <Link className="font-semibold text-brand" to={`/booking/${id}`}>View booking</Link></Empty> : (
          <div className="grid gap-4 md:grid-cols-2">
            <fieldset className="rounded-xl border border-slate-200 p-4">
              <legend className="px-1 font-bold">Select Payment Method</legend>
              {methods.map(([k, label]) => <label key={k} className={`mb-1 flex cursor-pointer items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium ${method === k ? 'bg-brand-light' : ''}`}><input type="radio" name="method" className="h-4 w-4 accent-brand" checked={method === k} onChange={() => setMethod(k)} />{label}</label>)}
            </fieldset>
            <div className="flex flex-col items-center justify-center gap-4 rounded-xl bg-slate-50 p-6 text-center">
              <span className="text-3xl font-extrabold italic text-navy">Razorpay</span>
              {b && <p className="text-sm text-slate-500">{b.bookingId} • {b.parkingLocationId.parkingName}<br />{b.bookingStatus === 'payment_due' ? 'Extra-time charge' : range(b)}</p>}
              <button type="button" className="btn-primary w-full !py-3 !text-base" disabled={busy || mode.data?.mode === 'disabled'} onClick={pay}>Pay {inr(amount)} Securely <ArrowRight size={18} /></button>
              <p className="flex items-center gap-1 text-xs text-slate-600"><ShieldCheck size={15} className="text-emerald-600" />100% Secure Payments</p>
              {mode.data?.mode === 'mock' && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-700">Demo payment mode: no money is charged. Add Razorpay keys to go live.</p>}
              {!pass && b?.bookingStatus === 'pending_payment' && <p className="text-xs text-slate-500">Your slot is held for 10 minutes.</p>}
            </div>
          </div>
        )}
        {!pass && <Link to={`/book/${b?.parkingLocationId?._id}`} className="mt-4 block text-center text-sm font-semibold text-brand">‹ Back to Booking</Link>}
      </div>
    </State>
  );
}

export function Confirmation() {
  const { id } = useParams();
  const { data: b, loading, error } = useFetch(`/bookings/${id}`);
  const ok = b && ['confirmed', 'active', 'completed', 'payment_due'].includes(b.bookingStatus);
  return (
    <State loading={loading} error={error}>
      {b && (
        <div className="card mx-auto max-w-md space-y-4 !p-6 text-center">
          <h1 className="text-left text-lg font-bold">Booking Confirmation</h1>
          <CheckCircle2 size={56} className={`mx-auto ${ok ? 'fill-emerald-500 text-white' : 'text-slate-300'}`} />
          <div>
            <h2 className="text-xl font-bold">{ok ? 'Booking Confirmed!' : b.bookingStatus === 'pending_payment' ? 'Payment pending' : `Booking ${b.bookingStatus}`}</h2>
            {ok && <p className="text-sm text-slate-500">Your parking slot has been reserved successfully.</p>}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-xl border border-slate-200 p-3">
            <div className="text-left"><span className="text-xs text-slate-500">Booking ID</span><b className="block break-all">{b.bookingId}</b></div>
            {ok ? <img src={b.qrCode} alt="Parking ticket QR code" className="h-32 w-32" /> : <span />}
            <div className="text-right"><span className="text-xs text-slate-500">Slot Number</span><b className="block text-lg">{b.parkingSlotId.slotNumber}</b></div>
          </div>
          <ul className="space-y-2 text-left text-sm">
            <li className="flex gap-2"><MapPin size={16} />{b.parkingLocationId.parkingName}</li>
            <li className="flex gap-2"><CalendarDays size={16} />{range(b)}</li>
            <li className="flex gap-2"><Clock size={16} />Total Amount <b className="ml-3">{inr(b.finalAmount)}</b></li>
            <li className="text-slate-500">{b.customerName} • {b.vehicleNumber}</li>
          </ul>
          <div className="flex flex-wrap gap-2">
            {ok ? <button type="button" className="btn-primary flex-1" onClick={() => ticket(b)}><Download size={16} />Download Ticket</button>
              : b.bookingStatus === 'pending_payment' && <Link className="btn-primary flex-1" to={`/pay/${b._id}`}>Pay now</Link>}
            <Link to="/customer/bookings" className="btn-outline flex-1">View My Bookings</Link>
          </div>
        </div>
      )}
    </State>
  );
}
