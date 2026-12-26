import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Atom, Compass, Eye, EyeOff, Hexagon, Orbit, ShieldCheck, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, data } from '../services/api';

function AuthPage({ register = false }) {
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', level: '', institution: '', field: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [duplicateEmail, setDuplicateEmail] = useState(false);
  const { login, user, loading } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [googleBusy, setGoogleBusy] = useState(false);

  useEffect(() => {
    const reason = searchParams.get('google_error');
    if (!reason) return;
    const messages = {
      cancelled: 'Google sign-in was cancelled. You can try again or use your email and password.',
      not_configured: 'Google sign-in is not set up yet. Please use your email and password.',
      database_unavailable: 'Your sign-in was verified, but the account service is unavailable. Please try again shortly.',
      failed: 'Google could not sign you in. Please try again or use your email and password.',
    };
    setError(messages[reason] || messages.failed);
    setSearchParams((current) => { current.delete('google_error'); return current; }, { replace: true });
  }, [searchParams, setSearchParams]);

  if (loading) return <div className="loading full-loading"><span className="spinner" /> Preparing your sign in...</div>;
  if (user) return <Navigate to="/" replace />;

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setError('');
    setDuplicateEmail(false);
    if (register && form.password !== form.confirmPassword) {
      setError('Your passwords do not match. Please check and try again.');
      return;
    }
    setBusy(true);
    try {
      await login(register ? '/auth/register' : '/auth/login', register
        ? { name: form.name.trim(), email: form.email.trim(), password: form.password, education: { level: form.level, institution: form.institution, field: form.field } }
        : { email: form.email.trim(), password: form.password });
      navigate('/home', { replace: true });
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'We could not connect to the server. Please try again.');
      setDuplicateEmail(requestError.response?.status === 409);
    } finally {
      setBusy(false);
    }
  }

  async function continueWithGoogle() {
    setError('');
    setGoogleBusy(true);
    try {
      const response = await api.get('/auth/google/url', { params: { origin: window.location.origin } });
      window.location.assign(data(response).url);
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'Google sign-in is not available right now. Please use your email and password.');
      setGoogleBusy(false);
    }
  }

  return <main className="auth-page">
    <aside className="auth-art" aria-hidden="true">
      <div className="auth-art-glow" />
      <CurvedTrails />
      <div className="auth-orbit auth-orbit-a" /><div className="auth-orbit auth-orbit-b" /><div className="auth-orbit auth-orbit-c" />
      <div className="auth-core"><div className="auth-core-inner" /><div className="auth-core-shine" /></div>
      <div className="auth-trail auth-trail-a" /><div className="auth-trail auth-trail-b" />
      <div className="auth-particles">{Array.from({ length: 22 }, (_, index) => <i key={index} style={{ '--i': index, '--x': `${(index * 37) % 97}%`, '--y': `${(index * 61) % 91}%`, '--size': `${2 + index % 3}px`, '--duration': `${5 + index % 6}s` }} />)}</div>
      <div className="auth-geo auth-geo-a"><Hexagon /></div><div className="auth-geo auth-geo-b"><Atom /></div>
      <div className="auth-glass auth-glass-a"><Sparkles /></div><div className="auth-glass auth-glass-b"><Orbit /></div><div className="auth-glass auth-glass-c"><Compass /></div>
      <div className="auth-animated-brand"><span style={{ '--brand-index': 0 }}>Smart</span><span style={{ '--brand-index': 1 }}>Career</span><span style={{ '--brand-index': 2 }}>Path</span><p className="auth-tagline">Learn. Grow. Discover your career.</p></div>
    </aside>
    <section className="auth-main">
      <div className="auth-top"><span>{register ? 'Already have an account?' : 'New to Smart Career Path?'}</span><Link to={register ? '/login' : '/register'}>{register ? 'Log in' : 'Sign up'} <ArrowRight size={15} /></Link></div>
      <div className="auth-form-wrap" key={register ? 'signup' : 'login'}>
        <div className="form-symbol"><Compass size={23} /></div>
        <span className="auth-brand-name">SMART CAREER PATH</span>
        <h1>{register ? 'Create Account' : 'Welcome Back'}</h1>
        <p className="form-sub">{register ? 'Create an account to start exploring careers.' : 'Log in to continue.'}</p>
        <form onSubmit={submit}>
          {register && <label>Full Name<input required minLength="2" maxLength="80" autoComplete="name" placeholder="Your full name" value={form.name} onChange={update('name')} /></label>}
          <label>Email<input type="email" required autoComplete="email" placeholder="you@example.com" value={form.email} onChange={update('email')} /></label>
          {!register&&<Link className="forgot-link" to="/forgot-password">Forgot password?</Link>}
          <label>Password<span className="password-wrap"><input type={showPassword ? 'text' : 'password'} required minLength="8" autoComplete={register ? 'new-password' : 'current-password'} placeholder={register ? 'At least 8 characters' : 'Enter your password'} value={form.password} onChange={update('password')} /><button type="button" className="eye-btn" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
          {register && <><label>Confirm Password<span className="password-wrap"><input type={showConfirm ? 'text' : 'password'} required minLength="8" autoComplete="new-password" placeholder="Enter your password again" value={form.confirmPassword} onChange={update('confirmPassword')} /><button type="button" className="eye-btn" aria-label={showConfirm ? 'Hide confirmation' : 'Show confirmation'} onClick={() => setShowConfirm(!showConfirm)}>{showConfirm ? <EyeOff size={17} /> : <Eye size={17} />}</button></span></label>
            <div className="form-row"><label>Education level<select value={form.level} onChange={update('level')}><option value="">Select one</option>{['High school', 'Undergraduate', 'Graduate', 'Other'].map((item) => <option key={item}>{item}</option>)}</select></label><label>Field of study<input placeholder="e.g. Biology" value={form.field} onChange={update('field')} /></label></div>
            <label>School or institution <span className="optional">OPTIONAL</span><input placeholder="Where you study" value={form.institution} onChange={update('institution')} /></label></>}
          {error && <div className="error-box" role="alert">{error}</div>}
          {duplicateEmail&&<Link className="duplicate-login-link" to="/login">Go to Log In <ArrowRight size={14}/></Link>}
          <button className="button button-primary auth-submit" disabled={busy}>{busy ? 'Please wait...' : register ? 'Create Account' : 'Log In'} {!busy && <ArrowRight size={17} />}</button>
        </form>
        <div className="auth-divider"><span />OR<span /></div>
        <button type="button" className="auth-google" onClick={continueWithGoogle} disabled={googleBusy || busy}><b className="google-mark">G</b> {googleBusy ? 'Opening Google...' : 'Continue with Google'}</button>
        <p className="auth-switch">{register ? 'Already have an account?' : "Don't have an account?"} <Link to={register ? '/login' : '/register'}>{register ? 'Log In' : 'Sign Up'}</Link></p>
        <div className="secure-note"><ShieldCheck size={15} /> Your information is private and secure</div>
      </div>
      <span className="auth-copyright">© 2026 Smart Career Path</span>
    </section>
  </main>;
}

