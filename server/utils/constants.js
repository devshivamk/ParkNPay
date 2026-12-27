export const VEHICLE_TYPES = ['two_wheeler', 'four_wheeler', 'suv', 'commercial'];
export const VEHICLE_LABELS = {
  two_wheeler: 'Two Wheeler', four_wheeler: 'Four Wheeler', suv: 'SUV', commercial: 'Commercial',
};
export const FACILITIES = [
  'CCTV', '24/7', 'Covered', 'Open', 'Security Guards', 'EV Charging', 'Wheelchair Access', 'Washroom',
  'Waiting Area', 'Valet', 'Car Wash', 'Night Parking', 'Indoor', 'Outdoor', 'Fire Safety', 'Lighting', 'Drinking Water',
];
export const DEFAULT_RATES = {
  two_wheeler: { hourly: 10, daily: 60, overnight: 40, weekly: 300, monthly: 900 },
  four_wheeler: { hourly: 30, daily: 200, overnight: 120, weekly: 1000, monthly: 3000 },
  suv: { hourly: 40, daily: 300, overnight: 180, weekly: 1500, monthly: 4500 },
  commercial: { hourly: 50, daily: 400, overnight: 250, weekly: 2000, monthly: 6000 },
};
// Bookings in these states hold their slot for their time window.
export const HOLDING = ['pending_payment', 'confirmed', 'active', 'payment_due'];
export const BUCKET_MS = 15 * 60 * 1000;
export const HOLD_MINUTES = 10;
