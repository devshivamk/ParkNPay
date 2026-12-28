# ParkNPay – Smart Pay & Park Management System

MERN app: React + Vite + Tailwind, Express REST API, MongoDB/Mongoose, Socket.IO, Razorpay, QR tickets.

## Run it on your computer

You need **Node.js 20.19 or newer** and **MongoDB** (a local install, or a free MongoDB Atlas cluster).

```bash
npm run install:all
cp server/.env.example server/.env      # Windows: copy server\.env.example server\.env
# edit server/.env: set MONGO_URI (your Atlas string) and JWT_SECRET
npm run seed                            # demo data; ERASES that database. For Atlas: npm run seed -- --yes
npm run dev
```

Open http://localhost:5173

### Demo accounts (password `Password@123`)

| Role | Email |
|---|---|
| Customer | customer@parknpay.in |
| Parking owner | owner@parknpay.in |
| Parking attendant | staff@parknpay.in |
| Admin | admin@parknpay.in |

### Try the whole workflow
1. Customer: Search Parking → View Details → Book Now → pick a slot → pay.
2. Attendant: QR Scanner → scan the ticket (or type the booking ID) → Record entry → Record exit.
   Entry opens 30 minutes before the booked time.
3. Owner: add a location; it appears in customer search immediately. Then add its photos, optional documents, slots and prices.
4. Admin: manage, reject or suspend locations if needed.

## Settings (server/.env)

| Feature | What to set | Without it |
|---|---|---|
| Payments | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` (use test keys first) | Demo mode if `ALLOW_MOCK_PAYMENTS=true`, otherwise payments are off |
| Webhook | `RAZORPAY_WEBHOOK_SECRET`; URL `https://<api>/api/payments/webhook`, events `payment.captured`, `payment.failed`, `refund.processed` | A payment whose browser closes early is not confirmed |
| Email | `SMTP_*` | Emails print in the server console |
| SMS / OTP | `SMS_API_URL`, `SMS_API_KEY` (receives `{to, message}` JSON; adapt `services/notify.js` to your provider) | SMS prints in the console |
| Google Maps | `VITE_GOOGLE_MAPS_API_KEY` in `client/.env` | OpenStreetMap is used |

## Deploy

1. **MongoDB Atlas**: create a cluster and copy the connection string.
2. **Render** (API): use `render.yaml`. Set `MONGO_URI` and `CLIENT_URL` (your Vercel URL, no trailing slash).
3. **Vercel** (frontend): root directory `client`, set `VITE_API_URL` to the Render URL.
4. Create your admin from your computer, with `server/.env` pointing at Atlas:
   `cd server && node create-admin.js "Your Name" you@example.com 9876543210 "a-strong-password"`

Before real users:
- Never set `ALLOW_MOCK_PAYMENTS` or `SHOW_DEV_OTP` to true on a public server, and never seed it (demo passwords are public).
- Uploaded files are stored on the server disk. Render's free disk is wiped on redeploy, so add a persistent disk or move uploads to S3/Cloudinary.
- Run a single API instance (live updates and scheduled clean-up are in-process).
- Camera scanning needs HTTPS (or localhost).

## Tests

```bash
npm test        # needs MongoDB on localhost; uses and drops the database "parknpay_test"
```

## How key things work
- **No double booking:** each booking locks its slot in 15-minute blocks, enforced by a unique database index.
- **Payment hold:** an unpaid booking holds the slot for 10 minutes. A late or duplicate payment is refunded.
- **Extra time:** after a 15-minute grace period, each started hour costs hourly rate × 1.5 (owner can change).
- **Cancellation:** full refund up to 2 hours before entry, then 50% (owner can change). No-shows are not refunded.
- **Payouts:** the platform holds online payments; the admin transfers the money by bank and records it in Commission.

## Not included
- IoT sensors, number plate recognition, AI assistant, gate control, mobile app (listed as future work in the brief).
- Automatic recurring billing: weekly and monthly passes are renewed manually.
- Verification of email and mobile is available but not required before booking.

## Folder structure
```
client/src/  components pages layouts context hooks services routes utils
server/      config controllers middleware models routes services utils uploads tests
```
