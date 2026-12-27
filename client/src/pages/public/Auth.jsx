import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { api } from '../../services/api.js';
import { useAuth, homeFor } from '../../context/AuthContext.jsx';
import { Field, useAction, useToast } from '../../components/ui.jsx';

const Shell = ({ heading, children }) => (
  <div className="mx-auto max-w-md px-4 py-12"><div className="card !p-7"><h1 className="mb-5 text-2xl font-bold">{heading}</h1>{children}</div></div>
);

export function Login() {
  const { user, signIn } = useAuth();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm();
  const act = useAction();
  const { state } = useLocation();
  if (user) return <Navigate to={state?.from || homeFor(user.role)} replace />;
  return (
    <Shell heading="Login to ParkNPay">
      <form className="space-y-3" onSubmit={handleSubmit((v) => act(async () => signIn(await api.post('/auth/login', v))))}>
        <Field label="Email"><input className="input" type="email" required autoComplete="email" {...register('email')} /></Field>
        <Field label="Password"><input className="input" type="password" required autoComplete="current-password" {...register('password')} /></Field>
        <button type="submit" className="btn-primary w-full" disabled={isSubmitting}>Login</button>
      </form>
      <div className="mt-4 flex justify-between text-sm text-brand"><Link to="/forgot-password">Forgot password?</Link><Link to="/register">Create account</Link></div>
      {import.meta.env.DEV && <p className="mt-4 rounded-lg bg-brand-light p-3 text-xs">Demo (after seeding): customer@, owner@, staff@, admin@parknpay.in — password <b>Password@123</b></p>}
    </Shell>
  );
}

export function Register() {
  const [params] = useSearchParams();
  const { user, signIn } = useAuth();
  const { register, handleSubmit, formState: { isSubmitting } } = useForm({ defaultValues: { role: params.get('role') === 'owner' ? 'owner' : 'customer' } });
  const act = useAction();
  const toast = useToast();
  const navigate = useNavigate();
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  const submit = (v) => act(async () => {
    const res = await api.post('/auth/register', v);
    if (res.devOtp) toast(`Development mode: your email code is ${res.devOtp}`, 'code');
    signIn(res);
    navigate(`/${res.user.role}/profile`);
  }, 'Account created. Verify your email and mobile.');
  return (
    <Shell heading="Create your account">
      <form className="space-y-3" onSubmit={handleSubmit(submit)}>
        <Field label="I am a"><select className="input" {...register('role')}><option value="customer">Customer</option><option value="owner">Parking owner</option></select></Field>
        <Field label="Full name"><input className="input" required minLength={2} {...register('name')} /></Field>
        <Field label="Email"><input className="input" type="email" required {...register('email')} /></Field>
        <Field label="Mobile number"><input className="input" required pattern="[6-9][0-9]{9}" title="10 digit mobile number" inputMode="numeric" {...register('phone')} /></Field>
        <Field label="Password (8+ characters)"><input className="input" type="password" required minLength={8} autoComplete="new-password" {...register('password')} /></Field>
        <button type="submit" className="btn-primary w-full" disabled={isSubmitting}>Sign up</button>
      </form>
      <p className="mt-4 text-sm">Already registered? <Link className="text-brand" to="/login">Login</Link></p>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const { register, handleSubmit } = useForm();
  const act = useAction();
  const toast = useToast();
  const navigate = useNavigate();
  return (
    <Shell heading="Reset password">
      {!sent ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act(async () => { const r = await api.post('/auth/forgot-password', { email }); if (r.devOtp) toast(`Development mode: your reset code is ${r.devOtp}`, 'code'); setSent(true); }); }}>
          <Field label="Email"><input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <button type="submit" className="btn-primary w-full">Send code</button>
        </form>
      ) : (
        <form className="space-y-3" onSubmit={handleSubmit(async (v) => { if (await act(() => api.post('/auth/reset-password', { ...v, email }), 'Password updated')) navigate('/login'); })}>
          <Field label="6 digit code"><input className="input" required maxLength={6} inputMode="numeric" {...register('otp')} /></Field>
          <Field label="New password"><input className="input" type="password" required minLength={8} {...register('password')} /></Field>
          <button type="submit" className="btn-primary w-full">Update password</button>
        </form>
      )}
    </Shell>
  );
}