export function LoginPage() { return <AuthPage />; }
export function RegisterPage() { return <AuthPage register />; }

export function GoogleOAuthCallbackPage() {
  const { acceptToken } = useAuth();
  const navigate = useNavigate();
  const [status, setStatus] = useState('Finishing Google sign-in...');
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.hash.slice(1)).get('token');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    if (!token) {
      navigate('/login?google_error=failed', { replace: true });
      return;
    }
    acceptToken(token).then(() => navigate('/home', { replace: true })).catch(() => {
      setStatus('Google sign-in could not be completed. Returning to login...');
      navigate('/login?google_error=failed', { replace: true });
    });
  }, [acceptToken, navigate]);

  return <div className="loading full-loading"><span className="spinner" /> {status}</div>;
}

export function ForgotPasswordPage() {
  const [email,setEmail]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[submitted,setSubmitted]=useState(false),[emailConfigured,setEmailConfigured]=useState(null);
  useEffect(()=>{api.get('/health').then(r=>setEmailConfigured(data(r).emailResetConfigured)).catch(()=>setEmailConfigured(false));},[]);
  async function submit(event){event.preventDefault();setBusy(true);setError('');try{await api.post('/auth/password/forgot',{email});setSubmitted(true);}catch(e){setError(e.response?.data?.message||'We could not process the request. Please try again.');}finally{setBusy(false);}}
  return <main className="auth-page"><aside className="auth-art" aria-hidden="true"><BrandAnimation/></aside><section className="auth-main"><div className="auth-top"><Link to="/login">Back to Log In <ArrowRight size={15}/></Link></div><div className="auth-form-wrap"><div className="form-symbol"><ShieldCheck size={23}/></div><span className="auth-brand-name">SMART CAREER PATH</span><h1>Forgot password?</h1>{submitted?<><p className="form-sub">If the email is linked to an account, check your inbox for reset instructions.</p>{emailConfigured===false&&<div className="error-box" role="status">Password reset email is not configured. Set RESEND_API_KEY, RESEND_FROM, and FRONTEND_BASE_URL in server/.env.</div>}</>:<><p className="form-sub">Enter your account email and we’ll send a secure reset link if it exists.</p><form onSubmit={submit}><label>Email<input type="email" required maxLength="254" autoComplete="email" placeholder="you@example.com" value={email} onChange={e=>setEmail(e.target.value)}/></label>{error&&<div className="error-box" role="alert">{error}</div>}<button className="button button-primary auth-submit" disabled={busy}>{busy?'Please wait...':'Send reset link'} <ArrowRight size={16}/></button></form>{emailConfigured===false&&<p className="reset-config-note">Resend is not configured. Add RESEND_API_KEY and a verified RESEND_FROM address to server/.env.</p>}</>}<p className="auth-switch"><Link to="/login">Return to Log In</Link></p></div><span className="auth-copyright">© 2026 Smart Career Path</span></section></main>;
}

