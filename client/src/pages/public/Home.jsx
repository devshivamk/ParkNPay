import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { MapPin, Radio, ShieldCheck, QrCode, Headset, Search, CalendarCheck, CreditCard, Car } from 'lucide-react';

export default function Home() {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const features = [[Radio, 'Real-Time', 'Availability'], [ShieldCheck, 'Secure', 'Payments'], [QrCode, 'QR Code', 'Entry/Exit'], [Headset, '24/7', 'Support']];
  const steps = [[Search, 'Find', 'Search by area, landmark or PIN code, or use your GPS.'], [CalendarCheck, 'Book', 'Pick your time and the exact slot you want.'], [CreditCard, 'Pay', 'UPI, cards, net banking or wallets.'], [Car, 'Park', 'Show your QR ticket at the gate and drive in.']];
  return (
    <>
      <section className="relative overflow-hidden bg-navy text-white">
        <img src="/img/hero.svg" alt="" className="absolute inset-0 h-full w-full object-cover" />
        <div className="absolute inset-0 bg-gradient-to-r from-navy via-navy/85 to-navy/10" />
        <div className="relative mx-auto max-w-6xl px-4 py-16 md:py-24">
          <h1 className="text-4xl font-extrabold tracking-tight md:text-6xl">Find. Book. Pay. <span className="text-blue-400">Park.</span></h1>
          <p className="mt-3 text-xl md:text-2xl">Smart Parking Management System</p>
          <p className="mt-4 max-w-md text-blue-100">Discover nearby parking, reserve your slot, and pay securely — all in one place.</p>
          <form className="mt-6 flex max-w-md items-center gap-2 rounded-xl bg-white p-2" onSubmit={(e) => { e.preventDefault(); navigate(`/search?q=${encodeURIComponent(q)}`); }}>
            <MapPin className="ml-2 shrink-0 text-brand" />
            <input aria-label="Search parking" className="min-w-0 flex-1 text-sm text-ink outline-none" placeholder="Search by area, city or landmark..." value={q} onChange={(e) => setQ(e.target.value)} />
            <button type="submit" className="btn-primary">Search</button>
          </form>
          <div className="mt-10 grid max-w-2xl grid-cols-2 gap-4 sm:grid-cols-4">
            {features.map(([Icon, a, b]) => (
              <div key={a} className="flex items-center gap-3 text-sm font-semibold">
                <span className="rounded-full bg-brand/60 p-2.5"><Icon size={20} /></span><span>{a}<br />{b}</span>
              </div>
            ))}
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-center text-2xl font-bold">How it works</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([Icon, h, p], i) => (
            <div key={h} className="card !p-6"><Icon className="text-brand" size={28} /><h3 className="mt-3 font-bold">{i + 1}. {h}</h3><p className="mt-1 text-sm text-slate-500">{p}</p></div>
          ))}
        </div>
        <div className="card mt-10 flex flex-wrap items-center justify-between gap-4 !bg-brand !p-8 text-white">
          <div><h2 className="text-xl font-bold">Have parking space to spare?</h2><p className="text-blue-100">List it on ParkNPay and start earning.</p></div>
          <Link to="/register?role=owner" className="btn bg-white text-brand">Register as parking owner</Link>
        </div>
      </section>
    </>
  );
}
