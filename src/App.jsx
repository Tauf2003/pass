import { useCallback, useEffect, useState } from 'react';
import { apiRequest, getDeals } from './api.js';

const CITIES = ['Indore', 'Bhopal', 'Ujjain', 'Kota', 'Nagpur'];
const CATEGORIES = [
  ['all', 'All around'],
  ['chai', 'Chai & snacks'],
  ['breakfast', 'Breakfast'],
  ['meals', 'Meals'],
];
const money = (amount) => `₹${Number(amount).toLocaleString('en-IN')}`;

function Brand({ footer = false }) {
  return <a className={`brand${footer ? ' footer-brand' : ''}`} href="#top" aria-label="Paas home"><span className="brand-mark" aria-hidden="true"><i /><b /></span><span>paas<span className="brand-period">.</span></span></a>;
}

function Pin() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10.2c0 5.1-7 11-7 11s-7-5.9-7-11a7 7 0 1 1 14 0Z" /><circle cx="12" cy="10" r="2.3" /></svg>;
}

function DealCard({ deal, onClaim, saved, onSave, user }) {
  const expiredSoon = deal.endsAt && (new Date(deal.endsAt) - Date.now()) < 4 * 60 * 60 * 1000;
  const closingTime = deal.endsAt ? new Date(deal.endsAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) : '';
  const badge = expiredSoon ? `UNTIL ${closingTime}` : deal.badge;
  return (
    <article className="deal-card">
      <div className={`deal-image ${deal.imageClass || ''}`} style={{ backgroundImage: `url('/assets/${deal.image || 'deal-samosa.svg'}')` }}>
        <span className="deal-badge">{badge || 'LOCAL FAVOURITE'}</span>
        <button className="save-button" type="button" aria-label={`${saved ? 'Remove saved' : 'Save'} ${deal.title}`} aria-pressed={saved} onClick={() => onSave(deal.id)}>{saved ? '♥' : '♡'}</button>
        <span className="image-index">{deal.claimsRemaining} LEFT</span>
      </div>
      <div className="deal-info">
        <div className="deal-place-row"><span>{deal.restaurantName}</span>{deal.distanceKm != null && <span>{deal.distanceKm.toFixed(1)} km</span>}</div>
        <h3>{deal.title}</h3>
        <p className="deal-description">{deal.description}</p>
        <div className="deal-price-row"><div><strong>{money(deal.dealPrice)}</strong><del>{money(deal.originalPrice)}</del></div><button className="claim-button" type="button" onClick={() => onClaim(deal)}>{user ? 'Claim deal' : 'Sign in to claim'} <span>↗</span></button></div>
        <div className="deal-location"><span className="mini-pin">⌖</span> {deal.locality}, {deal.city}</div>
      </div>
    </article>
  );
}