export function ResetPasswordPage(){
  const [search]=useSearchParams(),token=search.get('token')||'';const [password,setPassword]=useState(''),[confirmPassword,setConfirmPassword]=useState(''),[show,setShow]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[complete,setComplete]=useState(false);
  async function submit(event){event.preventDefault();setError('');if(password!==confirmPassword){setError('Your passwords do not match.');return;}setBusy(true);try{await api.post('/auth/password/reset',{token,password,confirmPassword});setComplete(true);}catch(e){setError(e.response?.data?.message||'This password reset link is invalid or has expired.');}finally{setBusy(false);}}
  return <main className="auth-page"><aside className="auth-art" aria-hidden="true"><BrandAnimation/></aside><section className="auth-main"><div className="auth-top"><Link to="/login">Back to Log In <ArrowRight size={15}/></Link></div><div className="auth-form-wrap"><div className="form-symbol"><ShieldCheck size={23}/></div><span className="auth-brand-name">SMART CAREER PATH</span><h1>{complete?'Password updated':'Choose a new password'}</h1>{complete?<><p className="form-sub">Your password has been reset. You can now sign in with your new password.</p><Link className="button button-primary auth-submit" to="/login">Go to Log In <ArrowRight size={16}/></Link></>:<><p className="form-sub">Use at least 10 characters, including uppercase, lowercase, and a number.</p><form onSubmit={submit}><label>New password<span className="password-wrap"><input type={show?'text':'password'} required minLength="10" maxLength="72" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/><button type="button" className="eye-btn" aria-label={show?'Hide password':'Show password'} onClick={()=>setShow(!show)}>{show?<EyeOff size={17}/>:<Eye size={17}/>}</button></span></label><label>Confirm new password<input type={show?'text':'password'} required minLength="10" maxLength="72" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label>{error&&<div className="error-box" role="alert">{error}</div>}<button className="button button-primary auth-submit" disabled={busy||!token}>{busy?'Updating password...':'Reset password'} <ArrowRight size={16}/></button>{!token&&<div className="error-box" role="alert">This reset link is missing its token. Request a new one.</div>}</form></>}</div><span className="auth-copyright">© 2026 Smart Career Path</span></section></main>;
}

function BrandAnimation(){return <><div className="auth-art-glow"/><CurvedTrails/><div className="auth-orbit auth-orbit-a"/><div className="auth-orbit auth-orbit-b"/><div className="auth-orbit auth-orbit-c"/><div className="auth-core"><div className="auth-core-inner"/><div className="auth-core-shine"/></div><div className="auth-trail auth-trail-a"/><div className="auth-trail auth-trail-b"/><div className="auth-animated-brand"><span style={{'--brand-index':0}}>Smart</span><span style={{'--brand-index':1}}>Career</span><span style={{'--brand-index':2}}>Path</span><p className="auth-tagline">Learn. Grow. Discover your career.</p></div></>;}
function CurvedTrails(){return <div className="auth-curved-trails"><svg viewBox="0 0 1000 800" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="auth-cyan-trail"><stop offset="0" stopColor="#55eaff" stopOpacity="0"/><stop offset=".48" stopColor="#62eaff" stopOpacity=".7"/><stop offset="1" stopColor="#8d7aff" stopOpacity="0"/></linearGradient></defs><path d="M-80 630 C 160 55, 555 805, 1080 130"/><path d="M-60 160 C 300 760, 635 55, 1060 620"/></svg></div>;}
