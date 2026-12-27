import { money } from '../utils/helpers.js';

const net = (p) => p.amount - p.refundAmount;

/** Revenue buckets ending now, e.g. the last 14 days. */
export function series(payments, unit, n, value = net) {
  const start = (d) => {
    const x = new Date(d);
    x.setHours(0, 0, 0, 0);
    if (unit === 'week') x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    if (unit === 'month') x.setDate(1);
    if (unit === 'year') x.setMonth(0, 1);
    return x;
  };
  const label = (d) => d.toLocaleDateString('en-IN', unit === 'month' ? { month: 'short' } : unit === 'year' ? { year: 'numeric' } : { day: 'numeric', month: 'short' });
  const out = [];
  const cursor = start(new Date());
  for (let i = 0; i < n; i += 1) {
    out.unshift({ key: +cursor, label: label(cursor), value: 0 });
    if (unit === 'day') cursor.setDate(cursor.getDate() - 1);
    if (unit === 'week') cursor.setDate(cursor.getDate() - 7);
    if (unit === 'month') cursor.setMonth(cursor.getMonth() - 1);
    if (unit === 'year') cursor.setFullYear(cursor.getFullYear() - 1);
  }
  const map = new Map(out.map((o) => [o.key, o]));
  for (const p of payments) { const o = map.get(+start(p.createdAt)); if (o) o.value = money(o.value + value(p)); }
  return out.map(({ label: l, value: v }) => ({ label: l, value: v }));
}

/** Online money is held by the platform; cash is already with the owner, who owes commission on it. */
export function earnings(payments, payouts) {
  const gross = money(payments.reduce((s, p) => s + net(p), 0));
  const commission = money(payments.reduce((s, p) => s + p.commission, 0));
  const cash = money(payments.filter((p) => p.paymentMethod === 'cash').reduce((s, p) => s + net(p), 0));
  const paidOut = money(payouts.reduce((s, p) => s + p.amount, 0));
  return { gross, commission, net: money(gross - commission), cash, paidOut, pendingPayout: money(gross - cash - commission - paidOut) };
}
