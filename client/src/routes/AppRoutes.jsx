import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth, homeFor } from '../context/AuthContext.jsx';
import PublicLayout from '../layouts/PublicLayout.jsx';
import DashboardLayout from '../layouts/DashboardLayout.jsx';
import { Loader, Empty } from '../components/ui.jsx';
import Home from '../pages/public/Home.jsx';

const cache = new Map();
const pick = (load, name, props) => {
  if (!cache.has(load)) cache.set(load, {});
  const C = (cache.get(load)[name] ||= lazy(() => load().then((m) => ({ default: m[name] }))));
  return <C {...props} />;
};
const info = () => import('../pages/public/Info.jsx');
const authPages = () => import('../pages/public/Auth.jsx');
const search = () => import('../pages/public/Search.jsx');
const details = () => import('../pages/public/Details.jsx');
const checkout = () => import('../pages/customer/Checkout.jsx');
const customer = () => import('../pages/customer/index.jsx');
const shared = () => import('../pages/customer/Shared.jsx');
const overview = () => import('../pages/owner/Overview.jsx');
const locations = () => import('../pages/owner/Locations.jsx');
const manage = () => import('../pages/owner/Manage.jsx');
const gate = () => import('../pages/owner/Gate.jsx');
const admin = () => import('../pages/admin/index.jsx');

function Require({ role, children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: pathname }} />;
  if (role && user.role !== role) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

// Public pages show the dashboard sidebar once someone is signed in.
function Browse() {
  const { user } = useAuth();
  return user ? <DashboardLayout /> : <PublicLayout />;
}
const Pad = ({ children }) => {
  const { user } = useAuth();
  return user ? children : <div className="mx-auto max-w-6xl px-4 py-6">{children}</div>;
};

export default function AppRoutes() {
  const { loading } = useAuth();
  if (loading) return <Loader />;
  return (
    <Suspense fallback={<Loader />}>
      <Routes>
        <Route element={<PublicLayout />}>
          <Route index element={<Home />} />
          <Route path="about" element={pick(info, 'About')} />
          <Route path="contact" element={pick(info, 'Contact')} />
          <Route path="login" element={pick(authPages, 'Login')} />
          <Route path="register" element={pick(authPages, 'Register')} />
          <Route path="forgot-password" element={pick(authPages, 'Forgot')} />
        </Route>

        <Route element={<Browse />}>
          <Route path="search" element={<Pad>{pick(search, 'default')}</Pad>} />
          <Route path="map" element={<Pad>{pick(search, 'default', { mapOnly: true })}</Pad>} />
          <Route path="parking/:id" element={<Pad>{pick(details, 'default')}</Pad>} />
        </Route>

        <Route element={<Require role="customer"><DashboardLayout /></Require>}>
          <Route path="book/:id" element={pick(checkout, 'Book')} />
          <Route path="pay/:id" element={pick(checkout, 'Pay')} />
          <Route path="booking/:id" element={pick(checkout, 'Confirmation')} />
          <Route path="customer">
            <Route index element={pick(customer, 'Overview')} />
            <Route path="bookings" element={pick(customer, 'MyBookings')} />
            <Route path="vehicles" element={pick(customer, 'Vehicles')} />
            <Route path="favourites" element={pick(customer, 'Favourites')} />
            <Route path="passes" element={pick(customer, 'Passes')} />
            <Route path="pay-pass/:id" element={pick(checkout, 'Pay', { pass: true })} />
            <Route path="payments" element={pick(customer, 'Payments')} />
            <Route path="reviews" element={pick(customer, 'MyReviews')} />
            <Route path="notifications" element={pick(shared, 'Notifications')} />
            <Route path="support" element={pick(shared, 'Support')} />
            <Route path="profile" element={pick(shared, 'Profile')} />
          </Route>
        </Route>

        <Route path="owner" element={<Require role="owner"><DashboardLayout /></Require>}>
          <Route index element={pick(overview, 'Overview')} />
          <Route path="revenue" element={pick(overview, 'Revenue')} />
          <Route path="locations" element={pick(locations, 'Locations')} />
          <Route path="locations/:id" element={pick(locations, 'LocationForm')} />
          <Route path="slots" element={pick(manage, 'Slots')} />
          <Route path="pricing" element={pick(manage, 'Pricing')} />
          <Route path="staff" element={pick(manage, 'Staff')} />
          <Route path="offers" element={pick(manage, 'Offers')} />
          <Route path="reviews" element={pick(manage, 'OwnerReviews')} />
          <Route path="bookings" element={pick(gate, 'GateBookings')} />
          <Route path="scanner" element={pick(gate, 'Scanner')} />
          <Route path="walk-in" element={pick(gate, 'WalkIn')} />
          <Route path="notifications" element={pick(shared, 'Notifications')} />
          <Route path="support" element={pick(shared, 'Support')} />
          <Route path="profile" element={pick(shared, 'Profile')} />
        </Route>

        <Route path="staff" element={<Require role="staff"><DashboardLayout /></Require>}>
          <Route index element={pick(gate, 'Scanner')} />
          <Route path="walk-in" element={pick(gate, 'WalkIn')} />
          <Route path="bookings" element={pick(gate, 'GateBookings')} />
        </Route>

        <Route path="admin" element={<Require role="admin"><DashboardLayout /></Require>}>
          <Route index element={pick(admin, 'Dashboard')} />
          <Route path="customers" element={pick(admin, 'People', { role: 'customer', key: 'c' })} />
          <Route path="owners" element={pick(admin, 'People', { role: 'owner', key: 'o' })} />
          <Route path="approvals" element={pick(admin, 'Parking', { approvals: true })} />
          <Route path="parking" element={pick(admin, 'Parking')} />
          <Route path="bookings" element={pick(gate, 'GateBookings')} />
          <Route path="payments" element={pick(admin, 'Payments')} />
          <Route path="refunds" element={pick(admin, 'Payments', { refunds: true })} />
          <Route path="commission" element={pick(admin, 'Commission')} />
          <Route path="complaints" element={pick(admin, 'Complaints')} />
          <Route path="coupons" element={pick(manage, 'Offers', { admin: true })} />
          <Route path="reports" element={pick(admin, 'Reports')} />
          <Route path="settings" element={pick(admin, 'Settings')} />
          <Route path="notifications" element={pick(shared, 'Notifications')} />
        </Route>

        <Route path="*" element={<div className="p-10"><Empty>Page not found.</Empty></div>} />
      </Routes>
    </Suspense>
  );
}
