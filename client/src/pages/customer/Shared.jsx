// Pages used by more than one role.
import { useState } from 'react';
import { api, asset, uploadFiles } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { State, Badge, Field, Empty, PageHeader, useAction, useToast } from '../../components/ui.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { dateTime } from '../../utils/format.js';

export function Notifications() {
  const { data, loading, error, reload } = useFetch('/notifications', { initial: [] });
  const act = useAction();
  return (
    <>
      <PageHeader heading="Notifications"><button type="button" className="btn-outline" onClick={() => act(async () => { await api.put('/notifications/read-all'); reload(); })}>Mark all read</button></PageHeader>
      <State loading={loading} error={error}>
        {!data.length && <Empty>No notifications.</Empty>}
        <div className="space-y-2">{data.map((n) => (
          <button type="button" key={n._id} className={`card block w-full text-left ${n.isRead ? 'opacity-70' : 'border-l-4 !border-l-brand'}`} onClick={() => !n.isRead && act(async () => { await api.put(`/notifications/${n._id}/read`); reload(); })}>
            <b className="text-sm">{n.title}</b><p className="text-sm text-slate-600">{n.message}</p><span className="text-xs text-slate-400">{dateTime(n.createdAt)}</span>
          </button>
        ))}</div>
      </State>
    </>
  );
}

export function Support() {
  const { data, loading, error, reload } = useFetch('/complaints', { initial: [] });
  const bookings = useFetch('/bookings', { initial: [] });
  const [form, setForm] = useState({ subject: '', description: '', bookingId: '' });
  const act = useAction();
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <>
      <PageHeader heading="Support" sub="Report a parking problem or raise a dispute." />
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card h-fit space-y-3" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post('/complaints', form), 'Complaint submitted')) { setForm({ subject: '', description: '', bookingId: '' }); reload(); } }}>
          <Field label="Related booking"><select className="input" value={form.bookingId} onChange={set('bookingId')}><option value="">None</option>{bookings.data.map((b) => <option key={b._id} value={b._id}>{b.bookingId} • {b.parkingLocationId?.parkingName}</option>)}</select></Field>
          <Field label="Subject"><input className="input" required minLength={3} value={form.subject} onChange={set('subject')} /></Field>
          <Field label="Describe the problem"><textarea className="input" rows={4} required minLength={5} value={form.description} onChange={set('description')} /></Field>
          <button type="submit" className="btn-primary w-full">Submit</button>
        </form>
        <State loading={loading} error={error}>
          <div className="space-y-2">
            {!data.length && <Empty>No complaints.</Empty>}
            {data.map((c) => <div key={c._id} className="card"><div className="flex justify-between gap-2"><b className="text-sm">{c.subject}</b><Badge value={c.complaintStatus} /></div><p className="text-sm text-slate-600">{c.description}</p>{c.adminResponse && <p className="mt-2 rounded-lg bg-brand-light p-2 text-sm"><b>Support:</b> {c.adminResponse}</p>}</div>)}
          </div>
        </State>
      </div>
    </>
  );
}

export function Profile() {
  const { user, setUser, signIn } = useAuth();
  const act = useAction();
  const toast = useToast();
  const [form, setForm] = useState({ name: user.name, phone: user.phone, city: user.city || '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [otp, setOtp] = useState({ type: '', value: '' });
  const send = (type) => act(async () => {
    const r = await api.post('/auth/send-code', { type });
    if (r.devOtp) toast(`Development mode: your code is ${r.devOtp}`, 'code');
    setOtp({ type, value: '' });
  }, 'Code sent');

  return (
    <>
      <PageHeader heading="Profile Settings" sub={user.email} />
      <div className="grid gap-4 lg:grid-cols-2">
        <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); act(async () => setUser(await api.put('/users/profile', form)), 'Profile saved'); }}>
          <h2 className="font-bold">Personal information</h2>
          <div className="flex items-center gap-3">
            {user.profileImage ? <img src={asset(user.profileImage)} alt="" className="h-16 w-16 rounded-full object-cover" /> : <span className="grid h-16 w-16 place-items-center rounded-full bg-brand text-2xl font-bold text-white">{user.name[0]}</span>}
            <input aria-label="Profile photo" type="file" accept="image/*" className="text-sm" onChange={(e) => act(async () => setUser(await uploadFiles('/users/profile/photo', 'photo', e.target.files)), 'Photo updated')} />
          </div>
          <Field label="Name"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Mobile"><input className="input" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} required /></Field>
          {user.role === 'customer' && <Field label="Home city (used to show local parking first)"><input className="input" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} maxLength={100} /></Field>}
          <button type="submit" className="btn-primary">Save</button>
        </form>
        <div className="space-y-4">
          {user.role !== 'admin' && (
            <div className="card space-y-3">
              <h2 className="font-bold">Verification</h2>
              {[['email', 'Email', user.isVerified], ['phone', 'Mobile', user.phoneVerified]].map(([type, label, ok]) => (
                <div key={type} className="flex items-center justify-between text-sm"><span>{label}</span>{ok ? <Badge value="approved" /> : <button type="button" className="btn-outline btn-sm" onClick={() => send(type)}>Send code</button>}</div>
              ))}
              {otp.type && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); act(async () => { setUser(await api.post('/auth/verify-code', { type: otp.type, otp: otp.value })); setOtp({ type: '', value: '' }); }, 'Verified'); }}>
                  <input aria-label="Verification code" className="input" placeholder={`Code sent to your ${otp.type}`} value={otp.value} onChange={(e) => setOtp({ ...otp, value: e.target.value })} />
                  <button type="submit" className="btn-primary">Verify</button>
                </form>
              )}
            </div>
          )}
          {user.role === 'owner' && (
            <div className="card space-y-2">
              <h2 className="font-bold">Identity documents</h2>
              <p className="text-xs text-slate-500">ID proof (JPG, PNG or PDF). Only you and the admin can view these.</p>
              <input aria-label="Identity documents" type="file" multiple accept="image/*,application/pdf" className="text-sm" onChange={(e) => act(() => uploadFiles('/users/identity-documents', 'documents', e.target.files), 'Documents uploaded')} />
            </div>
          )}
          <form className="card space-y-3" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await api.put('/users/change-password', pw); signIn({ token: r.token, user }); setPw({ currentPassword: '', newPassword: '' }); }, 'Password changed'); }}>
            <h2 className="font-bold">Change password</h2>
            <input aria-label="Current password" className="input" type="password" placeholder="Current password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
            <input aria-label="New password" className="input" type="password" placeholder="New password (8+ characters)" required minLength={8} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />
            <button type="submit" className="btn-outline">Update password</button>
          </form>
        </div>
      </div>
    </>
  );
}
