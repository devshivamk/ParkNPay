import { DEFAULT_RATES } from '../utils/constants.js';
import { money, fail } from '../utils/helpers.js';

const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function rateFor(location, vehicleType) {
  const own = location.pricing?.rates?.[vehicleType];
  return Object.fromEntries(Object.entries(DEFAULT_RATES[vehicleType]).map(([k, v]) => [k, own?.[k] ?? v]));
}

export function surge(location, start, occupancy = 0) {
  const p = location.pricing || {};
  const applied = [];
  let day = 1;
  const consider = (mult, label) => { if (mult > day) { day = mult; applied[0] = `${label} ×${mult}`; } };
  if ([0, 6].includes(start.getDay())) consider(p.weekendMultiplier, 'Weekend');
  if (p.holidays?.includes(ymd(start))) consider(p.holidayMultiplier, 'Holiday');
  for (const e of p.events || []) if (start >= e.from && start <= e.to) consider(e.multiplier, e.name || 'Event');
  let total = day;
  const peak = (p.peakHours || []).find((h) => start.getHours() >= h.start && start.getHours() < h.end);
  if (peak?.multiplier > 1) { total *= peak.multiplier; applied.push(`Peak hours ×${peak.multiplier}`); }
  if (p.demand?.enabled && occupancy >= p.demand.threshold) { total *= p.demand.multiplier; applied.push(`High demand ×${p.demand.multiplier}`); }
  return { multiplier: total, applied };
}

export function quote(location, vehicleType, entry, exit, occupancy = 0) {
  const start = new Date(entry);
  const minutes = Math.round((new Date(exit) - start) / 60000);
  if (!(minutes > 0)) fail(400, 'Exit time must be after entry time');
  const rate = rateFor(location, vehicleType);
  if (minutes <= (location.pricing?.freeMinutes ?? 15)) return { minutes, amount: 0, applied: ['Free parking window'], rate };
  const hours = Math.ceil(minutes / 60);
  const days = Math.floor(hours / 24);
  let amount = days * rate.daily + Math.min((hours % 24) * rate.hourly, rate.daily);
  const applied = [];
  const overnight = (start.getHours() >= 20 || start.getHours() < 2) && new Date(exit).getHours() <= 10 && hours <= 14;
  if (overnight && rate.overnight < amount) { amount = rate.overnight; applied.push('Overnight rate'); }
  const s = surge(location, start, occupancy);
  return { minutes, amount: money(amount * s.multiplier), applied: [...applied, ...s.applied], rate };
}

export function extraCharge(location, booking, exitAt) {
  const late = Math.round((exitAt - booking.expectedExitDateTime) / 60000);
  if (late <= (location.pricing?.freeMinutes ?? 15)) return 0;
  const { hourly } = rateFor(location, booking.vehicleType);
  return money(Math.ceil(late / 60) * hourly * (location.pricing?.extraTimeMultiplier ?? 1.5));
}

export function isOpen(location, entry, exit) {
  const { openingTime: o = '00:00', closingTime: c = '23:59' } = location;
  if (o === '00:00' && c >= '23:59') return true;
  const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const at = (d) => d.getHours() * 60 + d.getMinutes();
  const length = (exit - entry) / 60000;
  const open = mins(o);
  const span = (mins(c) - open + 1440) % 1440; // handles lots that close after midnight
  const offset = (at(entry) - open + 1440) % 1440;
  return offset + length <= span;
}
