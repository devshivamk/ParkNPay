// Gate tools shared by owners and parking attendants: QR scanner, walk-ins and the booking list.
import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff } from 'lucide-react';
import { api } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { State, Badge, Table, Tabs, Field, Empty, PageHeader, useAction, useToast } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { VEHICLE_TYPES, inr, range, dateTime, downloadCsv, ticket } from '../../utils/format.js';

export function Scanner() {
  const [code, setCode] = useState('');
  const [b, setB] = useState(null);
  const [camera, setCamera] = useState(false);
  const act = useAction();
  const toast = useToast();
  const last = useRef('');

  const lookup = async (value) => {
    const found = await act(() => api.post('/bookings/scan', { code: value }));
    if (found) setB(found);
  };

  useEffect(() => {
    if (!camera) return undefined;
    let scanner;
    let stopped = false;
    import('html5-qrcode').then(({ Html5Qrcode }) => {
      if (stopped) return;
      scanner = new Html5Qrcode('reader');
      scanner.start({ facingMode: 'environment' }, { fps: 8, qrbox: 230 }, (text) => {
        if (text === last.current) return;
        last.current = text;
        setCamera(false);
        lookup(text);
      }).catch(() => { toast('Camera not available. Type the booking ID instead.', 'error'); setCamera(false); });
    });
    return () => { stopped = true; if (scanner?.isScanning) scanner.stop().then(() => scanner.clear()).catch(() => {}); };
  }, [camera]); // eslint-disable-line react-hooks/exhaustive-deps

  const step = async (action, message) => {
    const next = await act(() => api.put(`/bookings/${b._id}/${action}`), message);
    if (next) setB(next);
  };

  return (
    <>
      <PageHeader heading="QR Code Scanner" sub="Scan at entry and again at exit." />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3">
          <button type="button" className="btn-primary w-full" onClick={() => { last.current = ''; setCamera(!camera); }}>{camera ? <><CameraOff size={16} />Stop camera</> : <><Camera size={16} />Scan with camera</>}</button>
          {camera && <div id="reader" className="overflow-hidden rounded-lg" />}
          <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); lookup(code.trim()); }}>
            <input aria-label="Booking ID or ticket code" className="input" placeholder="Or type the booking ID (PNP…)" required value={code} onChange={(e) => setCode(e.target.value)} />
            <button type="submit" className="btn-outline">Find</button>
          </form>
        </div>
        <div className="card">
          {!b ? <Empty>Scanned booking appears here.</Empty> : (
            <div className="space-y-2 text-sm">
              <div className="flex justify-between"><b className="text-lg">{b.bookingId}</b><Badge value={b.bookingStatus} /></div>
              <p><b>{b.customerName}</b> • {b.customerPhone}</p>
              <p>{b.vehicleNumber} • {VEHICLE_TYPES[b.vehicleType]} • Slot <b>{b.parkingSlotId.slotNumber}</b></p>
              <p>{b.parkingLocationId.parkingName}</p><p>{range(b)}</p>
              {b.actualEntryTime && <p>Entered: {dateTime(b.actualEntryTime)}</p>}
              {b.actualExitTime && <p>Exited: {dateTime(b.actualExitTime)}</p>}
              <p>Amount: <b>{inr(b.finalAmount)}</b>{b.extraCharges > 0 && ` (extra ${inr(b.extraCharges)})`}</p>
              {b.bookingStatus === 'confirmed' && <button type="button" className="btn-primary w-full" onClick={() => step('check-in', 'Vehicle entry recorded')}>Record entry</button>}
              {b.bookingStatus === 'active' && <button type="button" className="btn-primary w-full" onClick={() => step('check-out', 'Vehicle exit recorded')}>Record exit</button>}
              {b.bookingStatus === 'payment_due' && <button type="button" className="btn-primary w-full" onClick={() => step('collect-cash', 'Cash recorded. Booking completed.')}>Collect {inr(b.extraCharges)} in cash</button>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function WalkIn() {
  const { user } = useAuth();
  const owner = user.role === 'owner';
  const mine = useFetch(owner ? '/parking/mine' : null, { initial: [] });
  const [picked, setPicked] = useState('');
  const locations = mine.data.filter((l) => l.approvalStatus === 'approved');
  const locationId = picked || locations[0]?._id;
  const staff = useFetch(owner ? null : '/staff/location');
  const free = useFetch(owner && locationId ? `/parking/${locationId}/availability` : null);
  const loading = owner ? mine.loading : staff.loading;
  const error = owner ? mine.error || free.error : staff.error;
  const reload = owner ? free.reload : staff.reload;
  const slots = owner ? (free.data?.slots || []).filter((s) => s.state === 'available') : staff.data?.slots || [];
  const act = useAction();
  const blank = { parkingSlotId: '', customerName: '', customerPhone: '', vehicleNumber: '', hours: 1 };
  const [form, setForm] = useState(blank);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const [done, setDone] = useState(null);
  return (
    <State loading={loading} error={error}>
      <PageHeader heading="Walk-in Customer" sub={staff.data?.location.parkingName}>
        {owner && <select aria-label="Location" className="input !w-auto" value={locationId || ''} onChange={(e) => { setPicked(e.target.value); setForm(blank); }}>{locations.map((l) => <option key={l._id} value={l._id}>{l.parkingName}</option>)}</select>}
      </PageHeader>
      <WalkInForm slots={slots} form={form} set={set} done={done} onSubmit={async () => { const b = await act(() => api.post('/bookings/walk-in', form), 'Walk-in recorded'); if (b) { setDone(b); setForm(blank); reload(); } }} />
    </State>
  );
}

function WalkInForm({ slots, form, set, onSubmit, done }) {
  const input = (k, label, props) => <Field label={label}><input className="input" required value={form[k]} onChange={set(k)} {...props} /></Field>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
        <Field label="Free slot"><select className="input" required value={form.parkingSlotId} onChange={set('parkingSlotId')}><option value="">Select</option>{slots.map((s) => <option key={s._id} value={s._id}>{s.slotNumber} • {VEHICLE_TYPES[s.vehicleType]}</option>)}</select></Field>
        {input('customerName', 'Customer name')}{input('customerPhone', 'Mobile', { pattern: '[6-9][0-9]{9}' })}{input('vehicleNumber', 'Vehicle number')}{input('hours', 'Hours', { type: 'number', min: 1, max: 72 })}
        <button type="submit" className="btn-primary w-full">Take cash and check in</button>
      </form>
      {done && <div className="card text-center"><img src={done.qrCode} alt="Ticket QR" className="mx-auto h-44" /><b>{done.bookingId}</b><p className="text-sm">Slot {done.parkingSlotId.slotNumber} • {inr(done.finalAmount)} cash</p><button type="button" className="btn-outline mt-2" onClick={() => ticket(done)}>Download ticket</button></div>}
    </div>
  );
}

export function GateBookings() {
  const { user } = useAuth();
  const [tab, setTab] = useState('upcoming');
  const [q, setQ] = useState('');
  const [date, setDate] = useState('');
  const [location, setLocation] = useState('');
  const admin = user.role === 'admin';
  const query = new URLSearchParams(Object.entries({ status: tab === 'all' ? '' : tab, q, date, location }).filter(([, v]) => v));
  const { data, loading, error, reload } = useFetch(`/bookings?${query}`, { initial: [] });
  const locs = useFetch(user.role === 'owner' ? '/parking/mine' : admin ? '/admin/parking' : null, { initial: [] });
  const act = useAction();
  const rows = data.map((b) => ({ Booking: b.bookingId, Customer: b.customerName, Phone: b.customerPhone, Vehicle: b.vehicleNumber, Parking: b.parkingLocationId?.parkingName, Entry: dateTime(b.entryDateTime), Amount: b.finalAmount, Status: b.bookingStatus }));
  return (
    <>
      <PageHeader heading="Booking Management"><button type="button" className="btn-outline" onClick={() => downloadCsv('bookings', rows)}>Export CSV</button></PageHeader>
      <Tabs options={[['upcoming', 'Upcoming'], ['completed', 'Completed'], ['cancelled', 'Cancelled'], ['all', 'All']]} value={tab} onChange={setTab} />
      <div className="mb-3 flex flex-wrap gap-2">
        <input aria-label="Search bookings" className="input !w-64" placeholder="Booking ID, vehicle or name" value={q} onChange={(e) => setQ(e.target.value)} />
        <input aria-label="Filter by date" className="input !w-auto" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        {user.role !== 'staff' && <select aria-label="Filter by location" className="input !w-auto" value={location} onChange={(e) => setLocation(e.target.value)}><option value="">All locations</option>{locs.data.map((l) => <option key={l._id} value={l._id}>{l.parkingName}</option>)}</select>}
      </div>
      <State loading={loading} error={error}>
        <Table rows={data} columns={[
          { head: 'Booking', cell: (b) => <b>{b.bookingId}</b> },
          { head: 'Customer', cell: (b) => <>{b.customerName}{b.walkIn && ' (walk-in)'}<div className="text-xs text-slate-500">{b.customerPhone} • {b.vehicleNumber}</div></> },
          { head: 'Parking', cell: (b) => <>{b.parkingLocationId?.parkingName}<div className="text-xs text-slate-500">Slot {b.parkingSlotId?.slotNumber}</div></> },
          { head: 'When', cell: range },
          { head: 'Amount', cell: (b) => inr(b.finalAmount) },
          { head: 'Status', cell: (b) => <Badge value={b.bookingStatus} /> },
          { head: '', cell: (b) => user.role !== 'staff' && ['confirmed', 'pending_payment'].includes(b.bookingStatus) && <button type="button" className="btn-danger btn-sm" onClick={() => window.confirm(`Cancel ${b.bookingId} with a full refund?`) && act(async () => { await api.put(`/bookings/${b._id}/cancel`); reload(); }, 'Cancelled and refunded')}>Cancel</button> },
        ]} />
      </State>
    </>
  );
}
