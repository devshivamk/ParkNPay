import { createContext, useCallback, useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { Star, X, Loader2 } from 'lucide-react';
import { title } from '../utils/format.js';

export const Logo = ({ light, to = '/' }) => (
  <Link to={to} className={`flex items-center gap-2 text-xl font-extrabold ${light ? 'text-white' : 'text-navy'}`}>
    <img src={light ? '/logo-light.svg' : '/favicon.svg'} alt="" className="h-8 w-8" />ParkNPay
  </Link>
);

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, type = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, message, type }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), type === 'code' ? 20000 : 4000);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="fixed bottom-4 right-4 z-[2000] space-y-2" role="status">
        {items.map((i) => <div key={i.id} className={`max-w-sm rounded-lg px-4 py-3 text-sm font-medium text-white shadow-lg ${i.type === 'error' ? 'bg-red-600' : 'bg-navy'}`}>{i.message}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
/** Runs an async action and reports success or failure in a toast. */
export function useAction() {
  const toast = useToast();
  return useCallback(async (fn, success) => {
    try { const out = await fn(); if (success) toast(success); return out ?? true; } catch (e) { toast(e.message, 'error'); return null; }
  }, [toast]);
}

export const Loader = () => <div className="grid place-items-center p-12 text-brand"><Loader2 className="animate-spin" /></div>;
export const Empty = ({ children }) => <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">{children}</div>;
export function State({ loading, error, children }) {
  if (loading) return <Loader />;
  if (error) return <Empty>{error}</Empty>;
  return children;
}

export const PageHeader = ({ heading, sub, children }) => (
  <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-xl font-bold md:text-2xl">{heading}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);

export const Field = ({ label, children, className = '' }) => <label className={`block ${className}`}><span className="label">{label}</span>{children}</label>;

export const Stat = ({ icon: Icon, value, label, tone = 'blue' }) => {
  const tones = { blue: 'bg-blue-50 text-blue-600', green: 'bg-emerald-50 text-emerald-600', amber: 'bg-amber-50 text-amber-500', red: 'bg-red-50 text-red-500', violet: 'bg-violet-50 text-violet-600' };
  return (
    <div className="card flex flex-col items-center gap-1 text-center">
      <span className={`mb-1 rounded-lg p-2 ${tones[tone]}`}><Icon size={20} /></span>
      <b className="text-2xl">{value}</b><span className="text-xs text-slate-500">{label}</span>
    </div>
  );
};

const badgeTones = {
  green: 'bg-emerald-100 text-emerald-700', amber: 'bg-amber-100 text-amber-700', red: 'bg-red-100 text-red-700', blue: 'bg-blue-100 text-blue-700', slate: 'bg-slate-100 text-slate-600',
};
const statusTone = {
  confirmed: 'green', approved: 'green', success: 'green', completed: 'blue', active: 'green', processed: 'green', resolved: 'green', available: 'green',
  pending: 'amber', pending_payment: 'amber', payment_due: 'amber', in_progress: 'amber', open: 'amber', reserved: 'amber', created: 'amber',
  cancelled: 'red', rejected: 'red', failed: 'red', suspended: 'red', blocked: 'red', occupied: 'blue',
};
export const Badge = ({ value }) => <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${badgeTones[statusTone[value] || 'slate']}`}>{title(value)}</span>;

export function Table({ columns, rows, empty = 'Nothing here yet.' }) {
  if (!rows?.length) return <Empty>{empty}</Empty>;
  return (
    <div className="card overflow-x-auto !p-0">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
          <tr>{columns.map((c) => <th key={c.head} className="px-4 py-3 font-semibold">{c.head}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => <tr key={r._id || i} className="hover:bg-slate-50/60">{columns.map((c) => <td key={c.head} className="px-4 py-3 align-middle">{c.cell(r)}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

export function Modal({ heading, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[1000] grid place-items-center bg-navy/60 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={heading} className="card max-h-[90vh] w-full max-w-lg overflow-y-auto !p-6">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{heading}</h2><button type="button" aria-label="Close" onClick={onClose}><X size={20} /></button></div>
        {children}
      </div>
    </div>
  );
}

export const Stars = ({ value = 0, onChange, size = 16 }) => (
  <span className="inline-flex gap-0.5">
    {[1, 2, 3, 4, 5].map((n) => {
      const icon = <Star size={size} className={n <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />;
      return onChange ? <button type="button" key={n} aria-label={`${n} stars`} onClick={() => onChange(n)}>{icon}</button> : <span key={n}>{icon}</span>;
    })}
  </span>
);
export const Tabs = ({ options, value, onChange }) => (
  <div className="mb-4 inline-flex flex-wrap rounded-lg border border-slate-200 bg-white p-1">
    {options.map(([k, label]) => <button key={k} type="button" onClick={() => onChange(k)} className={`rounded-md px-3 py-1.5 text-sm font-medium ${value === k ? 'bg-brand text-white' : 'text-slate-600'}`}>{label}</button>)}
  </div>
);
