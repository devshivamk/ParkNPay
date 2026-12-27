import { Link } from 'react-router-dom';
import { CalendarCheck, Wallet, Percent, ArrowRight, Download } from 'lucide-react';
import useFetch from '../../hooks/useFetch.js';
import { asset } from '../../services/api.js';
import { State, Stat, Badge, Table, Tabs, Empty, PageHeader } from '../../components/ui.jsx';
import { ChartCard } from '../../components/Charts.jsx';
import { VEHICLE_TYPES, inr, date, downloadCsv, title } from '../../utils/format.js';
import { useState } from 'react';

export function Overview() {
  const { data: d, loading, error } = useFetch('/owner/dashboard');
  return (
    <State loading={loading} error={error}>
      {d && <>
        <PageHeader heading="Owner Dashboard" />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Stat icon={CalendarCheck} value={d.totalBookings} label="Total Bookings" />
          <Stat icon={Wallet} value={inr(d.gross)} label="Total Earnings" tone="green" />
          <Stat icon={Percent} value={`${d.occupancy}%`} label="Occupancy Rate" tone="violet" />
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[3fr_2fr]">
          <ChartCard heading="Revenue Overview (last 14 days)" data={d.revenue.daily} />
          <div className="card">
            <h3 className="mb-3 text-sm font-bold">My Parking Locations</h3>
            {!d.locations.length && <Empty><Link className="text-brand" to="/owner/locations/new">Add your first location</Link></Empty>}
            {d.locations.map((l) => (
              <div key={l._id} className="mb-2 flex items-center gap-3 rounded-lg border border-slate-200 p-2">
                <img src={asset(l.image)} alt="" className="h-12 w-12 rounded-md object-cover" />
                <div className="flex-1 text-sm"><b>{l.parkingName}</b><p className="text-xs text-slate-500">{l.available}/{l.total} free • {l.reserved} reserved</p></div>
                <Badge value={l.status} />
              </div>
            ))}
            <Link to="/owner/locations" className="flex items-center justify-end gap-1 text-sm font-semibold text-brand">View All <ArrowRight size={14} /></Link>
          </div>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <ChartCard heading="Popular parking hours (entries)" type="bar" money={false} data={d.peakHours} />
          <ChartCard heading="Bookings by vehicle category" type="bar" money={false} data={d.vehicleStats.map((v) => ({ ...v, label: VEHICLE_TYPES[v.label] }))} />
          <ChartCard heading="Most popular locations (bookings)" type="bar" money={false} data={d.popular} />
        </div>
      </>}
    </State>
  );
}

export function Revenue() {
  const { data: d, loading, error } = useFetch('/owner/dashboard');
  const pays = useFetch('/payments/history', { initial: [] });
  const [unit, setUnit] = useState('daily');
  const rows = pays.data.map((p) => ({ Date: date(p.createdAt), Booking: p.bookingId?.bookingId || 'Pass', Parking: p.parkingLocationId?.parkingName, Method: p.paymentMethod, Amount: p.amount, Commission: p.commission, Refunded: p.refundAmount, Net: p.paymentStatus === 'success' ? +(p.amount - p.refundAmount - p.commission).toFixed(2) : 0, Status: p.paymentStatus }));
  return (
    <State loading={loading} error={error}>
      {d && <>
        <PageHeader heading="Revenue"><button type="button" className="btn-outline" onClick={() => downloadCsv('revenue-report', rows)}><Download size={15} />Download report</button></PageHeader>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {[['Gross earnings', d.gross], ['Platform commission', d.commission], ['Net earnings', d.net], ['Paid out', d.paidOut], ['Pending payout', d.pendingPayout]].map(([k, v]) => <div key={k} className="card"><span className="text-xs text-slate-500">{k}</span><b className="block text-xl">{inr(v)}</b></div>)}
        </div>
        <p className="mt-1 text-xs text-slate-500">{d.completedBookings} completed bookings. Cash collected at the gate ({inr(d.cash)}) is already with you, so it is not part of the payout.</p>
        <div className="mt-4"><Tabs options={[['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]} value={unit} onChange={setUnit} />
          <ChartCard heading="Earnings" type="bar" data={d.revenue[unit]} /></div>
        <h2 className="mb-2 mt-5 font-bold">Transactions</h2>
        <Table rows={rows} columns={Object.keys(rows[0] || { Date: 1 }).map((k) => ({ head: k, cell: (r) => (['Amount', 'Commission', 'Refunded', 'Net'].includes(k) ? inr(r[k]) : k === 'Status' ? <Badge value={r[k]} /> : k === 'Method' ? title(r[k]) : r[k]) }))} />
        <h2 className="mb-2 mt-5 font-bold">Payout history</h2>
        <Table rows={d.payouts} empty="No payouts yet." columns={[{ head: 'Date', cell: (p) => date(p.createdAt) }, { head: 'Amount', cell: (p) => inr(p.amount) }, { head: 'Reference', cell: (p) => p.reference || '—' }]} />
      </>}
    </State>
  );
}