function AuthModal({ onClose, onAuth, initialRole = 'customer' }) {
  const [intent, setIntent] = useState('signin');
  const [role, setRole] = useState(initialRole);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData(event.currentTarget);
    const data = Object.fromEntries(form.entries());
    try {
      let result;
      if (intent === 'signin') {
        result = await apiRequest('/auth/login', { method: 'POST', body: JSON.stringify({ email: data.email, password: data.password }) });
      } else if (role === 'merchant') {
        result = await apiRequest('/auth/register/merchant', { method: 'POST', body: JSON.stringify(data) });
      } else {
        result = await apiRequest('/auth/register', { method: 'POST', body: JSON.stringify({ name: data.name, email: data.email, password: data.password }) });
      }
      onAuth(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop is-open" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal auth-modal" role="dialog" aria-modal="true" aria-labelledby="auth-title">
        <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>×</button>
        <div className="eyebrow eyebrow-muted"><span className="eyebrow-dot" /> {role === 'merchant' ? 'FOR LOCAL RESTAURANTS' : 'GOOD TO HAVE YOU HERE'}</div>
        <h2 id="auth-title">{intent === 'signin' ? <>Come on <em>in.</em></> : <>Make yourself<br /><em>at home.</em></>}</h2>
        <div className="auth-switch" role="tablist" aria-label="Account type">
          <button type="button" className={role === 'customer' ? 'selected' : ''} onClick={() => setRole('customer')}>I’m here for deals</button>
          <button type="button" className={role === 'merchant' ? 'selected' : ''} onClick={() => setRole('merchant')}>I run a restaurant</button>
        </div>
        <div className="auth-intent"><span>{intent === 'signin' ? 'Already part of Paas?' : 'New around here?'}</span><button type="button" onClick={() => { setIntent(intent === 'signin' ? 'signup' : 'signin'); setError(''); }}>{intent === 'signin' ? 'Create an account' : 'Sign in instead'}</button></div>
        <form className="auth-form" onSubmit={submit}>
          {intent === 'signup' && <label>Your name<input name="name" autoComplete="name" required minLength="2" maxLength="80" placeholder="What should we call you?" /></label>}
          {intent === 'signup' && role === 'merchant' && <>
            <label>Restaurant name<input name="restaurantName" required minLength="2" maxLength="120" placeholder="e.g. Kesar Chai Ghar" /></label>
            <div className="form-two"><label>City<select name="city" defaultValue="Indore">{CITIES.map((city) => <option key={city}>{city}</option>)}</select></label><label>Neighbourhood<input name="locality" required maxLength="100" placeholder="e.g. Bhawarkua" /></label></div>
            <label>Street address<input name="address" required maxLength="240" placeholder="Where customers can find you" /></label>
            <div className="form-two"><label>Map latitude (optional)<input name="latitude" type="number" step="any" min="-90" max="90" placeholder="22.685" /></label><label>Map longitude<input name="longitude" type="number" step="any" min="-180" max="180" placeholder="75.864" /></label></div>
            <p className="form-hint">A map pin helps customers sort deals by distance. You can add it later.</p>
          </>}
          <label>Email address<input name="email" type="email" autoComplete="email" required maxLength="254" placeholder="you@example.com" /></label>
          <label>Password<input name="password" type="password" autoComplete={intent === 'signin' ? 'current-password' : 'new-password'} required minLength="8" maxLength="72" placeholder="At least 8 characters" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-dark form-submit" type="submit" disabled={busy}>{busy ? 'One moment…' : intent === 'signin' ? 'Sign in' : role === 'merchant' ? 'Set up restaurant account' : 'Create my account'} <span aria-hidden="true">↗</span></button>
        </form>
        <p className="modal-fineprint">Your password is protected. Paas will only use your details to run your account.</p>
      </section>
    </div>
  );
}

function ClaimModal({ claim, onClose, onCopy }) {
  if (!claim) return null;
  return (
    <div className="modal-backdrop is-open" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="claim-title">
        <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>×</button>
        <div className="modal-spark" aria-hidden="true">✳</div>
        <div className="eyebrow eyebrow-muted"><span className="eyebrow-dot" /> YOUR LITTLE TREAT</div>
        <h2 id="claim-title">It’s yours.<br /><em>Go enjoy.</em></h2>
        <p className="modal-deal"><strong>{claim.title}</strong><span>at {claim.restaurantName}</span></p>
        <div className="promo-code"><span>{claim.code}</span><button type="button" onClick={() => onCopy(claim.code)}>Copy code</button></div>
        <div className="modal-instruction"><span className="instruction-icon">⌖</span><span>Show this code at the counter and pay <strong>{money(claim.dealPrice)}</strong>.</span></div>
        <p className="modal-fineprint">One use · Valid until {new Date(claim.expiresAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · Ask before ordering</p>
      </section>
    </div>
  );
}

function ClaimsModal({ claims, loading, error, onClose, onCopy }) {
  return (
    <div className="modal-backdrop is-open" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="modal claims-modal" role="dialog" aria-modal="true" aria-labelledby="claims-title">
        <button className="modal-close" type="button" aria-label="Close" onClick={onClose}>×</button>
        <div className="eyebrow eyebrow-muted"><span className="eyebrow-dot" /> YOUR SAVED TREATS</div>
        <h2 id="claims-title">My <em>codes.</em></h2>
        {loading ? <p className="portal-message">Loading your codes…</p> : error ? <p className="form-error">{error}</p> : claims.length === 0 ? <p className="portal-message">No codes yet. Find a nearby deal and claim your first one.</p> : <div className="claims-list">{claims.map((claim) => <article className="claim-row" key={claim.id}><div><strong>{claim.title}</strong><span>{claim.restaurantName} · {claim.locality}</span><small className={`status status-${claim.status}`}>{claim.status}</small></div>{claim.status === 'claimed' ? <button type="button" onClick={() => onCopy(claim.code)}>{claim.code} · Copy</button> : <span className="claim-complete">{claim.status === 'redeemed' ? 'Enjoyed ✓' : 'Expired'}</span>}</article>)}</div>}
      </section>
    </div>
  );
}

function defaultDate(daysFromNow) {
  const date = new Date(Date.now() + daysFromNow * 86400000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function MerchantPortal({ token, onClose, onToast, onDealsChanged }) {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [redeemBusy, setRedeemBusy] = useState(false);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemResult, setRedeemResult] = useState('');

  const loadDashboard = useCallback(async () => {
    try {
      setError('');
      setDashboard(await apiRequest('/merchant/dashboard', { token }));
    } catch (requestError) {
      setError(requestError.message);
    }
  }, [token]);
  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  async function createDeal(event) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setBusy(true);
    setError('');
    const form = new FormData(formElement);
    const data = Object.fromEntries(form.entries());
    data.dealPrice = Number(data.dealPrice);
    data.originalPrice = Number(data.originalPrice);
    data.maxClaims = Number(data.maxClaims);
    data.startsAt = new Date(data.startsAt).toISOString();
    data.endsAt = new Date(data.endsAt).toISOString();
    try {
      await apiRequest('/merchant/deals', { token, method: 'POST', body: JSON.stringify(data) });
      formElement.reset();
      await loadDashboard();
      onDealsChanged();
      onToast('Your new deal is live');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function redeem(event) {
    event.preventDefault();
    setRedeemBusy(true);
    setRedeemResult('');
    try {
      const result = await apiRequest('/merchant/redemptions', { token, method: 'POST', body: JSON.stringify({ code: redeemCode.trim() }) });
      setRedeemResult(`Redeemed ${result.title} for ${result.customerName}.`);
      setRedeemCode('');
      await loadDashboard();
      onDealsChanged();
    } catch (requestError) {
      setRedeemResult(requestError.message);
    } finally {
      setRedeemBusy(false);
    }
  }

  async function toggleDeal(deal) {
    setError('');
    try {
      await apiRequest(`/merchant/deals/${deal.id}`, { token, method: 'PATCH', body: JSON.stringify({ active: !deal.active }) });
      await loadDashboard();
      onDealsChanged();
      onToast(deal.active ? 'Deal paused' : 'Deal resumed');
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return (
    <div className="modal-backdrop is-open merchant-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <section className="merchant-panel" role="dialog" aria-modal="true" aria-labelledby="merchant-title">
        <div className="portal-heading"><div><div className="eyebrow eyebrow-muted"><span className="eyebrow-dot" /> YOUR LOCAL DESK</div><h2 id="merchant-title">Restaurant <em>desk.</em></h2>{dashboard && <p>{dashboard.restaurant.name} · {dashboard.restaurant.locality}, {dashboard.restaurant.city}</p>}</div><button className="modal-close" type="button" aria-label="Close" onClick={onClose}>×</button></div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {dashboard ? <>
          <div className="portal-stats"><div><strong>{dashboard.stats.liveDeals}</strong><span>Live deals</span></div><div><strong>{dashboard.stats.totalClaims}</strong><span>Claims</span></div><div><strong>{dashboard.stats.redeemed}</strong><span>Redeemed</span></div></div>
          <div className="portal-columns">
            <div className="portal-box"><h3>Put a deal out there</h3><form className="portal-form" onSubmit={createDeal}>
              <label>Deal name<input name="title" required minLength="3" maxLength="100" placeholder="Chai + samosa" /></label>
              <label>Short description<input name="description" required maxLength="240" placeholder="Fresh masala chai with one hot samosa" /></label>
              <div className="form-two"><label>Category<select name="category" defaultValue="chai"><option value="chai">Chai & snacks</option><option value="breakfast">Breakfast</option><option value="meals">Meals</option></select></label><label>Available claims<input name="maxClaims" type="number" min="1" max="10000" defaultValue="50" required /></label></div>
              <div className="form-two"><label>Deal price (₹)<input name="dealPrice" type="number" min="1" step="1" required placeholder="9" /></label><label>Usual price (₹)<input name="originalPrice" type="number" min="1" step="1" required placeholder="30" /></label></div>
              <div className="form-two"><label>Starts<input name="startsAt" type="datetime-local" defaultValue={defaultDate(0)} required /></label><label>Ends<input name="endsAt" type="datetime-local" defaultValue={defaultDate(7)} required /></label></div>
              <button className="button button-dark form-submit" type="submit" disabled={busy}>{busy ? 'Publishing…' : 'Publish this deal'} <span aria-hidden="true">↗</span></button>
            </form></div>
            <div className="portal-side">
              <div className="portal-box redeem-box"><h3>Check a customer’s code</h3><p>Enter the code from their screen. A successful check can only be used once.</p><form className="redeem-form" onSubmit={redeem}><input aria-label="Promo code" value={redeemCode} onChange={(event) => setRedeemCode(event.target.value.toUpperCase())} required placeholder="PAAS-XXXXXXXX" /><button className="button button-dark" disabled={redeemBusy}>{redeemBusy ? 'Checking…' : 'Redeem'}</button></form>{redeemResult && <p className="redeem-result" role="status">{redeemResult}</p>}</div>
              <div className="portal-box"><h3>Your offers</h3>{dashboard.deals.length ? <ul className="merchant-deal-list">{dashboard.deals.map((deal) => <li key={deal.id}><span><strong>{deal.title}</strong><small>{deal.claimCount}/{deal.maxClaims} claimed · {deal.active ? 'active' : 'paused'}</small></span><b>{money(deal.dealPrice)}</b><button type="button" onClick={() => toggleDeal(deal)}>{deal.active ? 'Pause' : 'Resume'}</button></li>)}</ul> : <p className="portal-message">Your first deal will show up here.</p>}</div>
            </div>
          </div>
        </> : !error && <p className="portal-message">Loading your restaurant…</p>}
      </section>
    </div>
  );
}

export default function App() {
  const [city, setCity] = useState('Indore');
  const [category, setCategory] = useState('all');
  const [deals, setDeals] = useState([]);
  const [dealsLoading, setDealsLoading] = useState(true);
  const [dealError, setDealError] = useState('');
  const [coordinates, setCoordinates] = useState(null);
  const [session, setSession] = useState(() => {
    try { return JSON.parse(localStorage.getItem('paasSession') || 'null'); } catch { return null; }
  });
  const [modal, setModal] = useState('');
  const [authRole, setAuthRole] = useState('customer');
  const [activeClaim, setActiveClaim] = useState(null);
  const [queuedDeal, setQueuedDeal] = useState(null);
  const [claims, setClaims] = useState([]);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState('');
  const [savedDeals, setSavedDeals] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem('paasSavedDeals') || '[]')); } catch { return new Set(); }
  });
  const [toast, setToast] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const user = session?.user;

  const loadDeals = useCallback(async () => {
    setDealsLoading(true);
    setDealError('');
    try {
      setDeals(await getDeals({ city, category, latitude: coordinates?.latitude, longitude: coordinates?.longitude, radiusKm: 15 }));
    } catch (requestError) {
      setDealError(requestError.message);
    } finally {
      setDealsLoading(false);
    }
  }, [city, category, coordinates]);

  useEffect(() => { loadDeals(); }, [loadDeals]);
  useEffect(() => {
    document.body.style.overflow = modal ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [modal]);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 2800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!session?.token) return;
    apiRequest('/auth/me', { token: session.token }).then((result) => {
      const renewed = { ...session, user: result.user };
      setSession(renewed);
      localStorage.setItem('paasSession', JSON.stringify(renewed));
    }).catch(() => {
      localStorage.removeItem('paasSession');
      setSession(null);
    });
    // Session validation is intentionally performed once per token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.token]);

  async function claimDeal(deal, token = session?.token) {
    if (!token) {
      setQueuedDeal(deal);
      setAuthRole('customer');
      setModal('auth');
      return;
    }
    if (user?.role === 'merchant') {
      setToast('Restaurant accounts manage deals. Sign in with a customer account to claim.');
      return;
    }
    try {
      const result = await apiRequest('/claims', { token, method: 'POST', body: JSON.stringify({ dealId: deal.id }) });
      setActiveClaim(result.claim);
      setModal('claim');
    } catch (requestError) {
      setToast(requestError.message.toLowerCase().includes('already claimed') ? 'You already claimed this one. Find it in My codes.' : requestError.message);
    }
  }

  async function onAuth(result) {
    setSession(result);
    localStorage.setItem('paasSession', JSON.stringify(result));
    setModal('');
    setToast(`You’re signed in, ${result.user.name.split(' ')[0]}.`);
    const dealToClaim = queuedDeal;
    setQueuedDeal(null);
    if (dealToClaim && result.user.role === 'customer') await claimDeal(dealToClaim, result.token);
  }

  async function openClaims() {
    if (!session?.token) { setAuthRole('customer'); setModal('auth'); return; }
    setClaimsLoading(true);
    setClaimsError('');
    setModal('claims');
    try { setClaims(await apiRequest('/claims/mine', { token: session.token })); }
    catch (requestError) { setClaimsError(requestError.message); }
    finally { setClaimsLoading(false); }
  }

  function openMerchantDesk() {
    if (!user || user.role !== 'merchant') { setAuthRole('merchant'); setModal('auth'); return; }
    setModal('merchant');
  }

  function askForLocation() {
    if (!navigator.geolocation) { setToast('Location is not available in this browser. Choose a city instead.'); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => { setCoordinates({ latitude: coords.latitude, longitude: coords.longitude }); setToast('Showing deals within 15 km of you.'); document.querySelector('#deals')?.scrollIntoView({ behavior: 'smooth' }); },
      () => setToast('Location was not shared. You can still browse by city.'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  }

  function toggleSaved(id) {
    const next = new Set(savedDeals);
    if (next.has(id)) { next.delete(id); setToast('Removed from your saved deals.'); }
    else { next.add(id); setToast('Saved on this device for later.'); }
    setSavedDeals(next);
    localStorage.setItem('paasSavedDeals', JSON.stringify([...next]));
  }

  async function copyCode(code) {
    try { await navigator.clipboard.writeText(code); setToast('Promo code copied.'); }
    catch { setToast(`Your code is ${code}. Select it to copy.`); }
  }

  function signOut() {
    localStorage.removeItem('paasSession');
    setSession(null);
    setClaims([]);
    setToast('You’ve signed out.');
  }

  return (
    <>
      <header className="site-header">
        <Brand />
        <nav className={`main-nav${menuOpen ? ' is-open' : ''}`} id="main-nav" aria-label="Main navigation">
          <a href="#deals" onClick={() => setMenuOpen(false)}>Explore deals</a><a href="#how-it-works" onClick={() => setMenuOpen(false)}>How it works</a><a href="#restaurants" onClick={() => setMenuOpen(false)}>For restaurants</a>
        </nav>
        <div className="header-actions">
          <label className="city-picker" htmlFor="city-select"><Pin /><select id="city-select" value={city} onChange={(event) => { setCity(event.target.value); setCoordinates(null); }} aria-label="Choose your city">{CITIES.map((item) => <option key={item}>{item}</option>)}</select><svg className="chevron" viewBox="0 0 16 16" aria-hidden="true"><path d="m4 6 4 4 4-4" /></svg></label>
          {user ? <div className="account-menu"><button className="owner-link account-name" type="button" onClick={user.role === 'merchant' ? openMerchantDesk : openClaims}>{user.name.split(' ')[0]} <span>⌄</span></button><div className="account-dropdown"><button type="button" onClick={user.role === 'merchant' ? openMerchantDesk : openClaims}>{user.role === 'merchant' ? 'Restaurant desk' : 'My codes'}</button><button type="button" onClick={signOut}>Sign out</button></div></div> : <button className="owner-link sign-in-link" type="button" onClick={() => { setAuthRole('customer'); setModal('auth'); }}>Sign in <span>↗</span></button>}
          <button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="main-nav" aria-label={menuOpen ? 'Close menu' : 'Open menu'} onClick={() => setMenuOpen(!menuOpen)}><span /><span /></button>
        </div>
      </header>

      <main id="top">
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-copy">
            <div className="eyebrow"><span className="eyebrow-dot" /> GOOD THINGS HAPPEN CLOSE BY</div>
            <h1 id="hero-title">Your city,<br />with a little <em>extra.</em></h1>
            <p className="hero-intro">Find the chai spot you’ll keep coming back to, the lunch deal that makes your day, and the local places that make a neighbourhood.</p>
            <div className="hero-buttons"><a className="button button-dark" href="#deals">Find a deal near me <span aria-hidden="true">↗</span></a><button className="text-link location-link" type="button" onClick={askForLocation}>Use my location <span aria-hidden="true">⌖</span></button></div>
            <div className="hero-note"><span className="avatar-stack" aria-hidden="true"><i>✦</i><i>✦</i><i>✦</i></span><span>Made for your side of town</span><span className="note-separator">·</span><span>Starting in {city}</span></div>
          </div>
          <div className="hero-visual">
            <div className="hero-photo" role="img" aria-label="Illustration of a fresh cup of chai and samosa" /><div className="photo-tint" /><div className="sun-doodle" aria-hidden="true">✳</div>
            <div className="deal-ticket"><div className="ticket-top"><span>THE MORNING FIX</span><span className="ticket-live"><i /> LIVE NOW</span></div><div className="ticket-title">Chai + samosa</div><div className="ticket-bottom"><span className="ticket-price">₹9</span><span className="ticket-old">₹30</span><span className="ticket-place">at Kesar Chai Ghar<br /><small>near Bhawarkua</small></span><span className="ticket-arrow">↗</span></div></div>
            <div className="hero-caption"><span className="caption-line" /> A little treat, just around the corner</div>
          </div>
          <div className="hero-side-note" aria-hidden="true">GOOD FOOD, CLOSE TO HOME&nbsp; / &nbsp;01</div>
        </section>

        <section className="proof-strip" aria-label="Paas benefits"><div><span className="proof-icon">⌖</span><span>Only places nearby</span></div><div><span className="proof-icon">♡</span><span>Offers worth stepping out for</span></div><div><span className="proof-icon">↗</span><span>More love for local spots</span></div></section>

        <section className="deals-section" id="deals" aria-labelledby="deals-title">
          <div className="section-heading"><div><div className="eyebrow eyebrow-muted"><span className="eyebrow-dot" /> AROUND <span className="current-city">{coordinates ? 'YOU' : city.toUpperCase()}</span></div><h2 id="deals-title">Good deals.<br /><em>Good neighbours.</em></h2></div><p className="section-aside">A few lovely reasons to step out today.<br /><span>Choose a deal, show your code, enjoy.</span></p></div>
          <div className="deal-toolbar"><div className="filters" role="group" aria-label="Filter deals">{CATEGORIES.map(([value, label]) => <button key={value} className={`filter-chip${category === value ? ' active' : ''}`} type="button" onClick={() => setCategory(value)}>{label}</button>)}</div><div className="live-nearby"><span className="pulse" /> <span className="current-city">{coordinates ? 'NEAR YOU' : city.toUpperCase()}</span> <span className="live-divider">·</span> <span>live offers</span></div></div>
          {dealsLoading ? <div className="deal-loading" role="status">Finding the good stuff nearby…</div> : dealError ? <div className="deal-loading deal-error" role="alert">{dealError} <button type="button" onClick={loadDeals}>Try again</button></div> : deals.length ? <div className="deal-grid">{deals.map((deal) => <DealCard key={deal.id} deal={deal} onClaim={claimDeal} saved={savedDeals.has(deal.id)} onSave={toggleSaved} user={user} />)}</div> : <p className="no-deals">{coordinates ? 'No deals within 15 km yet. Choose a city or check back soon.' : city === 'Indore' ? 'No deals in this category just yet. Try another filter.' : `We’re adding sample deals for ${city}. For now, try Indore.`}</p>}
          <div className="deals-foot"><span>Small businesses, big flavour.</span><a href="#restaurants">Own a local favourite? <strong>Bring it to Paas ↗</strong></a></div>
        </section>

        <section className="how-section" id="how-it-works" aria-labelledby="how-title"><div className="how-photo" role="img" aria-label="Illustration of neighbours enjoying food together at a cafe"><div className="photo-sticker">NEARBY<br />FEELS GOOD</div></div><div className="how-copy"><div className="eyebrow eyebrow-light"><span className="eyebrow-dot" /> EASY AS CHAI</div><h2 id="how-title">Your next<br />favourite is<br /><em>right here.</em></h2><div className="steps"><div className="step"><span className="step-num">01</span><div><h3>Find your kind of deal</h3><p>Browse real offers from places around your neighbourhood.</p></div></div><div className="step"><span className="step-num">02</span><div><h3>Claim it in a tap</h3><p>Get a one-time code saved on your screen. No guesswork.</p></div></div><div className="step"><span className="step-num">03</span><div><h3>Pop in & enjoy</h3><p>Show the code at the counter and pay the deal price.</p></div></div></div></div></section>

        <section className="restaurant-section" id="restaurants"><div className="restaurant-card"><div className="restaurant-mark" aria-hidden="true">✳</div><div className="restaurant-content"><div className="eyebrow"><span className="eyebrow-dot" /> FOR THE PEOPLE WHO MAKE THIS CITY</div><h2>Your food brings<br />people <em>together.</em></h2><p>Put your place on the map. Share a special, meet new regulars, and give the neighbourhood one more reason to come by.</p><button className="button button-dark" type="button" onClick={openMerchantDesk}>Bring my restaurant to Paas <span aria-hidden="true">↗</span></button></div><div className="restaurant-aside"><span className="aside-quote">“</span><p>Built for the small places with the biggest heart.</p><span>PAAS, FOR LOCAL</span></div></div></section>
      </main>

      <footer className="site-footer"><Brand footer /><span>Good food. Good neighbours. Good for the neighbourhood.</span><span className="footer-right">A little closer to home <span aria-hidden="true">♥</span></span></footer>
      {modal === 'auth' && <AuthModal initialRole={authRole} onClose={() => { setModal(''); setQueuedDeal(null); }} onAuth={onAuth} />}
      {modal === 'claim' && <ClaimModal claim={activeClaim} onClose={() => setModal('')} onCopy={copyCode} />}
      {modal === 'claims' && <ClaimsModal claims={claims} loading={claimsLoading} error={claimsError} onClose={() => setModal('')} onCopy={copyCode} />}
      {modal === 'merchant' && <MerchantPortal token={session?.token} onClose={() => setModal('')} onToast={setToast} onDealsChanged={loadDeals} />}
      <div className={`toast${toast ? ' show' : ''}`} role="status" aria-live="polite">{toast}</div>
    </>
  );
}
