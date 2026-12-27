import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import * as I from 'lucide-react';
import { Logo, useToast } from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api, asset } from '../services/api.js';

const NAV = {
  customer: [['/customer', I.LayoutDashboard, 'Dashboard'], ['/search', I.Search, 'Search Parking'], ['/customer/bookings', I.CalendarDays, 'My Bookings'], ['/customer/vehicles', I.Car, 'My Vehicles'], ['/customer/favourites', I.Heart, 'Favorites'], ['/customer/passes', I.Ticket, 'My Passes'], ['/customer/payments', I.CreditCard, 'Payments'], ['/customer/reviews', I.Star, 'Reviews'], ['/customer/notifications', I.Bell, 'Notifications'], ['/customer/support', I.LifeBuoy, 'Support'], ['/customer/profile', I.User, 'Profile']],
  owner: [['/owner', I.LayoutDashboard, 'Dashboard'], ['/owner/locations', I.MapPin, 'My Locations'], ['/owner/slots', I.Grid3x3, 'Parking Slots'], ['/owner/pricing', I.IndianRupee, 'Pricing'], ['/owner/bookings', I.CalendarDays, 'Bookings'], ['/owner/scanner', I.QrCode, 'QR Scanner'], ['/owner/walk-in', I.UserPlus, 'Walk-in'], ['/owner/revenue', I.BarChart3, 'Revenue'], ['/owner/staff', I.Users, 'Staff'], ['/owner/offers', I.Tag, 'Offers'], ['/owner/reviews', I.Star, 'Reviews'], ['/owner/support', I.LifeBuoy, 'Support'], ['/owner/profile', I.User, 'Profile']],
  staff: [['/staff', I.QrCode, 'QR Scanner'], ['/staff/walk-in', I.UserPlus, 'Walk-in'], ['/staff/bookings', I.CalendarDays, 'Bookings']],
  admin: [['/admin', I.LayoutDashboard, 'Admin Dashboard'], ['/admin/customers', I.Users, 'Customers'], ['/admin/owners', I.UserCog, 'Owners'], ['/admin/approvals', I.ShieldCheck, 'Approvals'], ['/admin/parking', I.ParkingSquare, 'Parking'], ['/admin/bookings', I.CalendarDays, 'Bookings'], ['/admin/payments', I.CreditCard, 'Payments'], ['/admin/refunds', I.RotateCcw, 'Refunds'], ['/admin/commission', I.Percent, 'Commission'], ['/admin/complaints', I.MessageSquare, 'Complaints'], ['/admin/coupons', I.Tag, 'Coupons'], ['/admin/reports', I.FileBarChart, 'Reports'], ['/admin/settings', I.Settings, 'Settings']],
};

export default function DashboardLayout({ children }) {
  const { user, logout, socket } = useAuth();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const toast = useToast();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const staff = user.role === 'staff';

  const refresh = useCallback(() => {
    if (!staff) api.get('/notifications').then((n) => setUnread(n.filter((x) => !x.isRead).length)).catch(() => {});
  }, [staff]);
  useEffect(() => { setOpen(false); refresh(); }, [pathname, refresh]);
  useEffect(() => {
    const on = (n) => { toast(`${n.title}: ${n.message}`); refresh(); };
    socket?.on('notification', on);
    return () => socket?.off('notification', on);
  }, [socket, refresh, toast]);

  return (
    <div className="min-h-screen lg:pl-56">
      {open && <button type="button" aria-label="Close menu" className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`no-print fixed inset-y-0 left-0 z-50 flex w-56 flex-col gap-4 overflow-y-auto bg-gradient-to-b from-navy to-navy-light p-3 transition-transform lg:translate-x-0 ${open ? '' : '-translate-x-full'}`}>
        <div className="px-2 py-2"><Logo light /></div>
        <nav className="space-y-1">
          {NAV[user.role].map(([to, Icon, label]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand text-white' : 'text-blue-100 hover:bg-white/10'}`}>
              <Icon size={17} />{label}
            </NavLink>
          ))}
          <button type="button" onClick={() => { navigate('/'); logout(); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-blue-100 hover:bg-white/10"><I.LogOut size={17} />Logout</button>
        </nav>
        <div className="mt-auto rounded-xl bg-brand/40 p-3 text-sm font-bold text-white">Smart Parking<br />Smarter City<I.CarFront className="ml-auto mt-2 opacity-80" size={38} /></div>
      </aside>
      <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-slate-200 bg-white/90 px-4 py-2.5 backdrop-blur">
        <button type="button" aria-label="Open menu" className="lg:invisible" onClick={() => setOpen(true)}><I.Menu /></button>
        <div className="flex items-center gap-4">
          {!staff && (
            <Link to={user.role === 'customer' ? '/customer/notifications' : `/${user.role}/notifications`} aria-label="Notifications" className="relative">
              <I.Bell size={20} />
              {unread > 0 && <span className="absolute -right-2 -top-2 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">{unread}</span>}
            </Link>
          )}
          <span className="flex items-center gap-2 text-sm font-semibold">
            {user.profileImage ? <img src={asset(user.profileImage)} alt="" className="h-8 w-8 rounded-full object-cover" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-brand text-white">{user.name[0]}</span>}
            {user.name.split(' ')[0]}
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-7xl p-4 md:p-6">{children || <Outlet />}</main>
    </div>
  );
}
