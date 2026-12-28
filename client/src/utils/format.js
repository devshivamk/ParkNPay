export const VEHICLE_TYPES = { two_wheeler: 'Two Wheeler', four_wheeler: 'Four Wheeler', suv: 'SUV', commercial: 'Commercial' };
export const FACILITIES = ['CCTV', '24/7', 'Covered', 'Open', 'Security Guards', 'EV Charging', 'Wheelchair Access', 'Washroom', 'Waiting Area', 'Valet', 'Car Wash', 'Night Parking', 'Indoor', 'Outdoor', 'Fire Safety', 'Lighting', 'Drinking Water'];

export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
export const date = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
export const time = (d) => (d ? new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : '—');
export const clockTime = (value) => {
  const match = /^(2[0-3]|[01]\d):([0-5]\d)$/.exec(value || '');
  return match ? new Date(2000, 0, 1, Number(match[1]), Number(match[2])).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true }) : value || '—';
};
export const dateTime = (d) => (d ? `${date(d)}, ${time(d)}` : '—');
export const range = (b) => `${date(b.entryDateTime)} • ${time(b.entryDateTime)} – ${date(b.entryDateTime) === date(b.expectedExitDateTime) ? '' : `${date(b.expectedExitDateTime)}, `}${time(b.expectedExitDateTime)}`;
export const title = (s) => String(s || '').replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

// Value for <input type="datetime-local">, rounded up to the next 15 minutes.
export const inputTime = (d = new Date()) => {
  const x = new Date(Math.ceil(d.getTime() / 900000) * 900000);
  return new Date(x - x.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export function downloadCsv(name, rows) {
  if (!rows.length) return;
  // Leading = + - @ would be run as a formula by spreadsheet apps.
  const cell = (v) => { const s = String(v ?? ''); return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`; };
  const csv = [Object.keys(rows[0]).map(cell).join(','), ...rows.map((r) => Object.values(r).map(cell).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv' }));
  a.download = `${name}.csv`;
  a.click();
}

// Draws a ticket or receipt to a PNG and downloads it.
export async function downloadSlip(filename, heading, rows, qr) {
  const canvas = document.createElement('canvas');
  const height = 150 + rows.length * 46 + (qr ? 340 : 20);
  canvas.width = 640; canvas.height = height;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, 640, height);
  c.fillStyle = '#0c2250'; c.fillRect(0, 0, 640, 100);
  c.fillStyle = '#fff'; c.font = 'bold 30px sans-serif'; c.fillText('ParkNPay', 32, 46);
  c.font = '18px sans-serif'; c.fillText(heading, 32, 78);
  rows.forEach(([k, v], i) => {
    c.fillStyle = '#64748b'; c.font = '18px sans-serif'; c.fillText(k, 32, 150 + i * 46);
    c.fillStyle = '#111a2e'; c.font = 'bold 19px sans-serif'; c.fillText(String(v).slice(0, 38), 230, 150 + i * 46);
  });
  if (qr) {
    const img = new Image();
    img.src = qr;
    await img.decode();
    c.drawImage(img, 170, 130 + rows.length * 46, 300, 300);
  }
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `${filename}.png`;
  a.click();
}
export const ticket = (b) => downloadSlip(`ticket-${b.bookingId}`, 'Parking ticket', [
  ['Booking ID', b.bookingId], ['Name', b.customerName], ['Vehicle', b.vehicleNumber], ['Parking', b.parkingLocationId.parkingName],
  ['Slot', b.parkingSlotId.slotNumber], ['Entry', dateTime(b.entryDateTime)], ['Exit', dateTime(b.expectedExitDateTime)], ['Amount', `Rs. ${b.finalAmount}`],
], b.qrCode);
