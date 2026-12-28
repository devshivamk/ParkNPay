import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, asset, uploadFiles } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import MapView from '../../components/MapView.jsx';
import { State, Badge, Field, Empty, PageHeader, useAction } from '../../components/ui.jsx';
import { FACILITIES, VEHICLE_TYPES } from '../../utils/format.js';

export function Locations() {
  const { data, loading, error, reload } = useFetch('/parking/mine', { initial: [] });
  const act = useAction();
  return (
    <>
      <PageHeader heading="My Parking Locations"><Link to="/owner/locations/new" className="btn-primary">Add location</Link></PageHeader>
      <State loading={loading} error={error}>
        {!data.length && <Empty>No locations yet.</Empty>}
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {data.map((l) => (
            <div key={l._id} className="card">
              <img src={asset(l.images[0])} alt="" className="h-36 w-full rounded-lg object-cover" />
              <div className="mt-2 flex justify-between gap-2"><h2 className="font-bold">{l.parkingName}</h2><Badge value={l.approvalStatus} /></div>
              <p className="text-xs text-slate-500">{l.address}, {l.city}</p>
              <p className="text-sm">{l.total} slots • {l.available} free • {l.documentCount} documents</p>
              {l.rejectionReason && <p className="text-xs text-red-600">{l.rejectionReason}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <Link className="btn-outline btn-sm" to={`/owner/locations/${l._id}`}>Edit</Link>
                <Link className="btn-outline btn-sm" to={`/owner/slots?location=${l._id}`}>Slots</Link>
                <Link className="btn-outline btn-sm" to={`/owner/pricing?location=${l._id}`}>Pricing</Link>
                <button type="button" className="btn-outline btn-sm" onClick={() => act(async () => { await api.put(`/parking/${l._id}`, { isActive: !l.isActive }); reload(); })}>{l.isActive ? 'Close bookings' : 'Open bookings'}</button>
                <button type="button" className="btn-danger btn-sm" onClick={() => window.confirm(`Delete ${l.parkingName}?`) && act(async () => { await api.delete(`/parking/${l._id}`); reload(); }, 'Removed')}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </State>
    </>
  );
}

const blank = { parkingName: '', description: '', address: '', area: '', landmark: '', city: '', pincode: '', latitude: '', longitude: '', openingTime: '00:00', closingTime: '23:59', facilities: [], vehicleTypes: ['four_wheeler'] };

export function LocationForm() {
  const { id } = useParams();
  const isNew = id === 'new';
  const navigate = useNavigate();
  const act = useAction();
  const existing = useFetch(isNew ? null : `/parking/${id}`);
  const [form, setForm] = useState(blank);
  useEffect(() => { setForm(existing.data ? { ...blank, ...existing.data } : blank); }, [existing.data]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const toggle = (k, v) => setForm({ ...form, [k]: form[k].includes(v) ? form[k].filter((x) => x !== v) : [...form[k], v] });

  const submit = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.keys(blank).map((k) => [k, form[k]]));
    const saved = await act(() => (isNew ? api.post('/parking', body) : api.put(`/parking/${id}`, body)), isNew ? 'Location added and published. Now add photos and documents.' : 'Saved');
    if (saved && isNew) navigate(`/owner/locations/${saved._id}`, { replace: true });
    else if (saved) existing.reload();
  };
  const input = (k, label, props = {}) => <Field label={label}><input className="input" value={form[k] ?? ''} onChange={set(k)} {...props} /></Field>;

  return (
    <State loading={existing.loading && !existing.data} error={existing.error}>
      <PageHeader heading={isNew ? 'Add Parking Location' : `Edit ${form.parkingName}`}>{!isNew && form.approvalStatus && <Badge value={form.approvalStatus} />}</PageHeader>
      <form className="grid gap-4 xl:grid-cols-2" onSubmit={submit}>
        <div className="card space-y-3">
          {input('parkingName', 'Parking name', { required: true })}
          <Field label="Description"><textarea className="input" rows={3} value={form.description || ''} onChange={set('description')} /></Field>
          {input('address', 'Complete address', { required: true })}
          <div className="grid grid-cols-2 gap-3">{input('area', 'Area')}{input('landmark', 'Landmark')}{input('city', 'City', { required: true })}{input('pincode', 'PIN code', { required: true, pattern: '[0-9]{6}' })}{input('openingTime', 'Opens', { type: 'time', lang: 'en-US' })}{input('closingTime', 'Closes', { type: 'time', lang: 'en-US' })}</div>
        </div>
        <div className="card space-y-3">
          <p className="label">Click the map to set the exact position</p>
          <MapView className="h-60" picked={[form.latitude, form.longitude]} onPick={(lat, lng) => setForm((f) => ({ ...f, latitude: +lat.toFixed(6), longitude: +lng.toFixed(6) }))} />
          <div className="grid grid-cols-2 gap-3">{input('latitude', 'Latitude', { required: true, type: 'number', step: 'any' })}{input('longitude', 'Longitude', { required: true, type: 'number', step: 'any' })}</div>
          <div><p className="label">Supported vehicle categories</p><div className="flex flex-wrap gap-3 text-sm">{Object.entries(VEHICLE_TYPES).map(([k, v]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={form.vehicleTypes.includes(k)} onChange={() => toggle('vehicleTypes', k)} />{v}</label>)}</div></div>
          <div><p className="label">Facilities</p><div className="grid grid-cols-2 gap-1 text-sm sm:grid-cols-3">{FACILITIES.map((f) => <label key={f} className="flex items-center gap-1"><input type="checkbox" checked={form.facilities.includes(f)} onChange={() => toggle('facilities', f)} />{f}</label>)}</div></div>
        </div>
        <button type="submit" className="btn-primary xl:col-span-2">{isNew ? 'Add location' : 'Save changes'}</button>
      </form>
      {!isNew && existing.data && (
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="card space-y-2">
            <h2 className="font-bold">Parking photos</h2>
            <div className="grid grid-cols-4 gap-2">{existing.data.images.map((u) => <button type="button" key={u} title="Remove photo" onClick={() => window.confirm('Remove this photo?') && act(async () => { await api.delete(`/parking/${id}/images`, { data: { url: u } }); existing.reload(); })}><img src={asset(u)} alt="" className="h-16 w-full rounded object-cover" /></button>)}</div>
            <input aria-label="Upload photos" type="file" multiple accept="image/*" className="text-sm" onChange={(e) => act(async () => { await uploadFiles(`/parking/${id}/images`, 'images', e.target.files); existing.reload(); }, 'Photos uploaded')} />
          </div>
          <div className="card space-y-2">
            <h2 className="font-bold">Ownership documents</h2>
            <p className="text-xs text-slate-500">Optional ownership or authorisation proof for admin records (JPG, PNG or PDF).</p>
            <input aria-label="Upload documents" type="file" multiple accept="image/*,application/pdf" className="text-sm" onChange={(e) => act(() => uploadFiles(`/parking/${id}/documents`, 'documents', e.target.files), 'Documents uploaded')} />
          </div>
        </div>
      )}
    </State>
  );
}
