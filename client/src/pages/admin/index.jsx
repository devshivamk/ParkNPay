import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Users, UserCog, CalendarCheck, IndianRupee, Download, CheckCircle2 } from 'lucide-react';
import { api, openDocument } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { State, Badge, Table, Tabs, Modal, Field, Empty, PageHeader, useAction } from '../../components/ui.jsx';
import { Chart, ChartCard } from '../../components/Charts.jsx';
import { inr, date, dateTime, downloadCsv, title } from '../../utils/format.js';

export function Dashboard() {
  const { data: d, loading, error } = useFetch('/admin/dashboard');
  return (
    <State loading={loading} error={error}>
      {d && <>
        <PageHeader heading="Admin Dashboard">{d.pending > 0 && <Link to="/admin/approvals" className="btn-primary">{d.pending} awaiting approval</Link>}</PageHeader>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[[Users, d.customers, 'Users', 'bg-blue-100'], [UserCog, d.owners, 'Owners', 'bg-emerald-100'], [CalendarCheck, d.bookings, 'Bookings', 'bg-amber-100'], [IndianRupee, inr(d.revenue), 'Revenue', 'bg-violet-100']].map(([Icon, v, k, bg]) => (
            <div key={k} className={`rounded-xl p-4 ${bg}`}><Icon size={20} className="text-navy" /><b className="mt-2 block text-2xl">{v}</b><span className="text-sm text-slate-600">{k}</span></div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {[['Locations', d.locations], ['Slots', d.slots], ['Active bookings', d.active], ['Completed', d.completed], ['Cancelled', d.cancelled], ['Commission', inr(d.commission)]].map(([k, v]) => <div key={k} className="card !p-3"><b className="block text-lg">{v}</b><span className="text-xs text-slate-500">{k}</span></div>)}
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-[3fr_2fr]">
          <div className="card"><h3 className="mb-3 text-sm font-bold">Monthly Revenue</h3><Chart type="bar" data={d.monthly} height={260} /></div>
          <div className="card">
            <h3 className="mb-3 text-sm font-bold">Recent Bookings</h3>
            {d.recentBookings.map((b) => <div key={b._id} className="mb-2 flex items-center gap-3 rounded-lg border border-slate-100 p-2 text-sm"><CheckCircle2 size={18} className="text-brand" /><div className="flex-1"><b>{b.bookingId}</b><p className="text-xs text-slate-500">{inr(b.finalAmount)} • {dateTime(b.createdAt)}</p></div><Badge value={b.bookingStatus} /></div>)}
          </div>
        </div>
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <div><h3 className="mb-2 text-sm font-bold">Recent transactions</h3><Table rows={d.recentPayments} columns={[{ head: 'User', cell: (p) => p.userId?.name || 'Walk-in' }, { head: 'Booking', cell: (p) => p.bookingId?.bookingId || 'Pass' }, { head: 'Amount', cell: (p) => inr(p.amount) }]} /></div>
          <div><h3 className="mb-2 text-sm font-bold">Recent registrations</h3><Table rows={d.recentUsers} columns={[{ head: 'Name', cell: (u) => u.name }, { head: 'Role', cell: (u) => title(u.role) }, { head: 'Joined', cell: (u) => date(u.createdAt) }]} /></div>
        </div>
      </>}
    </State>
  );
}

const Docs = ({ names = [] }) => (names.length ? names.map((n, i) => <button type="button" key={n} className="btn-outline btn-sm" onClick={() => openDocument(n)}>Document {i + 1}</button>) : <span className="text-xs text-slate-400">None</span>);

export function People({ role }) {
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useFetch(`/admin/${role === 'owner' ? 'owners' : 'users'}?q=${encodeURIComponent(q)}`, { initial: [] });
  const act = useAction();
  const [edit, setEdit] = useState(null);
  return (
    <>
      <PageHeader heading={role === 'owner' ? 'Parking Owner Management' : 'Customer Management'}><input aria-label="Search users" className="input !w-64" placeholder="Search name, email, phone" value={q} onChange={(e) => setQ(e.target.value)} /></PageHeader>
      <State loading={loading} error={error}>
        <Table rows={data} columns={[
          { head: 'Name', cell: (u) => <>{u.name}<div className="text-xs text-slate-500">{u.email}</div></> },
          { head: 'Mobile', cell: (u) => u.phone },
          { head: 'Joined', cell: (u) => date(u.createdAt) },
          ...(role === 'owner' ? [{ head: 'ID proof', cell: (u) => <div className="flex gap-1"><Docs names={u.identityDocuments} /></div> }] : []),
          { head: 'Status', cell: (u) => <Badge value={u.isBlocked ? 'blocked' : 'active'} /> },
          { head: 'Actions', cell: (u) => <div className="flex gap-1">
            <button type="button" className="btn-outline btn-sm" onClick={() => setEdit(u)}>Edit</button>
            <button type="button" className="btn-outline btn-sm" onClick={() => act(async () => { await api.put(`/admin/users/${u._id}`, { isBlocked: !u.isBlocked }); reload(); })}>{u.isBlocked ? 'Unblock' : 'Block'}</button>
            <button type="button" className="btn-danger btn-sm" onClick={() => window.confirm(`Delete ${u.name}'s account?`) && act(async () => { await api.delete(`/admin/users/${u._id}`); reload(); }, 'Account deleted')}>Delete</button>
          </div> },
        ]} />
      </State>
      {edit && (
        <Modal heading="Update user" onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.put(`/admin/users/${edit._id}`, { name: edit.name, phone: edit.phone }), 'Saved')) { setEdit(null); reload(); } }}>
            <Field label="Name"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Mobile"><input className="input" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <button type="submit" className="btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Parking({ approvals }) {
  const [status, setStatus] = useState(approvals ? 'pending' : '');
  useEffect(() => setStatus(approvals ? 'pending' : ''), [approvals]);
  const { data, loading, error, reload } = useFetch(`/admin/parking?status=${status}`, { initial: [] });
  const act = useAction();
  const [edit, setEdit] = useState(null);
  const decide = (l, action) => {
    const reason = action === 'approve' ? '' : window.prompt(`Reason to ${action} ${l.parkingName}?`);
    if (reason === null) return;
    act(async () => { await api.put(`/admin/parking/${l._id}/${action}`, { reason }); reload(); }, 'Updated');
  };
  return (
    <>
      <PageHeader heading={approvals ? 'Parking Approval' : 'Parking Location Management'} />
      {!approvals && <Tabs options={[['', 'All'], ['approved', 'Approved'], ['pending', 'Pending'], ['rejected', 'Rejected'], ['suspended', 'Suspended']]} value={status} onChange={setStatus} />}
      <State loading={loading} error={error}>
        {!data.length && <Empty>{approvals ? 'No registrations waiting.' : 'No locations.'}</Empty>}
        <div className="space-y-3">{data.map((l) => (
          <div key={l._id} className="card flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm">
              <p><b className="text-base">{l.parkingName}</b> <Badge value={l.approvalStatus} /></p>
              <p className="text-slate-500">{l.address}, {l.city} - {l.pincode} ({l.latitude}, {l.longitude})</p>
              <p>Owner: {l.ownerId?.name} • {l.ownerId?.phone} • {l.ownerId?.email}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">Ownership: <Docs names={l.documents} /> Identity: <Docs names={l.ownerId?.identityDocuments} /></div>
            </div>
            <div className="flex gap-2">
              <Link className="btn-outline btn-sm" to={`/parking/${l._id}`}>View</Link>
              <button type="button" className="btn-outline btn-sm" onClick={() => setEdit(l)}>Edit</button>
              {l.approvalStatus !== 'approved' && <button type="button" className="btn-primary btn-sm" onClick={() => decide(l, 'approve')}>Approve</button>}
              {l.approvalStatus === 'pending' && <button type="button" className="btn-danger btn-sm" onClick={() => decide(l, 'reject')}>Reject</button>}
              {l.approvalStatus === 'approved' && <button type="button" className="btn-danger btn-sm" onClick={() => decide(l, 'suspend')}>Suspend</button>}
            </div>
          </div>
        ))}</div>
      </State>
      {edit && (
        <Modal heading="Update parking" onClose={() => setEdit(null)}>
          <form className="space-y-3" onSubmit={async (e) => { e.preventDefault(); const { parkingName, address, city, pincode } = edit; if (await act(() => api.put(`/parking/${edit._id}`, { parkingName, address, city, pincode }), 'Saved')) { setEdit(null); reload(); } }}>
            {['parkingName', 'address', 'city', 'pincode'].map((k) => <Field key={k} label={title(k === 'parkingName' ? 'name' : k)}><input className="input" required value={edit[k]} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>)}
            <button type="submit" className="btn-primary w-full">Save</button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Payments({ refunds }) {
  const { data, loading, error, reload } = useFetch('/admin/payments', { initial: [] });
  const [status, setStatus] = useState('all');
  const act = useAction();
  const rows = data.filter((p) => (refunds ? p.paymentStatus === 'success' : status === 'all' || p.paymentStatus === status));
  const refund = (p) => {
    const amount = p.refundStatus === 'failed' ? p.refundAmount : window.prompt('Refund amount (₹)', p.amount - p.refundAmount);
    if (amount) act(async () => { await api.post('/payments/refund', { paymentId: p._id, amount }); reload(); }, 'Refund processed');
  };
  return (
    <>
      <PageHeader heading={refunds ? 'Refund Management' : 'Payment Management'}><button type="button" className="btn-outline" onClick={() => downloadCsv('transactions', data.map((p) => ({ Date: dateTime(p.createdAt), Transaction: p.transactionId, User: p.userId?.name, Parking: p.parkingLocationId?.parkingName, Amount: p.amount, Commission: p.commission, Refunded: p.refundAmount, Status: p.paymentStatus })))}><Download size={15} />Export</button></PageHeader>
      {!refunds && <Tabs options={[['all', 'All'], ['success', 'Successful'], ['failed', 'Failed']]} value={status} onChange={setStatus} />}
      <State loading={loading} error={error}>
        <Table rows={rows} columns={[
          { head: 'Date', cell: (p) => date(p.createdAt) },
          { head: 'User', cell: (p) => p.userId?.name || 'Walk-in' },
          { head: 'Booking', cell: (p) => p.bookingId?.bookingId || 'Pass' },
          { head: 'Parking', cell: (p) => p.parkingLocationId?.parkingName },
          { head: 'Amount', cell: (p) => inr(p.amount) },
          { head: 'Commission', cell: (p) => inr(p.commission) },
          { head: 'Status', cell: (p) => <Badge value={p.paymentStatus} /> },
          { head: 'Refund', cell: (p) => (p.refundStatus === 'none' ? '—' : <>{inr(p.refundAmount)} <Badge value={p.refundStatus} /></>) },
          ...(refunds ? [{ head: '', cell: (p) => (p.refundAmount < p.amount || p.refundStatus === 'failed') && <button type="button" className="btn-outline btn-sm" onClick={() => refund(p)}>{p.refundStatus === 'failed' ? 'Retry' : 'Refund'}</button> }] : []),
        ]} />
      </State>
    </>
  );
}

export function Commission() {
  const { data, loading, error, reload } = useFetch('/admin/payouts', { initial: [] });
  const settings = useFetch('/settings');
  const act = useAction();
  const pay = (o) => {
    const amount = window.prompt(`Amount paid to ${o.name} (₹)`, o.pendingPayout);
    if (!amount) return;
    const reference = window.prompt('Bank/UPI reference number') || '';
    act(async () => { await api.post('/admin/payouts', { ownerId: o._id, amount, reference }); reload(); }, 'Payout recorded');
  };
  return (
    <>
      <PageHeader heading="Commission and Payouts" sub={settings.data && `Platform commission: ${settings.data.commissionPercent}% (change it in Settings). Send the money through your bank, then record it here.`} />
      <State loading={loading} error={error}>
        <Table rows={data} columns={[
          { head: 'Owner', cell: (o) => <>{o.name}<div className="text-xs text-slate-500">{o.email}</div></> },
          { head: 'Gross', cell: (o) => inr(o.gross) }, { head: 'Commission', cell: (o) => inr(o.commission) }, { head: 'Net', cell: (o) => inr(o.net) },
          { head: 'Cash with owner', cell: (o) => inr(o.cash) }, { head: 'Paid out', cell: (o) => inr(o.paidOut) }, { head: 'Pending', cell: (o) => <b>{inr(o.pendingPayout)}</b> },
          { head: '', cell: (o) => o.pendingPayout > 0 && <button type="button" className="btn-primary btn-sm" onClick={() => pay(o)}>Record payout</button> },
        ]} />
      </State>
    </>
  );
}

export function Complaints() {
  const { data, loading, error, reload } = useFetch('/complaints', { initial: [] });
  const feedback = useFetch('/admin/parking?status=approved', { initial: [] });
  const act = useAction();
  const [reply, setReply] = useState({});
  const send = (c, complaintStatus) => act(async () => { await api.put(`/complaints/${c._id}`, { complaintStatus, adminResponse: reply[c._id] }); reload(); }, 'Updated');
  return (
    <>
      <PageHeader heading="Complaint Management" />
      <State loading={loading} error={error}>
        {!data.length && <Empty>No complaints.</Empty>}
        <div className="space-y-3">{data.map((c) => (
          <div key={c._id} className="card text-sm">
            <div className="flex justify-between gap-2"><b>{c.subject}</b><Badge value={c.complaintStatus} /></div>
            <p className="text-xs text-slate-500">{c.userId ? `${c.userId.name} (${c.userId.role})` : `${c.contactName} <${c.contactEmail}>`} • {date(c.createdAt)} {c.bookingId && `• ${c.bookingId.bookingId}`}</p>
            <p className="my-1">{c.description}</p>
            {c.adminResponse && <p className="rounded bg-brand-light p-2">{c.adminResponse}</p>}
            {c.complaintStatus !== 'resolved' && <div className="mt-2 flex flex-wrap gap-2"><input aria-label="Response" className="input min-w-52 flex-1" placeholder="Write a response" value={reply[c._id] || ''} onChange={(e) => setReply({ ...reply, [c._id]: e.target.value })} /><button type="button" className="btn-outline" onClick={() => send(c, 'in_progress')}>Respond</button><button type="button" className="btn-primary" onClick={() => send(c, 'resolved')}>Resolve</button></div>}
          </div>
        ))}</div>
      </State>
      <h2 className="mb-2 mt-5 font-bold">Customer feedback by location</h2>
      <Table rows={feedback.data} columns={[{ head: 'Parking', cell: (l) => <Link className="text-brand" to={`/parking/${l._id}`}>{l.parkingName}</Link> }, { head: 'Rating', cell: (l) => l.rating || '—' }, { head: 'Reviews', cell: (l) => l.reviewCount }]} />
    </>
  );
}

export function Reports() {
  const { data: d, loading, error } = useFetch('/admin/reports');
  const [unit, setUnit] = useState('daily');
  const named = (list) => list.map((x) => ({ ...x, label: title(x.label) }));
  const exportAll = (name, list) => downloadCsv(name, list);
  return (
    <State loading={loading} error={error}>
      {d && <>
        <PageHeader heading="Reports and Analytics">
          <button type="button" className="btn-outline" onClick={() => exportAll(`${unit}-revenue`, d[unit])}><Download size={15} />Revenue CSV</button>
          <button type="button" className="btn-outline" onClick={() => exportAll('location-performance', d.locations)}><Download size={15} />Locations CSV</button>
        </PageHeader>
        <Tabs options={[['daily', 'Daily'], ['monthly', 'Monthly'], ['yearly', 'Yearly']]} value={unit} onChange={setUnit} />
        <ChartCard heading="Revenue" type="bar" data={d[unit]} />
        <div className="my-4 grid gap-4 lg:grid-cols-2">
          <ChartCard heading="Platform commission (monthly)" data={d.commissionMonthly} />
          <ChartCard heading="User growth (new accounts)" money={false} data={d.userGrowth} />
          <ChartCard heading="Booking statistics" type="bar" money={false} data={named(d.bookingStats)} />
          <ChartCard heading="Payments by method" type="bar" money={false} data={named(d.methods)} />
          <ChartCard heading="Payment outcomes" type="bar" money={false} data={named(d.paymentStats)} />
        </div>
        <h2 className="mb-2 font-bold">Location performance and utilisation</h2>
        <Table rows={d.locations} columns={[{ head: 'Parking', cell: (l) => `${l.name}, ${l.city}` }, { head: 'Slots', cell: (l) => l.slots }, { head: 'In use now', cell: (l) => `${l.utilization}%` }, { head: 'Bookings', cell: (l) => l.bookings }, { head: 'Revenue', cell: (l) => inr(l.revenue) }, { head: 'Rating', cell: (l) => l.rating || '—' }]} />
      </>}
    </State>
  );
}

export function Settings() {
  const { data } = useFetch('/settings');
  const [form, setForm] = useState(null);
  const act = useAction();
  useEffect(() => { if (data) setForm(data); }, [data]);
  if (!form) return null;
  const input = (k, label, props) => <Field label={label}><input className="input" value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} {...props} /></Field>;
  return (
    <>
      <PageHeader heading="Platform Settings" />
      <form className="card max-w-md space-y-3" onSubmit={(e) => { e.preventDefault(); act(() => api.put('/admin/settings', form), 'Settings saved'); }}>
        {input('commissionPercent', 'Commission (%) on new payments', { type: 'number', min: 0, max: 50, step: 0.5 })}
        {input('supportEmail', 'Support email', { type: 'email' })}
        {input('supportPhone', 'Support phone')}
        <button type="submit" className="btn-primary">Save</button>
      </form>
    </>
  );
}
