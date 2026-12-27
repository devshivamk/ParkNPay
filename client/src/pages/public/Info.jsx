import { useForm } from 'react-hook-form';
import { Mail, Phone } from 'lucide-react';
import { api } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { Field, useAction } from '../../components/ui.jsx';

export function About() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-14">
      <h1 className="text-3xl font-bold">About ParkNPay</h1>
      <p className="text-slate-600">ParkNPay connects people looking for parking with individuals, malls, hospitals, colleges, societies and commercial providers who have space to offer.</p>
      <p className="text-slate-600">Our aim is to reduce traffic congestion, save drivers time, put unused parking space to work, and make parking cashless and transparent.</p>
      <div className="grid gap-4 sm:grid-cols-3">
        {[['Drivers', 'See live availability, compare prices and reserve before you leave home.'], ['Owners', 'Manage slots, prices, staff and earnings from one dashboard.'], ['Trust', 'Every listing is verified by our team before it goes live.']].map(([h, p]) => <div key={h} className="card"><h3 className="font-bold text-brand">{h}</h3><p className="mt-1 text-sm text-slate-500">{p}</p></div>)}
      </div>
    </div>
  );
}

export function Contact() {
  const { register, handleSubmit, reset, formState: { isSubmitting } } = useForm();
  const act = useAction();
  const { data: s } = useFetch('/settings');
  return (
    <div className="mx-auto max-w-xl px-4 py-14">
      <h1 className="text-3xl font-bold">Contact us</h1>
      {s && <p className="mt-2 flex flex-wrap gap-4 text-sm text-slate-500"><span className="flex items-center gap-1"><Mail size={15} />{s.supportEmail}</span><span className="flex items-center gap-1"><Phone size={15} />{s.supportPhone}</span></p>}
      <form className="card mt-6 space-y-3 !p-6" onSubmit={handleSubmit(async (v) => { if (await act(() => api.post('/contact', v), 'Message sent')) reset(); })}>
        <Field label="Your name"><input className="input" required {...register('contactName')} /></Field>
        <Field label="Email"><input className="input" type="email" required {...register('contactEmail')} /></Field>
        <Field label="Subject"><input className="input" required minLength={3} {...register('subject')} /></Field>
        <Field label="Message"><textarea className="input" rows={4} required minLength={5} {...register('description')} /></Field>
        <button type="submit" className="btn-primary w-full" disabled={isSubmitting}>Send message</button>
      </form>
    </div>
  );
}
