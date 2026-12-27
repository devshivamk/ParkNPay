import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { Logo } from '../components/ui.jsx';
import { useAuth, homeFor } from '../context/AuthContext.jsx';

export default function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const links = [['/', 'Home'], ['/about', 'About'], ['/search', 'Find Parking'], ['/map', 'Live Map'], ['/contact', 'Contact']];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 bg-navy text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Logo light />
          <button type="button" className="md:hidden" aria-label="Menu" onClick={() => setOpen(!open)}><Menu /></button>
          <nav className={`${open ? 'flex' : 'hidden'} order-last w-full flex-col gap-3 text-sm font-medium md:order-none md:flex md:w-auto md:flex-row md:gap-7`}>
            {links.map(([to, label]) => <NavLink key={to} to={to} end onClick={() => setOpen(false)} className={({ isActive }) => `pb-1 ${isActive ? 'border-b-2 border-blue-400' : 'text-blue-100'}`}>{label}</NavLink>)}
          </nav>
          <div className="flex gap-2">
            {user ? <Link to={homeFor(user.role)} className="btn-primary">Dashboard</Link> : <>
              <Link to="/login" className="btn bg-white text-brand">Login</Link>
              <Link to="/register" className="btn-primary">Sign Up</Link>
            </>}
          </div>
        </div>
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="bg-navy py-6 text-center text-sm text-blue-200">© {new Date().getFullYear()} ParkNPay. Find. Book. Pay. Park.</footer>
    </div>
  );
}
