import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useNavigationType, useParams } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowRight, ArrowUpRight, BarChart3, Boxes, Check, ChevronDown, CircleDollarSign,
  ClipboardList, CreditCard, Download, Flame, GitCompareArrows, LayoutDashboard, LogOut,
  MapPin, Menu, Package, Plus, Printer, Search, Settings, ShoppingBag, ShoppingCart, Star, Truck, Users, X
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api, { apiOrigin, messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, DataTable, EmptyState, Modal, SearchBox, Spinner, StatCard, StatusBadge, Toast, money, useToast } from "./components";
import { StoreAbout, StoreCatalog, StoreCampaigns, StoreCategories, StoreHome, StoreLayout, StoreProductDetail, StoreSupportWidget, cartItems, saveCart } from "./Storefront";
import { getDistricts, getLocalLevelTypeById, getLocalLevels, getProvinces } from "@itzsa/nepal-geo-data";
import CustomerAccount from "./CustomerAccount";
import AdminStoreTools from "./AdminStoreTools";
import PhoneVerificationPage from "./PhoneVerification";
import EmailVerificationPage from "./EmailVerification";
import { PrivacyPolicyPage, TermsAndConditionsPage } from "./LegalPages";
import ProgressSteps from "./ProgressSteps";
import {
  firebaseEmailErrorMessage, sendFirebaseEmailVerification, sendFirebasePasswordResetEmail,
  signInFirebaseEmailUser, signInOrCreateFirebaseEmailUser,
} from "./firebaseEmailAuth";
import {
  firebasePhoneAuthConfigured,
  firebasePhoneErrorMessage,
  loadFirebasePhoneAuth,
  normalizePhoneNumber,
  PHONE_RESEND_COOLDOWN_SECONDS,
} from "./firebasePhoneAuth";

const ADMIN_LINKS = [
  ["Overview", [["Dashboard", "/admin", LayoutDashboard], ["Products", "/admin/products", Package], ["Categories", "/admin/categories", Boxes], ["Inventory", "/admin/inventory", Activity], ["Orders", "/admin/orders", ClipboardList]]],
  ["Management", [["Customers", "/admin/customers", Users], ["Reports", "/admin/reports", BarChart3], ["Feedback", "/admin/feedback", Star]]],
  ["System", [["Store operations", "/admin/store-tools", Settings], ["Settings", "/admin/settings", Settings]]]
];
const CUSTOMER_LINKS = [["Shop", [["Products", "/shop", ShoppingBag], ["Cart", "/cart", ShoppingCart], ["Order history", "/my-orders", ClipboardList]]]];
const BRAND_COLORS = ["var(--store-red)", "var(--store-gold)", "#405579", "#55a478", "#8b70c3"];
const NEPAL_PROVINCES = getProvinces().map(({ id, nameEn }) => ({
  id,
  value: nameEn.replace(/\s+Pradesh$/i, ""),
  label: nameEn,
}));
const normalizeProvinceName = (value) => String(value || "").replace(/\s+(?:province|pradesh)$/i, "").trim().toLowerCase();
const CHECKOUT_STEPS = ["Items in cart", "Delivery address", "Payment", "Confirm"];
const unwrap = (result) => {
  const data = result?.data ?? result;
  return Array.isArray(data) ? data : data?.data ?? data?.results ?? data?.items ?? data?.[Object.keys(data || {}).find((key) => Array.isArray(data[key]))] ?? [];
};
const idOf = (item) => item?._id || item?.id;
const val = (item, ...keys) => keys.map((key) => item?.[key]).find((entry) => entry !== undefined && entry !== null);
const productPrice = (product) => Number(product?.sellingPrice ?? product?.price ?? 0);
const SECTION_SCROLL_DURATION_MS = 1000;
const variantName = (item) => {
  const label = String(item?.variantLabel || val(item?.variant, "label") || "").trim();
  const attributes = item?.variantAttributes || val(item?.variant, "attributes") || {};
  const details = Object.values(attributes).filter((value) => value !== "" && value != null).map(String);
  return [label, ...details.filter((value) => !label.toLowerCase().includes(value.toLowerCase()))].filter(Boolean).join(", ");
};
const FALLBACK_IMAGE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f3f4f6"/><path d="M126 111h68l-8-42h-52z" fill="#d1d5db"/><path d="M144 69V50h32v19" fill="none" stroke="#9ca3af" stroke-width="5"/><text x="160" y="146" text-anchor="middle" fill="#6b7280" font-family="Arial" font-size="12">NK Gupta Stores</text></svg>')}`;
const productImage = (product) => {
  const image = product?.images?.[0] || product?.imageUrl || product?.image || "";
  return image && image.startsWith("/") ? `${apiOrigin}${image}` : image;
};
const roleHome = (role) => role === "admin" ? "/admin" : role === "customer" ? "/shop" : "/";
const isAdmin = (user) => user?.role === "admin";

function scrollToPosition(target) {
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const destination = Math.min(Math.max(target, 0), maxScroll);
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    window.scrollTo(0, destination);
    return () => {};
  }

  const start = window.scrollY;
  const distance = destination - start;
  if (Math.abs(distance) < 1) return () => {};

  let active = true;
  let frame = 0;
  const startedAt = performance.now();
  const stop = () => {
    if (!active) return;
    active = false;
    if (frame) window.cancelAnimationFrame(frame);
    window.removeEventListener("wheel", stop);
    window.removeEventListener("touchstart", stop);
    window.removeEventListener("pointerdown", stop);
    window.removeEventListener("keydown", cancelOnKey);
  };
  const cancelOnKey = (event) => {
    if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) stop();
  };
  const animate = (now) => {
    if (!active) return;
    const progress = Math.min((now - startedAt) / SECTION_SCROLL_DURATION_MS, 1);
    const eased = progress < 0.5
      ? 4 * progress ** 3
      : 1 - ((-2 * progress + 2) ** 3) / 2;
    window.scrollTo(0, start + distance * eased);
    if (progress === 1) stop();
    else frame = window.requestAnimationFrame(animate);
  };

  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  window.addEventListener("pointerdown", stop, { passive: true });
  window.addEventListener("keydown", cancelOnKey);
  frame = window.requestAnimationFrame(animate);
  return stop;
}

function ScrollManager() {
  const location = useLocation();
  const navigationType = useNavigationType();
  const positions = useRef(new Map());
  const currentKey = useRef(location.key);

  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    return () => { window.history.scrollRestoration = previousRestoration; };
  }, []);

  useEffect(() => {
    const savePosition = () => positions.current.set(currentKey.current, window.scrollY);
    window.addEventListener("scroll", savePosition, { passive: true });
    return () => window.removeEventListener("scroll", savePosition);
  }, []);

  useLayoutEffect(() => {
    window.history.scrollRestoration = "manual";
    positions.current.set(currentKey.current, window.scrollY);
    currentKey.current = location.key;
    const target = navigationType === "POP" ? positions.current.get(location.key) || 0 : 0;
    if (!target) {
      return scrollToPosition(0);
    }

    let active = true;
    let frame = 0;
    let timeout;
    let interval;
    let observer;
    const stop = () => {
      if (!active) return;
      active = false;
      if (frame) window.cancelAnimationFrame(frame);
      if (timeout) window.clearTimeout(timeout);
      if (interval) window.clearInterval(interval);
      observer?.disconnect();
      window.removeEventListener("wheel", cancelOnIntent);
      window.removeEventListener("touchstart", cancelOnIntent);
      window.removeEventListener("pointerdown", cancelOnIntent);
      window.removeEventListener("keydown", cancelOnKey);
    };
    const restore = () => {
      if (!active) return;
      const height = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
      window.scrollTo(0, Math.min(target, Math.max(0, height - window.innerHeight)));
      if (window.scrollY >= target) stop();
    };
    const cancelOnIntent = () => stop();
    const cancelOnKey = (event) => {
      if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " "].includes(event.key)) stop();
    };

    if (typeof ResizeObserver === "function") {
      observer = new ResizeObserver(restore);
      observer.observe(document.documentElement);
    } else {
      interval = window.setInterval(restore, 120);
    }
    window.addEventListener("wheel", cancelOnIntent, { passive: true });
    window.addEventListener("touchstart", cancelOnIntent, { passive: true });
    window.addEventListener("pointerdown", cancelOnIntent, { passive: true });
    window.addEventListener("keydown", cancelOnKey);
    timeout = window.setTimeout(stop, 2500);
    frame = window.requestAnimationFrame(restore);
    return stop;
  }, [location.key, navigationType]);

  return null;
}

function RatingValue({ value }) {
  return <span className="admin-rating-value"><Star size={14} fill="currentColor" aria-hidden="true"/>{value || "—"}</span>;
}

function StockAlertItem({ product }) {
  const sku = product.variantSku || product.sku;
  const stock = product.stock ?? 0;
  const reorderPoint = product.lowStockLevel ?? product.minStock ?? 0;
  return <article className="stock-alert-item">
    <div className="stock-alert-product">
      <strong title={product.name}>{product.name || "Unnamed product"}</strong>
      <span>{product.variantLabel || "Default item"}{sku ? ` · SKU ${sku}` : ""}</span>
    </div>
    <div className="stock-alert-quantity"><strong>{stock}</strong><span>on hand</span></div>
    <div className="stock-alert-reorder"><span>Reorder point</span><strong>{reorderPoint}</strong></div>
  </article>;
}

function Guard({ roles, hidden = false }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;
  if (hidden && (!user || (roles && !roles.includes(user.role)))) return <NotFound />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <NotAllowed role={user.role} />;
  return <Outlet />;
}

function NotFound() {
  return <main className="not-allowed"><section className="card panel"><h1>Page not found</h1><p className="muted">The page you requested is unavailable.</p><Link to="/"><Button>Go to store</Button></Link></section></main>;
}

function NotAllowed({ role }) {
  return <main className="not-allowed"><section className="card panel"><h1>Not allowed</h1><p className="muted">This page is not available to your {role} account.</p><Link to={roleHome(role)}><Button>Go to your workspace</Button></Link></section></main>;
}

function ComparePanel({ products, onRemove }) {
  if (!products.length) return null;
  return <section className="card panel compare-panel"><div className="panel-title"><h3>Compare products ({products.length}/3)</h3><span className="muted">Select 2 or 3 products</span></div><div className="table-wrap"><table><thead><tr><th>Product</th>{products.map((product) => <th key={idOf(product)}>{product.name}</th>)}</tr></thead><tbody>
    {[["Price", (p) => money(productPrice(p))], ["Brand", (p) => p.brand || "—"], ["Stock", (p) => p.stock ?? 0], ["Category", (p) => val(p.category, "name") || p.category || "—"]].map(([label, render]) => <tr key={label}><th>{label}</th>{products.map((product) => <td key={idOf(product)}>{render(product)}</td>)}</tr>)}
    <tr><th>Selection</th>{products.map((product) => <td key={idOf(product)}><Button variant="ghost" onClick={() => onRemove(idOf(product))}>Remove</Button></td>)}</tr>
  </tbody></table></div></section>;
}

function Shell({ title, children }) {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const links = user?.role === "admin" ? ADMIN_LINKS : CUSTOMER_LINKS;
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);
  function signOut() {
    logout();
    navigate("/", { replace: true });
  }
  return <div className="app-shell">
    {open && <div className="mobile-shade" onClick={() => setOpen(false)} />}
    <aside id="app-navigation" className={`sidebar ${open ? "open" : ""}`}>
      <Link to={roleHome(user?.role)} className="brand-lockup" style={{ textDecoration: "none" }}>
        <div className="brand-mark">NK</div><div><div className="brand-name">NK Gupta Stores</div><div className="brand-caption">INVENTORY MANAGEMENT</div></div>
      </Link>
      {links.map(([section, entries]) => <div key={section}><div className="nav-label">{section}</div>{entries.map(([label, path, Icon]) =>
        <Link key={path} to={path} onClick={() => setOpen(false)} className={`nav-link ${location.pathname === path || (path !== roleHome(user?.role) && location.pathname.startsWith(`${path}/`)) ? "active" : ""}`}><Icon size={17} />{label}</Link>
      )}</div>)}
      <div className="sidebar-bottom">
        <button className="nav-link" onClick={signOut} style={{ border: 0, background: "transparent", width: "100%" }}><LogOut size={17} />Log out</button>
        <div className="brand-caption" style={{ padding: "10px" }}>Pokhara, Nepal · NPR</div>
      </div>
    </aside>
    <main className="main-area">
      <header className={`topbar${open ? " nav-open" : ""}`}>
        <div className="topbar-left"><button type="button" onClick={() => setOpen((current) => !current)} className="icon-btn mobile-toggle" aria-label={open ? "Close navigation menu" : "Open navigation menu"} aria-expanded={open} aria-controls="app-navigation"><Menu size={20} /></button><h1>{title}</h1></div>
        <div className="topbar-right">
          {isAdmin(user) && <SearchBox value={query} onChange={(v) => setQuery(v)} onKeyDown={(e) => { if (e.key === "Enter" && query.trim()) navigate(`/admin/products?search=${encodeURIComponent(query.trim())}`); }} placeholder="Search products..." />}
          <div className="user-chip"><div className="avatar">{(user?.name || "N").slice(0, 1).toUpperCase()}</div><span className="user-text">{user?.name || user?.email || user?.role}</span><ChevronDown size={14} color="#9aa1ad" /></div>
          <Button variant="secondary" className="topbar-logout" aria-label="Log out" onClick={signOut}><LogOut size={15}/><span>Log out</span></Button>
        </div>
      </header>
      <div className="content">{children}</div>
    </main>
  </div>;
}

function RequiredConsentCheckbox({ id, checked, onChange, label, children }) {
  return <div className="auth-legal-consent">
    <input
      id={id}
      type="checkbox"
      required
      checked={checked}
      aria-label={`${label} (required)`}
      onChange={(event) => onChange(event.target.checked)}
    />
    <p><span className="auth-required-mark" aria-hidden="true">*</span>{children} <span className="auth-required-label">Required.</span></p>
  </div>;
}

function AuthPage({ register = false, adminOnly = false }) {
  const { login, register: signUp, loginWithFirebaseEmail, loginWithFirebasePhone, verifyEmail, logout } = useAuth();
  const role = adminOnly ? "admin" : "customer";
  const [adminMethod, setAdminMethod] = useState("email");
  const [form, setForm] = useState({});
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedLegal, setAcceptedLegal] = useState(false);
  const [confirmedAdult, setConfirmedAdult] = useState(false);
  const [adminPhone, setAdminPhone] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [phoneConfirmation, setPhoneConfirmation] = useState(null);
  const [phoneResendCooldown, setPhoneResendCooldown] = useState(0);
  const [phoneNotice, setPhoneNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const phoneVerifierRef = useRef(null);
  const phoneAuthRef = useRef(null);
  const phoneRecaptchaRef = useRef(null);
  const googleConsentComplete = acceptedLegal && confirmedAdult;
  const put = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    if (phoneResendCooldown === 0) return undefined;
    const timer = window.setTimeout(() => {
      setPhoneResendCooldown((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phoneResendCooldown]);
  useEffect(() => {
    const googleError = new URLSearchParams(location.search).get("googleError");
    if (googleError === "account") {
      setError("This Google account can't sign in as a customer. Use an active customer account or sign in at /admin/login.");
    } else if (googleError === "1") {
      setError("Google sign-in could not be completed. Please try again.");
    }
  }, [location.search]);
  function clearPhoneRecaptcha() {
    phoneVerifierRef.current?.clear();
    phoneVerifierRef.current = null;
    phoneRecaptchaRef.current?.replaceChildren();
  }
  useEffect(() => () => {
    phoneVerifierRef.current?.clear();
    phoneRecaptchaRef.current?.replaceChildren();
  }, []);
  function navigateAfterAuth(current, fallback) {
    if (current?.role === "customer" && !current.emailVerified) {
      navigate("/verify-email", { replace: true, state: { from: fallback } });
      return;
    }
    if (current?.role === "customer" && !current.phoneVerified) {
      navigate("/verify-phone", { replace: true, state: { from: fallback, phone: current.phone || "" } });
      return;
    }
    navigate(fallback, { replace: true });
  }
  function startGoogleAuth() {
    if (!acceptedLegal || !confirmedAdult) {
      setError("Please accept the store policies and confirm that you are at least 18 before continuing with Google.");
      return;
    }
    setGoogleBusy(true);
    setError("");
    const params = new URLSearchParams({
      consent: "1",
      adult: "1",
      returnTo: location.state?.from || roleHome("customer"),
    });
    window.location.assign(`/api/auth/google?${params}`);
  }

  async function sendAdminPhoneCode(event) {
    event.preventDefault();
    if (phoneResendCooldown > 0) return;
    setError("");
    setPhoneNotice("");
    const normalizedPhone = normalizePhoneNumber(adminPhone);
    if (!normalizedPhone) {
      setError("Enter a valid phone number, such as 9800000000 or +977 9800000000.");
      return;
    }
    setBusy(true);
    try {
      await api.post("/auth/admin/phone-check", { phone: normalizedPhone });
      clearPhoneRecaptcha();
      const { auth, RecaptchaVerifier, signInWithPhoneNumber, signOut } = await loadFirebasePhoneAuth();
      phoneAuthRef.current = { auth, signOut };
      auth.languageCode = "en";
      if (!phoneRecaptchaRef.current) throw new Error("The reCAPTCHA container is not ready.");
      const recaptchaElement = document.createElement("div");
      phoneRecaptchaRef.current.replaceChildren(recaptchaElement);
      const verifier = new RecaptchaVerifier(auth, recaptchaElement, { size: "invisible" });
      phoneVerifierRef.current = verifier;
      const confirmation = await signInWithPhoneNumber(auth, normalizedPhone, verifier);
      setPhoneConfirmation(confirmation);
      setPhoneResendCooldown(PHONE_RESEND_COOLDOWN_SECONDS);
      setPhoneCode("");
      setPhoneNotice("Enter the six-digit verification code to continue.");
    } catch (reason) {
      clearPhoneRecaptcha();
      setError(reason?.response ? messageOf(reason) : firebasePhoneErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function submitAdminPhoneCode(event) {
    event.preventDefault();
    setError("");
    setPhoneNotice("");
    if (!phoneConfirmation || !/^\d{6}$/.test(phoneCode.trim())) {
      setError("Enter the six-digit verification code.");
      return;
    }
    setBusy(true);
    try {
      const credential = await phoneConfirmation.confirm(phoneCode.trim());
      const firebaseIdToken = await credential.user.getIdToken();
      await phoneAuthRef.current?.signOut(phoneAuthRef.current.auth);
      clearPhoneRecaptcha();
      const current = await loginWithFirebasePhone(firebaseIdToken);
      setPhoneConfirmation(null);
      navigateAfterAuth(current, location.state?.from || roleHome("admin"));
    } catch (reason) {
      setError(reason?.response ? messageOf(reason) : firebasePhoneErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (!form.email?.trim()) {
      setError("Enter your email address.");
      return;
    }
    const emailInput = event.currentTarget.querySelector('input[type="email"]');
    if (!emailInput?.validity.valid) {
      setError("Enter a valid email address, such as you@example.com.");
      return;
    }
    if (!form.password) {
      setError("Enter your password.");
      return;
    }
    if (form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (register && (form.name || "").trim().length < 2) {
      setError("Enter your full name.");
      return;
    }
    if (register && (!acceptedLegal || !confirmedAdult)) {
      setError("Please accept the store policies and confirm that you are at least 18 before creating an account.");
      return;
    }
    if (register && form.password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }
    setBusy(true);
    try {
      let current;
      let firebaseUser;
      let firebaseCreated = false;
      if (register) current = await signUp(form);
      else {
        try {
          current = await login({ ...form, role });
        } catch (loginError) {
          if (loginError?.response?.status !== 401) throw loginError;
          if (/email address is not registered/i.test(loginError.response.data?.message || "")) {
            throw loginError;
          }
          try {
            firebaseUser = await signInFirebaseEmailUser(form.email, form.password);
          } catch (firebaseError) {
            if (["auth/user-not-found", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(firebaseError?.code)) {
              throw loginError;
            }
            throw new Error(firebaseEmailErrorMessage(firebaseError));
          }
          current = await loginWithFirebaseEmail(await firebaseUser.getIdToken(true), form.password, role);
        }
      }
      if (current?.role === "customer") {
        try {
          if (!firebaseUser) {
            const firebaseAccount = await signInOrCreateFirebaseEmailUser(form.email, form.password);
            firebaseUser = firebaseAccount.user;
            firebaseCreated = firebaseAccount.created;
          }
          if (firebaseUser?.emailVerified) {
            current = await verifyEmail(await firebaseUser.getIdToken(true));
          } else if (firebaseCreated && firebaseUser) {
            await sendFirebaseEmailVerification(firebaseUser);
          }
        } catch {
          // Keep the authenticated session so the customer can complete verification on the next screens.
        }
      }
      if (current) navigateAfterAuth(current, location.state?.from || roleHome(current.role || role));
      else navigate("/login", { replace: true });
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  const legalConsents = <div className="auth-legal-consents">
    <RequiredConsentCheckbox
      id={register ? "signup-legal-consent" : "google-legal-consent"}
      checked={acceptedLegal}
      onChange={setAcceptedLegal}
      label="Agree to the Terms and Conditions and acknowledge the Privacy Policy"
    >
      {register ? <>
        I agree to the <Link to="/terms-and-conditions" target="_blank" rel="noopener noreferrer">Terms and Conditions</Link> and acknowledge the <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>. This applies to email and Google sign-up.
      </> : <>
        By continuing with Google, I agree to the <Link to="/terms-and-conditions" target="_blank" rel="noopener noreferrer">Terms and Conditions</Link> and acknowledge the <Link to="/privacy-policy" target="_blank" rel="noopener noreferrer">Privacy Policy</Link>. This applies if this Google sign-in creates a new account.
      </>}
    </RequiredConsentCheckbox>
    <RequiredConsentCheckbox
      id={register ? "signup-age-confirmation" : "google-age-confirmation"}
      checked={confirmedAdult}
      onChange={setConfirmedAdult}
      label="Confirm that I am at least 18 years old"
    >
      I confirm that I am at least 18 years old.{!register && " This applies if this Google sign-in creates a new account."}
    </RequiredConsentCheckbox>
  </div>;
  return <div className={`auth-page${adminOnly ? " auth-page-admin" : ""}`}>
    <header className="auth-header">
      <Link to="/home" className="auth-brand-link">
        <span className="auth-brand-mark" aria-hidden="true">NK</span>
        <span><strong>NK Gupta Stores</strong><small>Kitchenware · Pokhara, Nepal</small></span>
      </Link>
      <div className="auth-header-actions">
        <Link className="auth-home-link" to="/home">Back to store</Link>
      </div>
    </header>
    <main className="auth-main">
      <section className={`auth-card${register ? " auth-card-signup" : ""}`}>
        {register && <ProgressSteps currentStep={1} />}
        <div className="auth-card-intro">
          <span className="auth-card-mark" aria-hidden="true">NK</span>
          <h1>{register ? "Create your account" : adminOnly ? "Administrator sign in" : "Welcome back"}</h1>
          <p>{register ? "Join NK Gupta Stores to shop kitchen essentials and manage your orders." : adminOnly ? "Sign in to the NK Gupta Stores administration workspace." : "Sign in to your NK Gupta Stores customer account."}</p>
        </div>
        <div className="auth-card-body">
          {adminOnly && <div className="tabs auth-method-tabs" role="group" aria-label="Administrator sign-in method">
            <button type="button" className={`tab${adminMethod === "email" ? " active" : ""}`} aria-pressed={adminMethod === "email"} onClick={() => { clearPhoneRecaptcha(); setPhoneConfirmation(null); setAdminMethod("email"); setError(""); setPhoneNotice(""); }}>Email</button>
            <button type="button" className={`tab${adminMethod === "phone" ? " active" : ""}`} aria-pressed={adminMethod === "phone"} onClick={() => { clearPhoneRecaptcha(); setPhoneConfirmation(null); setAdminMethod("phone"); setError(""); setPhoneNotice(""); }}>Phone number</button>
          </div>}
          {adminOnly && adminMethod === "phone" ? <>
            {!phoneConfirmation
              ? <form className="auth-form" onSubmit={sendAdminPhoneCode}>
                <label className="field auth-field-full"><span>Administrator phone number</span><input autoComplete="tel" inputMode="tel" type="tel" value={adminPhone} onChange={(event) => setAdminPhone(event.target.value)} placeholder="9800000000" disabled={busy} required /></label>
                <p className="auth-google-note">Enter a 10-digit Nepal mobile number or an international number registered to your administrator account.</p>
                {error && <div className="auth-error" role="alert">{error}</div>}
                <Button type="submit" className="auth-submit" disabled={busy || !firebasePhoneAuthConfigured || phoneResendCooldown > 0}>
                  {busy ? "Sending code..." : phoneResendCooldown > 0 ? `Resend in ${phoneResendCooldown}s` : "Send sign-in code"}
                </Button>
              </form>
              : <form className="auth-form" onSubmit={submitAdminPhoneCode}>
                <p className="auth-phone-notice" role="status">{phoneNotice}</p>
                <label className="field auth-field-full"><span>Six-digit verification code</span><input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={phoneCode} onChange={(event) => setPhoneCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" disabled={busy} required /></label>
                {error && <div className="auth-error" role="alert">{error}</div>}
                <Button type="submit" className="auth-submit" disabled={busy || phoneCode.length !== 6}>{busy ? "Signing in..." : "Verify and sign in"}</Button>
                <Button type="button" variant="secondary" disabled={busy || !firebasePhoneAuthConfigured || phoneResendCooldown > 0} onClick={sendAdminPhoneCode}>
                  {phoneResendCooldown > 0 ? `Resend in ${phoneResendCooldown}s` : "Send a new code"}
                </Button>
                <Button type="button" variant="secondary" disabled={busy} onClick={() => {
                  clearPhoneRecaptcha();
                  setPhoneConfirmation(null);
                  setPhoneCode("");
                  setPhoneNotice("");
                  setError("");
                }}>Change phone number</Button>
              </form>}
            {!firebasePhoneAuthConfigured && <p className="auth-google-note phone-verification-config" role="status">Phone sign-in is currently unavailable. Please try another sign-in method or contact support.</p>}
            <div className="firebase-recaptcha-container" ref={phoneRecaptchaRef} />
          </> : <form id={register ? "signup-form" : undefined} className="auth-form" noValidate onSubmit={submit}>
            <div className="auth-fields-grid">
              {register && <label className="field"><span>Full name</span><input required autoComplete="name" value={form.name || ""} onChange={(e) => put("name", e.target.value)} placeholder="Your full name" minLength={2} /></label>}
              <label className={`field${register ? "" : " auth-field-full"}`}><span>Email address</span><input required type="email" autoComplete="email" value={form.email || ""} onChange={(e) => { put("email", e.target.value); setError(""); }} placeholder="you@example.com" /></label>
              <label className={`field${register ? "" : " auth-field-full"}`}><span>Password</span><input required type="password" autoComplete={register ? "new-password" : "current-password"} minLength={8} value={form.password || ""} onChange={(e) => put("password", e.target.value)} placeholder="At least 8 characters" /></label>
              {register && <label className="field"><span>Confirm password</span><input required type="password" autoComplete="new-password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} placeholder="Re-enter your password" /></label>}
            </div>
            {error && <div className="auth-error" role="alert">{error}</div>}
            {!register && <div className="auth-forgot-link"><Link to={adminOnly ? "/admin/forgot-password" : "/forgot-password"}>Forgot password?</Link></div>}
            {register && <>
              {legalConsents}
              {!googleConsentComplete && <p id="signup-consent-required" className="auth-google-note" role="status">Complete the required confirmations before creating an account or continuing with Google.</p>}
            </>}
            <Button
              type="submit"
              disabled={busy || googleBusy}
              className="auth-submit"
              aria-describedby={register && !googleConsentComplete ? "signup-consent-required" : undefined}
            >{busy ? "Please wait..." : register ? "Create account" : "Sign in"}</Button>
          </form>}
          {!register && new URLSearchParams(location.search).get("passwordReset") === "1" && <p className="auth-reset-notice" role="status">Your password was reset. Sign in with your new password.</p>}
          {!adminOnly && <>
            <div className="auth-divider"><span>or continue with</span></div>
            {!register && legalConsents}
            {!register && !googleConsentComplete && <p id="google-consent-required" className="auth-google-note" role="status">To continue with Google, please complete the required confirmations above.</p>}
            <div className="auth-google-gate">
              <button
                type="button"
                className={`auth-google-disabled${googleBusy ? " is-busy" : ""}`}
                disabled={googleBusy || !googleConsentComplete}
                aria-describedby={!register && !googleConsentComplete ? "google-consent-required" : undefined}
                onClick={startGoogleAuth}
                aria-busy={googleBusy}
              >{googleBusy ? "Connecting to Google..." : "Continue with Google"}</button>
            </div>
          </>}
          {!adminOnly && <p className="auth-card-footer">{register ? "Already have an account?" : "Don't have an account yet?"} <Link to={register ? "/login" : "/register"}>{register ? "Sign in" : "Create account"}</Link></p>}
        </div>
      </section>
    </main>
  </div>;
}

function GoogleOAuthCallback() {
  const { completeGoogleLogin } = useAuth();
  const navigate = useNavigate();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    completeGoogleLogin().then(({ user, returnTo }) => {
      const destination = returnTo || roleHome(user.role);
      if (user.role === "customer" && !user.emailVerified) {
        navigate("/verify-email", { replace: true, state: { from: destination } });
      } else if (user.role === "customer" && !user.phoneVerified) {
        navigate("/verify-phone", { replace: true, state: { from: destination, phone: user.phone || "" } });
      } else {
        navigate(destination, { replace: true });
      }
    }).catch(() => navigate("/login?googleError=1", { replace: true }));
  }, [completeGoogleLogin, navigate]);

  return <main className="auth-page"><section className="auth-card" role="status"><Spinner/><p>Finishing Google sign-in...</p></section></main>;
}

function ForgotPasswordPage({ adminOnly = false }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const continuePath = adminOnly ? "/admin/login?passwordReset=1" : "/login?passwordReset=1";
      await api.post("/auth/password-reset/check", { email, role: adminOnly ? "admin" : "customer" });
      try {
        await sendFirebasePasswordResetEmail(email, continuePath);
      } catch (firebaseError) {
        if (firebaseError?.code !== "auth/user-not-found") throw firebaseError;
      }
      setSent(true);
    } catch (reason) {
      if (reason?.response?.status === 429) setError("Too many recovery attempts. Please wait a few minutes and try again.");
      else if (reason?.response) setError(messageOf(reason));
      else setError(firebaseEmailErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  }
  const loginPath = adminOnly ? "/admin/login" : "/login";
  return <div className={`auth-page${adminOnly ? " auth-page-admin" : ""}`}>
    <header className="auth-header">
      <Link to="/home" className="auth-brand-link">
        <span className="auth-brand-mark" aria-hidden="true">NK</span>
        <span><strong>NK Gupta Stores</strong><small>Kitchenware · Pokhara, Nepal</small></span>
      </Link>
      <div className="auth-header-actions"><Link to={loginPath}>Sign in</Link><Link className="auth-home-link" to="/home">For You</Link></div>
    </header>
    <main className="auth-main">
      <section className="auth-card">
        <div className="auth-card-intro">
          <span className="auth-card-mark" aria-hidden="true">NK</span>
          <h1>{adminOnly ? "Recover administrator access" : "Forgot your password?"}</h1>
          <p>{adminOnly ? "Enter the email address your developer assigned to your administrator account. If it is registered, we’ll send a password reset link." : "Enter your account email and we’ll send a password reset link."}</p>
        </div>
        <div className="auth-card-body">
          {sent
            ? <p className="auth-reset-notice" role="status">If an account exists for that email, you’ll receive a reset link shortly. Check your inbox and spam folder.</p>
            : <form className="auth-form" onSubmit={submit}>
              <label className="field"><span>Email address</span><input required type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setError(""); }} placeholder="you@example.com"/></label>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <Button type="submit" disabled={busy} className="auth-submit">{busy ? "Sending..." : "Send reset link"}</Button>
            </form>}
          <p className="auth-card-footer"><Link to={loginPath}>Back to sign in</Link></p>
        </div>
      </section>
    </main>
  </div>;
}

function AdminDashboard() {
  const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const { toast, notify, dismiss } = useToast();
  useEffect(() => { api.get("/dashboard").then((r) => setData(r.data?.data || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, []);
  if (loading) return <Spinner />;
  const stats = data?.summary || data?.stats || data || {};
  const sales = data?.monthlySales || data?.salesByMonth || [];
  const stock = data?.stockByCategory || [];
  const orders = data?.recentOrders || [];
  const feedback = data?.recentFeedback || [];
  const reorderAlerts = data?.reorderAlerts || [];
  return <div className="admin-dashboard-page"><Toast toast={toast} dismiss={dismiss} /><div className="page-heading"><div><h2>Good day, welcome back</h2><div className="muted">Here’s what’s happening with your store today.</div></div><div className="muted">{new Date().toLocaleDateString("en-NP", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div></div>
    <div className="stat-grid">
      <StatCard label="Total revenue" value={money(val(stats, "totalRevenue", "revenue"))} note="Across all completed sales" icon={CircleDollarSign} />
      <StatCard label="New orders" value={val(stats, "newOrders", "orderCount") ?? "0"} note="Orders awaiting action" icon={ClipboardList} />
      <StatCard label="Active products" value={val(stats, "activeProducts", "productCount") ?? "0"} note="Listed in your catalogue" icon={Package} />
      <StatCard label="Active customers" value={val(stats, "activeCustomers", "customerCount") ?? "0"} note="Registered store customers" icon={Users} />
    </div>
    {reorderAlerts.length > 0 && <section className="card panel reorder-alerts stock-alerts"><div className="panel-title"><h3><AlertTriangle size={16}/> Stock running low</h3><Link to="/admin/inventory" className="muted">Review inventory →</Link></div><p className="stock-alert-help">These items have reached their reorder point. Add stock from the Inventory page to avoid running out.</p><div className="stock-alert-list">{reorderAlerts.slice(0, 5).map((product, index) => <StockAlertItem key={`${idOf(product) || product.product || product.sku || product.name || "alert"}-${product.variantId || product.sku || index}`} product={product}/>)}</div></section>}
    <div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Monthly sales</h3><small>NK Gold & Action Flame</small></div><div className="chart">{sales.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={sales}><defs><linearGradient id="redFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#b91c1c" stopOpacity={.18}/><stop offset="100%" stopColor="#b91c1c" stopOpacity={0}/></linearGradient><linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#405579" stopOpacity={.14}/><stop offset="100%" stopColor="#405579" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="nkGold" name="NK Gold" stroke="#b91c1c" fill="url(#redFill)" strokeWidth={2}/><Area type="monotone" dataKey="actionFlame" name="Action Flame" stroke="#405579" fill="url(#blueFill)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="Sales data will appear here" text="Sales reports populate as orders are completed."/>}</div></section>
      <section className="card panel"><div className="panel-title"><h3>Stock by category</h3><small>Current inventory units</small></div><div className="chart">{stock.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stock} dataKey="stock" nameKey="name" cx="50%" cy="48%" innerRadius={58} outerRadius={90} paddingAngle={3}>{stock.map((_, i) => <Cell key={i} fill={BRAND_COLORS[i % BRAND_COLORS.length]}/>)}</Pie><Tooltip/><LegendCustom data={stock}/></PieChart></ResponsiveContainer> : <EmptyState title="No stock summary yet" />}</div></section></div>
    <div className="grid-2"><section className="card table-panel"><div className="panel panel-title" style={{ marginBottom: 0 }}><h3>Recent orders</h3><Link to="/admin/orders" className="muted" style={{ textDecoration: "none" }}>View all →</Link></div><DataTable columns={[{ key: "orderNumber", label: "Order" }, { key: "customer", label: "Customer", render: (v, row) => val(v, "name") || row.customerName || "—" }, { key: "total", label: "Amount", render: (v, row) => money(v ?? row.totalAmount) }, { key: "status", label: "Status", render: (v) => <StatusBadge value={v}/> }]} rows={orders.slice(0, 5)} /></section>
      <section className="card table-panel"><div className="panel panel-title" style={{ marginBottom: 0 }}><h3>Recent feedback</h3><Link to="/admin/feedback" className="muted" style={{ textDecoration: "none" }}>View all →</Link></div><DataTable columns={[{ key: "user", label: "Customer", render: (v, row) => val(v, "name") || row.customerName || "Customer" }, { key: "rating", label: "Rating", render: (v) => <RatingValue value={v}/> }, { key: "comment", label: "Feedback", render: (v) => <span style={{ whiteSpace: "normal" }}>{v || "—"}</span> }]} rows={feedback.slice(0, 5)} /></section></div>
  </div>;
}
function LegendCustom({ data }) { return <div className="admin-chart-legend">{data.slice(0, 5).map((item, i) => <span key={`${item.name || "stock"}-${i}`}><i style={{ background: BRAND_COLORS[i] }}/>{item.name}</span>)}</div>; }

const RESOURCE_CONFIG = {
  products: { title: "Products", singular: "Product", icon: Package, fields: [["name", "Product name", "text"], ["sku", "SKU", "text"], ["brand", "Brand", "select", ["NK Gold", "Action Flame"]], ["category", "Category", "text"], ["costPrice", "Cost price (NPR)", "number"], ["sellingPrice", "Selling price (NPR)", "number"], ["stock", "Stock quantity", "number"], ["minStock", "Low-stock threshold", "number"], ["availabilityStatus", "Availability", "select", ["in-stock", "pre-order"]]] },
  categories: { title: "Categories", singular: "Category", icon: Boxes, fields: [["name", "Category name", "text"], ["description", "Description", "text"]] },
  customers: { title: "Customers", singular: "Customer", icon: Users, fields: [["name", "Full name", "text"], ["email", "Email", "email"], ["phone", "Phone (+977)", "tel"], ["address", "Address, Pokhara", "text"], ["password", "Temporary password", "password"]] }
};

function ResourcePage({ type, readOnly = false }) {
  const config = RESOURCE_CONFIG[type]; const Icon = config.icon;
  const location = useLocation();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]); const [categories, setCategories] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(() => new URLSearchParams(location.search).get("search") || ""); const [modal, setModal] = useState(null); const [form, setForm] = useState({}); const [busy, setBusy] = useState(false); const [filter, setFilter] = useState(""); const [categoryFilter, setCategoryFilter] = useState(""); const [compareIds, setCompareIds] = useState([]); const { toast, notify, dismiss } = useToast();
  const endpoint = `/${type}`;
  const load = () => { setLoading(true); api.get(endpoint, { params: { search, brand: filter || undefined, page: 1, limit: 100 } }).then((r) => setRows(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); if (type === "products" && !readOnly) api.get("/categories", { params: { limit: 100 } }).then((result) => setCategories(unwrap(result))).catch((e) => notify(messageOf(e), "error")); }, [type, readOnly]);
  useEffect(() => { setSearch(new URLSearchParams(location.search).get("search") || ""); }, [location.search]);
  const filtered = rows.filter((row) => {
    const q = search.toLowerCase(); const text = `${row.name || ""} ${row.sku || ""} ${row.email || ""} ${row.brand || ""}`.toLowerCase();
    const categoryName = val(row.category, "name") || row.category;
    return text.includes(q) && (!filter || (type === "products" ? row.brand === filter : true)) && (!categoryFilter || categoryName === categoryFilter);
  });
  const edit = (row) => {
    if (row) {
      setForm({ ...row, category: row.category?._id || row.category });
    } else if (type === "products") {
      setForm({ stock: 0, costPrice: 0, minStock: 5, availabilityStatus: "in-stock" });
    } else {
      setForm({});
    }
    setModal(row || {});
  };
  function toggleCompare(product) {
    const id = idOf(product);
    setCompareIds((current) => {
      if (current.includes(id)) return current.filter((value) => value !== id);
      if (current.length >= 3) { notify("Compare up to three products at a time", "error"); return current; }
      return [...current, id];
    });
  }
  async function save(e) {
    e.preventDefault(); setBusy(true);
    try {
      const allowedKeys = new Set(config.fields.map(([key]) => key));
      if (type === "products" || type === "categories") allowedKeys.add("imageUrl");
      if (type === "categories" || type === "customers") {
        if (modal?._id || modal?.id) allowedKeys.add("isActive");
      }
      const payload = {};
      for (const key of allowedKeys) {
        if (form[key] !== undefined) payload[key] = form[key];
      }
      if (!payload.password) delete payload.password;
      config.fields.filter((f) => f[2] === "number").forEach(([key]) => {
        if (payload[key] !== undefined && payload[key] !== "") payload[key] = Number(payload[key]);
      });
      if (modal?._id || modal?.id) await api.put(`${endpoint}/${idOf(modal)}`, payload);
      else await api.post(endpoint, payload);
      notify(`${config.singular} saved successfully`); setModal(null); load();
    } catch (err) { notify(messageOf(err), "error"); } finally { setBusy(false); }
  }
  async function activate(row) {
    const active = row.isActive ?? row.active;
    try { await api.patch(`${endpoint}/${idOf(row)}`, { isActive: !active, active: !active }); notify(`${config.singular} ${active ? "deactivated" : "activated"}`); load(); }
    catch (e) { notify(messageOf(e), "error"); }
  }
  const totalStockOf = (row) => row.variants?.length
    ? row.variants.reduce((sum, variant) => sum + Number(variant.stock || 0), 0)
    : Number(row.stock ?? row.quantity ?? 0);
  const stockStatus = (row) => totalStockOf(row) <= 0 ? "Out of stock" : totalStockOf(row) <= (row.minStock || 5) ? "Low stock" : "In stock";
  const columns = type === "products" ? [
    { key: "name", label: "Product", render: (v, row) => <div style={{ display: "flex", gap: 10, alignItems: "center" }}>{productImage(row) ? <img src={productImage(row)} alt="" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }} style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover" }}/> : <div className="avatar"><Package size={15}/></div>}<div><b style={{ color: "#323a47" }}>{v}</b><div className="muted" style={{ fontSize: 10 }}>{row.sku || "No SKU"}</div></div></div> },
    { key: "brand", label: "Brand" }, { key: "category", label: "Category", render: (v) => val(v, "name") || v || "—" }, { key: "sellingPrice", label: "Price", render: (v, row) => money(v ?? row.price) }, { key: "stock", label: "Stock", render: (_v, row) => <><b>{totalStockOf(row)}</b><div style={{ marginTop: 3 }}><StatusBadge value={stockStatus(row)}/></div></> },
    { key: "availabilityStatus", label: "Availability", render: (v, row) => <StatusBadge value={v || "in-stock"}/> },
    { key: "actions", label: "", render: (_, row) => <div style={{ display: "flex", gap: 4 }}><Button variant="ghost" onClick={(e) => { e.stopPropagation(); toggleCompare(row); }}><GitCompareArrows size={14}/>{compareIds.includes(idOf(row)) ? "Selected" : "Compare"}</Button><Button variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/admin/products/${idOf(row)}/edit`); }}>Edit</Button></div> }
  ] : type === "categories" ? [
    { key: "name", label: "Category" }, { key: "description", label: "Description" }, { key: "productCount", label: "Products", render: (v) => v ?? "—" }, { key: "actions", label: "", render: (_, row) => <Button variant="ghost" onClick={() => edit(row)}>Edit</Button> }
  ] : [
    { key: "name", label: "Name", render: (v) => v || "—" }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: "orderCount", label: "Orders", render: (v) => v ?? "—" }, { key: "totalSpent", label: "Total spent", render: (v) => money(v) }, { key: "isActive", label: "Status", render: (v, row) => <StatusBadge value={(v ?? row.active) === false ? "inactive" : "active"}/> }, { key: "actions", label: "Actions", render: (_, row) => <Button variant="ghost" onClick={() => edit(row)}>Edit</Button> }
  ];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>{config.title}</h2><div className="muted">Manage your store {config.title.toLowerCase()}.</div></div>{!readOnly && <Button onClick={() => type === "products" ? navigate("/admin/products/new") : edit(null)}><Plus size={15}/>Add {config.singular}</Button>}</div>
    {!readOnly && type !== "categories" && <div className="stat-grid" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))", maxWidth: 520 }}><StatCard label={`Total ${config.title.toLowerCase()}`} value={rows.length}/><StatCard label="Active" value={rows.filter((r) => (r.isActive ?? r.active) !== false).length}/></div>}
    <section className="card panel table-panel"><div className="toolbar"><SearchBox value={search} onChange={(v) => setSearch(v)} placeholder={`Search ${config.title.toLowerCase()}...`}/>{type === "products" && !readOnly && <><select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select><select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map((category) => <option value={category.name} key={idOf(category)}>{category.name}</option>)}</select></>}</div>
      {type === "categories" && !loading ? (filtered.length ? <div className="product-grid category-grid">{filtered.map((category) => <article className="card product-card" key={idOf(category)}><div className="product-image">{productImage(category) ? <img src={productImage(category)} alt={category.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Boxes size={34}/>}</div><h3>{category.name}</h3><div className="product-meta" style={{ minHeight: 34 }}>{category.description || "Kitchenware category"}</div><div className="product-card-bottom"><span className="muted">{category.productCount ?? 0} products</span><div style={{ display: "flex", gap: 5 }}><Button variant="secondary" onClick={() => edit(category)}>Edit</Button><Button variant="danger" onClick={async () => { if (!window.confirm(`Delete ${category.name}?`)) return; try { await api.delete(`${endpoint}/${idOf(category)}`); notify("Category deleted"); load(); } catch (e) { notify(messageOf(e), "error"); } }}>Delete</Button></div></div></article>)}</div> : <EmptyState title="No categories found"/>) : <DataTable columns={readOnly ? columns.filter((col) => col.key !== "actions") : columns.map((col) => col.key === "actions" && type === "customers" ? { ...col, render: (_, row) => <div style={{ display: "flex", gap: 5 }}><Button variant="ghost" onClick={() => edit(row)}>Edit</Button><Button variant="danger" onClick={() => activate(row)}>{(row.isActive ?? row.active) === false ? "Activate" : "Deactivate"}</Button></div> } : col)} rows={filtered} loading={loading} emptyTitle={`No ${type} found`}/>}</section>
    {modal !== null && <Modal title={`${modal?._id || modal?.id ? "Edit" : "Add"} ${config.singular}`} onClose={() => setModal(null)}><form onSubmit={save}><div className="form-grid">{config.fields.map(([key, label, kind, options]) => <label className="field" key={key}><span>{label}</span>{key === "category" && type === "products" ? <select required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Choose category</option>{categories.map((category) => <option key={idOf(category)} value={idOf(category)}>{category.name}</option>)}</select> : kind === "select" ? <select required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Choose brand</option>{options.map((op) => <option key={op}>{op}</option>)}</select> : <input required={["name", "email", "brand", "costPrice", "sellingPrice"].includes(key) || (key === "password" && !modal?._id && !modal?.id)} minLength={kind === "password" ? 8 : undefined} disabled={key === "stock" && Boolean(modal?._id || modal?.id)} type={kind} min={kind === "number" ? 0 : undefined} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/>}</label>)}
      {(type === "products" || type === "categories") && <label className="field"><span>{type === "products" ? "Product image" : "Category image"}</span><input type="file" accept="image/*" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const body = new FormData(); body.append("image", file); try { const r = await api.post("/uploads", body); setForm((current) => ({ ...current, imageUrl: r.data.data?.url || r.data.url || "" })); notify("Image uploaded"); } catch (err) { notify(messageOf(err), "error"); } }}/></label>}</div><div className="form-actions"><Button type="button" variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button disabled={busy}>{busy ? "Saving..." : "Save changes"}</Button></div></form></Modal>}
    {type === "products" && !readOnly && <ComparePanel products={compareIds.map((id) => rows.find((row) => idOf(row) === id)).filter(Boolean)} onRemove={(id) => setCompareIds((current) => current.filter((value) => value !== id))}/>}
  </>;
}

function ProductEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const emptyVariant = () => ({ sku: "", label: "", attributes: { size: "", capacity: "", colour: "", finish: "", burners: "" }, price: "", costPrice: "", stock: 0, lowStockLevel: 5, barcode: "", image: "" });
  const [form, setForm] = useState({
    name: "", sku: "", brand: "", category: "", unit: "pcs", shortDescription: "", description: "",
    costPrice: "", sellingPrice: "", stock: 0, minStock: 5, availabilityStatus: "in-stock",
    variants: [emptyVariant()], images: [], highlights: [], specs: {
      material: "", capacityLitres: "", dimensionsCm: "", weightKg: "", thickness: "",
      compatibility: [], packContents: "", originCountry: "Nepal",
    },
    warrantyMonths: 0, careInstructions: "", returnPolicyNote: "", deliveryNote: "", vatIncluded: true,
    status: "active", tags: [], featured: false, isNew: false,
  });
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [formError, setFormError] = useState("");
  const { toast, notify, dismiss } = useToast();
  useEffect(() => {
    Promise.all([
      api.get("/categories", { params: { limit: 100 } }),
      editing ? api.get(`/products/${id}`) : Promise.resolve({ data: { data: null } }),
    ]).then(([categoryResult, productResult]) => {
      setCategories(unwrap(categoryResult));
      const product = productResult.data?.data || productResult.data;
      if (product) {
        const existingVariants = product.variants?.length ? product.variants : [{
          ...emptyVariant(), sku: product.sku || "", label: "Standard", price: product.sellingPrice ?? "",
          costPrice: product.costPrice ?? "", stock: product.stock ?? 0, lowStockLevel: product.minStock ?? 5,
          image: product.imageUrl || product.images?.[0] || "",
        }];
        const specs = product.specs && !Array.isArray(product.specs)
          ? product.specs
          : Object.fromEntries((product.specs || []).map((spec) => [spec.key, spec.value]));
        const rawCompat = specs.compatibility;
        const compatibility = Array.isArray(rawCompat)
          ? rawCompat
          : rawCompat && typeof rawCompat === "object"
            ? Object.entries(rawCompat).filter(([, enabled]) => Boolean(enabled)).map(([kind]) => kind)
            : [];
        const packContents = Array.isArray(specs.packContents) ? specs.packContents.join(", ") : specs.packContents || "";
        setForm((current) => ({
          ...current, ...product, category: product.category?._id || product.category,
          variants: existingVariants.map((variant) => ({
            ...emptyVariant(), ...variant,
            attributes: { ...emptyVariant().attributes, ...(variant.attributes || {}) },
          })),
          images: product.images?.length ? product.images : product.imageUrl ? [product.imageUrl] : [],
          highlights: product.highlights || [],
          specs: { ...current.specs, ...specs, compatibility, packContents },
          tags: product.tags || [],
          featured: product.featured ?? product.isFeatured ?? false,
          isNew: product.isNew ?? product.isNewArrival ?? false,
          status: product.status || (product.isActive === false ? "draft" : "active"),
        }));
      }
    }).catch((error) => { setLoadError(messageOf(error)); notify(messageOf(error), "error"); }).finally(() => setLoading(false));
  }, [editing, id]);
  function set(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  function setVariant(index, key, value) {
    setForm((current) => ({ ...current, variants: current.variants.map((variant, variantIndex) => variantIndex === index ? { ...variant, [key]: value } : variant) }));
  }
  function setVariantAttribute(index, key, value) {
    setForm((current) => ({ ...current, variants: current.variants.map((variant, variantIndex) => variantIndex === index ? { ...variant, attributes: { ...variant.attributes, [key]: value } } : variant) }));
  }
  function setSpec(key, value) {
    setForm((current) => ({ ...current, specs: { ...current.specs, [key]: value } }));
  }
  async function upload(file) {
    const body = new FormData();
    body.append("image", file);
    const result = await api.post("/uploads", body);
    return result.data.data?.url || result.data.url || "";
  }
  async function uploadImages(files) {
    const selected = Array.from(files || []);
    if (form.images.length + selected.length > 5) {
      setFormError("You can upload a maximum of five product images.");
      return;
    }
    setUploading(true);
    setFormError("");
    try {
      const uploaded = [];
      for (const file of selected) uploaded.push(await upload(file));
      setForm((current) => ({ ...current, images: [...current.images, ...uploaded] }));
      notify(`${uploaded.length} image${uploaded.length === 1 ? "" : "s"} uploaded`);
    } catch (error) {
      setFormError(messageOf(error));
      notify(messageOf(error), "error");
    } finally { setUploading(false); }
  }
  async function save(event) {
    event.preventDefault();
    setFormError("");
    if (!form.variants.length || form.variants.length > 30) return setFormError("Add between 1 and 30 product variants.");
    if (form.images.length > 5) return setFormError("You can save a maximum of five product images.");
    if (form.variants.some((variant) => !variant.sku.trim() || !variant.label.trim() || Number(variant.price) < 0 || Number(variant.stock) < 0)) return setFormError("Each variant needs a SKU, label, and valid price and stock values.");
    setBusy(true);
    const variants = form.variants.map((variant) => {
      const attrs = Object.fromEntries(Object.entries(variant.attributes || {}).filter(([, value]) => value !== "" && value != null).map(([key, value]) => [key, key === "burners" ? Number(value) : value]));
      return {
        ...(variant._id || variant.id ? { _id: String(variant._id || variant.id) } : {}),
        sku: variant.sku.trim(),
        label: variant.label.trim(),
        attributes: attrs,
        price: Number(variant.price === "" ? form.sellingPrice || 0 : variant.price),
        costPrice: Number(variant.costPrice === "" ? form.costPrice || 0 : variant.costPrice),
        stock: Number(variant.stock === "" ? 0 : variant.stock),
        lowStockLevel: Number(variant.lowStockLevel === "" ? form.minStock || 0 : variant.lowStockLevel),
        barcode: variant.barcode || "",
        image: variant.image || "",
        isActive: variant.isActive !== false,
      };
    });
    const firstVariant = variants[0];
    const compatibilityList = Array.isArray(form.specs.compatibility) ? form.specs.compatibility : [];
    const packContentsList = String(form.specs.packContents || "").split(",").map((value) => value.trim()).filter(Boolean);
    const specsPayload = {
      ...(form.specs.material ? { material: form.specs.material } : {}),
      ...(form.specs.capacityLitres !== "" && form.specs.capacityLitres != null ? { capacityLitres: Number(form.specs.capacityLitres) } : {}),
      ...(form.specs.dimensionsCm ? { dimensionsCm: form.specs.dimensionsCm } : {}),
      ...(form.specs.weightKg !== "" && form.specs.weightKg != null ? { weightKg: Number(form.specs.weightKg) } : {}),
      ...(form.specs.thickness ? { thickness: form.specs.thickness } : {}),
      compatibility: {
        gas: compatibilityList.includes("gas"),
        induction: compatibilityList.includes("induction"),
      },
      ...(packContentsList.length ? { packContents: packContentsList } : {}),
      ...(form.specs.originCountry ? { originCountry: form.specs.originCountry } : {}),
    };
    const payload = {
      name: form.name,
      sku: firstVariant.sku,
      brand: form.brand,
      category: form.category,
      unit: form.unit,
      shortDescription: form.shortDescription || "",
      description: form.description || "",
      costPrice: Number(firstVariant.costPrice === "" ? form.costPrice || 0 : firstVariant.costPrice),
      sellingPrice: Number(firstVariant.price === "" ? form.sellingPrice || 0 : firstVariant.price),
      stock: variants.reduce((sum, variant) => sum + variant.stock, 0),
      minStock: Number(form.minStock || 0),
      availabilityStatus: form.availabilityStatus,
      warrantyMonths: Number(form.warrantyMonths || 0),
      careInstructions: form.careInstructions || "",
      returnPolicyNote: form.returnPolicyNote || "",
      deliveryNote: form.deliveryNote || "",
      vatIncluded: Boolean(form.vatIncluded),
      status: form.status,
      variants,
      images: form.images,
      imageUrl: form.images[0] || "",
      highlights: form.highlightsText !== undefined ? form.highlightsText.split("\n").map((value) => value.trim()).filter(Boolean) : form.highlights,
      tags: form.tagsText !== undefined ? form.tagsText.split(",").map((value) => value.trim()).filter(Boolean) : form.tags,
      specs: specsPayload,
      featured: Boolean(form.featured),
      isNew: Boolean(form.isNew),
      isActive: form.status === "active",
    };
    try {
      if (editing) await api.put(`/products/${id}`, payload);
      else await api.post("/products", payload);
      notify(editing ? "Product updated" : "Product created");
      navigate("/admin/products");
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <Spinner/>;
  if (loadError) return <><Toast toast={toast} dismiss={dismiss}/><section className="card panel"><EmptyState title="Product form could not be loaded" text={loadError}/><Button onClick={() => window.location.reload()}>Reload</Button></section></>;
  const highlightText = form.highlightsText ?? form.highlights.join("\n");
  const tagText = form.tagsText ?? form.tags.join(", ");
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to="/admin/products" className="muted">← Products</Link><h2 style={{ marginTop: 8 }}>{editing ? "Edit product" : "Add product"}</h2><div className="muted">Manage product details, variants and storefront visibility.</div></div></div>
    <form className="product-editor-form" onSubmit={save}>
      {formError && <div className="product-editor-error" role="alert">{formError}</div>}
      <section className="product-editor-section"><div className="product-editor-section-title"><span>01</span><div><h3>Basic</h3><p>Identify the utensil and how it is sold.</p></div></div><div className="form-grid">
        <label className="field"><span>Product name</span><input required minLength={2} maxLength={160} value={form.name} onChange={(event) => set("name", event.target.value)}/></label>
        <label className="field"><span>Brand</span><select required value={form.brand} onChange={(event) => set("brand", event.target.value)}><option value="">Select brand</option><option>NK Gold</option><option>Action Flame</option></select></label>
        <label className="field"><span>Category</span><select required value={form.category || ""} onChange={(event) => set("category", event.target.value)}><option value="">Select category</option>{categories.map((category) => <option key={idOf(category)} value={idOf(category)}>{category.name}</option>)}</select></label>
        <label className="field"><span>Unit</span><select value={form.unit} onChange={(event) => set("unit", event.target.value)}>{["pcs", "set", "kg", "dozen"].map((unit) => <option key={unit}>{unit}</option>)}</select></label>
        <label className="field"><span>Short description</span><input maxLength={300} value={form.shortDescription || ""} onChange={(event) => set("shortDescription", event.target.value)}/></label>
      </div><label className="field"><span>Description</span><textarea maxLength={2000} value={form.description || ""} onChange={(event) => set("description", event.target.value)}/></label></section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>02</span><div><h3>Variants</h3><p>Stock and prices are managed separately for each SKU.</p></div><Button type="button" variant="secondary" disabled={form.variants.length >= 30} onClick={() => set("variants", [...form.variants, emptyVariant()])}><Plus size={14}/>Add variant</Button></div>
        <div className="product-editor-variants">{form.variants.map((variant, index) => <article className="product-editor-variant" key={`${variant.sku || "variant"}-${index}`}><div className="product-editor-variant-heading"><b>Variant {index + 1}</b>{form.variants.length > 1 && <Button type="button" variant="ghost" onClick={() => set("variants", form.variants.filter((_, variantIndex) => variantIndex !== index))}>Remove</Button>}</div><div className="form-grid">
          <label className="field"><span>SKU</span><input required maxLength={64} value={variant.sku} onChange={(event) => setVariant(index, "sku", event.target.value)}/></label>
          <label className="field"><span>Variant label</span><input required maxLength={120} placeholder="5 L, Silver" value={variant.label} onChange={(event) => setVariant(index, "label", event.target.value)}/></label>
          <label className="field"><span>Size</span><input maxLength={80} value={variant.attributes.size} onChange={(event) => setVariantAttribute(index, "size", event.target.value)}/></label>
          <label className="field"><span>Capacity</span><input maxLength={80} value={variant.attributes.capacity} onChange={(event) => setVariantAttribute(index, "capacity", event.target.value)}/></label>
          <label className="field"><span>Colour</span><input maxLength={80} value={variant.attributes.colour} onChange={(event) => setVariantAttribute(index, "colour", event.target.value)}/></label>
          <label className="field"><span>Finish</span><input maxLength={80} value={variant.attributes.finish} onChange={(event) => setVariantAttribute(index, "finish", event.target.value)}/></label>
          <label className="field"><span>Burners</span><input type="number" min="1" max="8" value={variant.attributes.burners} onChange={(event) => setVariantAttribute(index, "burners", event.target.value)}/></label>
          <label className="field"><span>Price (NPR)</span><input required type="number" min="0" step="0.01" value={variant.price} onChange={(event) => setVariant(index, "price", event.target.value)}/></label>
          <label className="field"><span>Cost price (NPR)</span><input type="number" min="0" step="0.01" value={variant.costPrice} onChange={(event) => setVariant(index, "costPrice", event.target.value)}/></label>
          <label className="field"><span>Stock</span><input required type="number" min="0" step="1" value={variant.stock} onChange={(event) => setVariant(index, "stock", event.target.value)}/></label>
          <label className="field"><span>Low-stock level</span><input type="number" min="0" step="1" value={variant.lowStockLevel} onChange={(event) => setVariant(index, "lowStockLevel", event.target.value)}/></label>
          <label className="field"><span>Barcode</span><input maxLength={80} value={variant.barcode} onChange={(event) => setVariant(index, "barcode", event.target.value)}/></label>
          <label className="field"><span>Variant image URL</span><input maxLength={500} value={variant.image} onChange={(event) => setVariant(index, "image", event.target.value)}/></label>
        </div></article>)}</div>
      </section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>03</span><div><h3>Pricing</h3><p>Set customer-facing prices and internal cost records.</p></div></div><div className="form-grid">
        <label className="field"><span>Base selling price (NPR)</span><input type="number" min="0" step="0.01" value={form.sellingPrice} onChange={(event) => set("sellingPrice", event.target.value)}/></label>
        <label className="field"><span>Base cost price (NPR)</span><input type="number" min="0" step="0.01" value={form.costPrice} onChange={(event) => set("costPrice", event.target.value)}/></label>
        <label className="field"><span>VAT note on price</span><select value={form.vatIncluded ? "included" : "excluded"} onChange={(event) => set("vatIncluded", event.target.value === "included")}><option value="included">VAT included in price</option><option value="excluded">VAT not included</option></select></label>
      </div></section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>04</span><div><h3>Inventory</h3><p>Choose availability and low-stock threshold.</p></div></div><div className="form-grid">
        <label className="field"><span>Low-stock alert level</span><input type="number" min="0" value={form.minStock} onChange={(event) => set("minStock", event.target.value)}/></label>
        <label className="field"><span>Availability</span><select value={form.availabilityStatus} onChange={(event) => set("availabilityStatus", event.target.value)}><option value="in-stock">In stock</option><option value="pre-order">Pre-order</option></select></label>
      </div></section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>05</span><div><h3>Specifications</h3><p>Provide practical details for utensil buyers.</p></div></div><div className="form-grid">
        {[
          ["material", "Material"], ["capacityLitres", "Capacity (litres)"], ["dimensionsCm", "Dimensions (cm)"],
          ["weightKg", "Weight (kg)"], ["thickness", "Thickness"], ["packContents", "Pack contents"], ["originCountry", "Origin country"],
        ].map(([key, label]) => <label className="field" key={key}><span>{label}</span><input type={["capacityLitres", "weightKg"].includes(key) ? "number" : "text"} min={["capacityLitres", "weightKg"].includes(key) ? 0 : undefined} step="0.01" maxLength={160} value={form.specs[key] ?? ""} onChange={(event) => setSpec(key, event.target.value)}/></label>)}
        <fieldset className="product-editor-compatibility"><legend>Cooktop compatibility</legend>{["gas", "induction"].map((kind) => <label key={kind}><input type="checkbox" checked={form.specs.compatibility.includes(kind)} onChange={(event) => setSpec("compatibility", event.target.checked ? [...form.specs.compatibility, kind] : form.specs.compatibility.filter((value) => value !== kind))}/>{kind}</label>)}</fieldset>
      </div><label className="field"><span>Highlights (one per line)</span><textarea maxLength={2000} value={highlightText} onChange={(event) => set("highlightsText", event.target.value)}/></label></section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>06</span><div><h3>Media</h3><p>Upload up to five images. The first image is the main product photo.</p></div></div><label className="field"><span>Product images ({form.images.length}/5)</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple disabled={uploading || form.images.length >= 5} onChange={(event) => { uploadImages(event.target.files); event.target.value = ""; }}/></label>{uploading && <p className="muted">Uploading images…</p>}{form.images.length > 0 && <div className="product-editor-media-grid">{form.images.map((image, index) => <div className="product-editor-media" key={`${image}-${index}`}><img src={image.startsWith("/") ? `${apiOrigin}${image}` : image} alt={`Product image ${index + 1}`}/><span>{index === 0 ? "Main image" : `Image ${index + 1}`}</span><Button type="button" variant="ghost" onClick={() => set("images", form.images.filter((_, imageIndex) => imageIndex !== index))}>Remove</Button></div>)}</div>}</section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>07</span><div><h3>Details</h3><p>Share care, warranty, returns and delivery information.</p></div></div><div className="form-grid">
        <label className="field"><span>Warranty (months)</span><input type="number" min="0" max="120" value={form.warrantyMonths} onChange={(event) => set("warrantyMonths", event.target.value)}/></label>
        <label className="field"><span>Care instructions</span><input maxLength={500} value={form.careInstructions || ""} onChange={(event) => set("careInstructions", event.target.value)}/></label>
        <label className="field"><span>Returns note</span><input maxLength={500} value={form.returnPolicyNote || ""} onChange={(event) => set("returnPolicyNote", event.target.value)}/></label>
        <label className="field"><span>Delivery note</span><input maxLength={500} value={form.deliveryNote || ""} onChange={(event) => set("deliveryNote", event.target.value)}/></label>
      </div></section>

      <section className="product-editor-section"><div className="product-editor-section-title"><span>08</span><div><h3>Visibility</h3><p>Control whether customers can find this product.</p></div></div><div className="form-grid">
        <label className="field"><span>Status</span><select value={form.status} onChange={(event) => set("status", event.target.value)}><option value="active">Active</option><option value="draft">Draft</option></select></label>
        <label className="field"><span>Tags (comma separated)</span><input maxLength={500} value={tagText} onChange={(event) => set("tagsText", event.target.value)}/></label>
      </div><div className="product-editor-flags"><label><input type="checkbox" checked={form.featured} onChange={(event) => set("featured", event.target.checked)}/>Featured</label><label><input type="checkbox" checked={form.isNew} onChange={(event) => set("isNew", event.target.checked)}/>New arrival</label></div></section>
      <div className="product-editor-actions"><Button type="button" variant="secondary" onClick={() => navigate("/admin/products")}>Cancel</Button><Button disabled={busy || uploading}>{busy ? "Saving product..." : editing ? "Save product" : "Create product"}</Button></div>
    </form>
  </>;
}

function InventoryPage() {
  const [summary, setSummary] = useState({}); const [movements, setMovements] = useState([]); const [products, setProducts] = useState([]); const [stockFilter, setStockFilter] = useState(""); const [loading, setLoading] = useState(true); const [form, setForm] = useState({ productId: "", variantId: "", type: "purchase", quantity: 1, reason: "restock", unitCost: "" }); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast();
  const load = () => Promise.all([api.get("/inventory"), api.get("/inventory/movements", { params: { limit: 50 } }), api.get("/products", { params: { limit: 100 } })]).then(([a, b, c]) => { setSummary(a.data?.summary || a.data?.data?.summary || a.data); setMovements(unwrap(b)); setProducts(unwrap(c)); }).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  async function update(e) { e.preventDefault(); setBusy(true); const payload = { ...form, quantity: Number(form.quantity) }; if (!payload.variantId) delete payload.variantId; if (form.type === "purchase" && form.unitCost !== "") payload.unitCost = Number(form.unitCost); else delete payload.unitCost; try { await api.post("/inventory/update-stock", payload); notify("Stock updated and movement recorded"); setForm({ ...form, quantity: 1, unitCost: "" }); load(); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  const selectedProduct = products.find((product) => String(idOf(product)) === String(form.productId));
  const selectedVariants = selectedProduct?.variants || [];
  const inventoryRows = products.flatMap((product) => product.variants?.length
    ? product.variants.map((variant) => ({ ...product, ...variant, productName: product.name, variantLabel: variant.label, variantSku: variant.sku, variantId: idOf(variant) }))
    : [product]);
  const visibleProducts = inventoryRows.filter((p) => { const stock = p.stock ?? p.quantity ?? 0; return stockFilter === "low-stock" ? stock > 0 && stock <= (p.lowStockLevel ?? p.minStock ?? 5) : stockFilter === "out-of-stock" ? stock <= 0 : stockFilter === "in-stock" ? stock > (p.lowStockLevel ?? p.minStock ?? 5) : true; });
  const reorderAlerts = summary.lowStockProducts || [];
  return <div className="inventory-page"><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Inventory</h2><div className="muted">See what is on hand, what needs restocking, and recent stock changes.</div></div></div><div className="stat-grid"><StatCard label="Product listings" value={summary.totalProducts ?? summary.total ?? products.length} note="Products in the catalogue" icon={Package}/><StatCard label="Above reorder point" value={summary.inStock ?? summary.inStockCount ?? "—"} note="Stock records with more than the minimum" icon={Check}/><StatCard label="Low-stock records" value={summary.lowStock ?? summary.lowStockCount ?? "—"} note="Positive stock at or below the minimum" icon={AlertTriangle}/><StatCard label="Out of stock" value={summary.outOfStock ?? summary.outOfStockCount ?? "—"} note="Stock records with no units available" icon={Boxes}/></div>
    {reorderAlerts.length > 0 && <section className="card panel reorder-alerts stock-alerts inventory-stock-alerts"><div className="panel-title"><h3><AlertTriangle size={16}/> Items to restock</h3><a className="stock-alert-action" href="#inventory-stock-update">Go to stock update ↓</a></div><p className="stock-alert-help">The quantity on hand has reached the reorder point. Use “Update stock” below to record a restock.</p><div className="stock-alert-list">{reorderAlerts.map((product, index) => <StockAlertItem key={`${idOf(product) || product.sku || product.name || "alert"}-${product.variantId || product.sku || index}`} product={product}/>)}</div></section>}
    <div className="grid-2"><section className="card panel" id="inventory-stock-update"><div className="panel-title"><h3>Update stock</h3></div><form onSubmit={update}><label className="field"><span>Product</span><select required value={form.productId} onChange={(e) => { const product = products.find((item) => String(idOf(item)) === e.target.value); setForm({ ...form, productId: e.target.value, variantId: idOf(product?.variants?.[0]) || "" }); }}><option value="">Select a product</option>{products.map((p) => <option value={idOf(p)} key={idOf(p)}>{p.name} · {p.sku || p.brand || ""}</option>)}</select></label>{selectedVariants.length > 0 && <label className="field"><span>Variant</span><select required value={form.variantId} onChange={(e) => setForm({ ...form, variantId: e.target.value })}>{selectedVariants.map((variant, index) => <option value={idOf(variant)} key={idOf(variant) || index}>{variant.label || variant.sku || `Variant ${index + 1}`} · {variant.sku}</option>)}</select></label>}<div className="form-grid"><label className="field"><span>Adjustment</span><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{["purchase", "remove", "set"].map((x) => <option key={x} value={x}>{x === "purchase" ? "Purchase / restock" : x[0].toUpperCase() + x.slice(1)}</option>)}</select></label><label className="field"><span>Quantity</span><input type="number" min="0" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })}/></label></div>{form.type === "purchase" && <label className="field"><span>Unit cost (NPR, optional)</span><input type="number" min="0" step="0.01" value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })}/></label>}<label className="field"><span>Reason</span><select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}><option value="restock">Restock</option><option value="adjustment">Adjustment</option><option value="damage">Damaged goods</option><option value="return">Return</option></select></label><label className="field"><span>Notes</span><input value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional details"/></label><Button disabled={busy || !products.length}>{busy ? "Updating..." : "Update stock"}</Button></form></section>
      <section className="card table-panel"><div className="panel panel-title"><h3>Recent movements</h3></div><DataTable loading={loading} rows={movements.slice(0, 8)} columns={[{ key: "product", label: "Product", render: (v, r) => val(v, "name") || r.productName || "Product" }, { key: "variantLabel", label: "Variant", render: (v, r) => v || val(r.variant, "label") || "Default" }, { key: "type", label: "Type" }, { key: "quantity", label: "Qty" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Date", render: (v) => v ? new Date(v).toLocaleDateString() : "—" }]}/></section></div>
    <section className="card table-panel inventory-stock-table" style={{ marginTop: 18 }}><div className="panel panel-title"><h3>Stock by product and variant</h3><span className="muted">{visibleProducts.length} stock records shown</span></div><label className="inventory-stock-filter"><span>Filter stock records</span><select className="select" value={stockFilter} onChange={(e) => setStockFilter(e.target.value)}><option value="">All stock statuses</option><option value="in-stock">Above reorder point</option><option value="low-stock">At or below reorder point</option><option value="out-of-stock">Out of stock</option></select></label><DataTable rows={visibleProducts} columns={[{ key: "name", label: "Product", render: (v) => <span className="inventory-product-name" title={v}>{v}</span> }, { key: "variantLabel", label: "Variant", render: (v) => v || "Default" }, { key: "sku", label: "SKU", render: (v, r) => r.variantSku || v }, { key: "brand", label: "Brand" }, { key: "stock", label: "On hand", render: (v, r) => v ?? r.quantity ?? 0 }, { key: "status", label: "Stock status", render: (_, r) => <StatusBadge value={(r.stock ?? r.quantity ?? 0) <= 0 ? "out of stock" : (r.stock ?? r.quantity) <= (r.lowStockLevel ?? r.minStock ?? 5) ? "low stock" : "in stock"}/> }]}/></section>
  </div>;
}

function OrdersPage({ customer = false }) {
  const endpoint = customer ? "/orders?mine=true" : "/orders";
  const [orders, setOrders] = useState([]); const [loading, setLoading] = useState(true); const [tab, setTab] = useState("all"); const [search, setSearch] = useState(""); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
  const load = () => { setLoading(true); api.get(endpoint, { params: { status: tab === "all" ? undefined : tab, search, limit: 100 } }).then((r) => setOrders(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, [tab, customer, search]);
  async function status(order, value) { try { await api.patch(`/orders/${idOf(order)}/status`, { status: value }); notify(`Order marked ${value}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  const states = ["all", "pending", "processing", "shipped", "delivered", "cancelled"];
  if (customer) return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <section className="customer-order-history">
      <header className="order-history-hero">
        <div className="order-history-hero-copy">
          <span className="store-eyebrow">YOUR ORDER HISTORY</span>
          <h1>Order history</h1>
          <p>Every order, delivery update, and invoice in one easy-to-find place.</p>
          <Link className="order-history-shop-link" to="/products">Browse products <ArrowRight size={16}/></Link>
        </div>
        <div className="order-history-hero-art" aria-hidden="true">
          <div className="order-history-orbit"/>
          <div className="order-history-glass-card">
            <span>ORDERS ON FILE</span>
            <strong>{loading ? "—" : String(orders.length).padStart(2, "0")}</strong>
            <small>Saved to your account</small>
            <ShoppingBag size={21}/>
          </div>
        </div>
      </header>
      <div className="order-history-stats">
        <article className="order-history-stat order-history-stat-primary">
          <span>Total orders</span><strong>{loading ? "—" : orders.length}</strong><small>In this view</small>
        </article>
        <article className="order-history-stat">
          <span>In progress</span><strong>{loading ? "—" : orders.filter((order) => ["pending", "processing", "shipped"].includes(order.status)).length}</strong><small>Being prepared or delivered</small>
        </article>
        <article className="order-history-stat">
          <span>Delivered</span><strong>{loading ? "—" : orders.filter((order) => order.status === "delivered").length}</strong><small>Completed orders</small>
        </article>
      </div>
      <div className="order-history-layout">
        <section className="order-history-panel">
          <div className="order-history-panel-heading">
            <div><span className="store-eyebrow">YOUR ORDERS</span><h2>All the details, at a glance.</h2></div>
            <span className="order-history-count">{loading ? "Loading" : `${orders.length} ${orders.length === 1 ? "order" : "orders"}`}</span>
          </div>
          <div className="order-history-filters" aria-label="Filter order history">
            {states.map((state) => <button key={state} type="button" onClick={() => setTab(state)} className={tab === state ? "active" : ""} aria-pressed={tab === state}>{state === "all" ? "All orders" : state}</button>)}
          </div>
          {loading ? <div className="order-history-loading"><Spinner/></div> : orders.length ? <div className="order-history-list">
            {orders.map((order) => {
              const orderId = idOf(order);
              const itemCount = (order.items || []).reduce((total, item) => total + Number(item.quantity || 0), 0);
              return <Link key={orderId} to={`/my-orders/${orderId}`} className="order-history-record">
                <span className="order-history-record-icon"><Package size={19}/></span>
                <span className="order-history-record-info"><small>ORDER NUMBER</small><strong>{order.orderNumber || `#${String(orderId).slice(-7)}`}</strong><span>{itemCount} {itemCount === 1 ? "item" : "items"}</span></span>
                <span className="order-history-record-date"><small>PLACED</small><strong>{order.createdAt ? new Date(order.createdAt).toLocaleDateString("en-NP", { day: "numeric", month: "short", year: "numeric" }) : "—"}</strong></span>
                <span className="order-history-record-total"><small>ORDER TOTAL</small><strong>{money(order.total ?? order.totalAmount)}</strong></span>
                <span className="order-history-record-action"><StatusBadge value={order.status}/><span>Details <ArrowRight size={14}/></span></span>
              </Link>;
            })}
          </div> : <div className="order-history-empty"><EmptyState title="No orders yet" text="Your orders will appear here after you check out."/><Link to="/products">Explore kitchenware <ArrowRight size={15}/></Link></div>}
        </section>
        <aside className="order-history-aside">
          <section className="order-history-help">
            <span className="order-history-help-icon"><Truck size={20}/></span>
            <span className="store-eyebrow">HERE TO HELP</span>
            <h2>Need a hand with an order?</h2>
            <p>Our Pokhara team can help with delivery updates, invoices, or returns.</p>
            <Link to="/account?tab=messages">Message our team <ArrowRight size={15}/></Link>
          </section>
          <div className="order-history-note"><Check size={16}/><span>Your order details are private to your account.</span></div>
        </aside>
      </div>
    </section>
  </>;
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>{customer ? "Order history" : "Orders"}</h2><div className="muted">{customer ? "View order status, payment, and delivery." : "Manage customer orders."}</div></div>{!customer && <Link to="/admin/orders/new"><Button><Plus size={15}/>Create order</Button></Link>}</div>
    <div className="stat-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}><StatCard label="Total orders" value={orders.length}/><StatCard label="Processing" value={orders.filter((o) => ["pending", "processing"].includes(o.status)).length}/><StatCard label="Delivered" value={orders.filter((o) => o.status === "delivered").length}/></div>
    <section className="card panel table-panel"><div className="tabs">{states.map((s) => <button key={s} onClick={() => setTab(s)} className={`tab ${tab === s ? "active" : ""}`}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div>{!customer && <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search order or customer..."/></div>}
      <DataTable loading={loading} rows={orders} onRowClick={(r) => navigate(`${customer ? "/my-orders" : "/admin/orders"}/${idOf(r)}`)} columns={[{ key: "orderNumber", label: "Order ID", render: (v, r) => v || `#${String(idOf(r)).slice(-7)}` }, { key: "items", label: "Items", render: (_, r) => (r.items || []).map((item) => `${item.name || val(item.product, "name") || "Product"}${variantName(item) ? ` · ${variantName(item)}` : ""}`).join(", ") || "—" }, { key: "customer", label: "Customer", render: (v, r) => val(v, "name") || r.customerName || "—" }, { key: "createdAt", label: "Date", render: (v) => v ? new Date(v).toLocaleDateString() : "—" }, { key: "total", label: "Amount", render: (v, r) => money(v ?? r.totalAmount) }, { key: "paymentStatus", label: "Payment", render: (v, r) => <StatusBadge value={v || r.payment?.status || "pending"}/> }, { key: "status", label: "Status", render: (v) => <StatusBadge value={v}/> }, { key: "actions", label: "", render: (_, r) => !customer ? <select className="select" value={r.status} onClick={(e) => e.stopPropagation()} onChange={(e) => { e.stopPropagation(); status(r, e.target.value); }}><option value={r.status}>{r.status}</option>{["processing", "shipped", "delivered", "cancelled"].filter((s) => s !== r.status).map((s) => <option value={s} key={s}>{s}</option>)}</select> : <span className="muted">Details →</span> }]}/>
    </section>
  </>;
}

async function openInvoice(id, notify) {
  const printWindow = window.open("about:blank", "_blank");
  if (!printWindow) return notify("Allow pop-ups to open the printable invoice", "error");
  try {
    const r = await api.get(`/orders/${id}/invoice`, { responseType: "blob" });
    const url = URL.createObjectURL(r.data);
    printWindow.location.href = url;
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    printWindow.close();
    notify(messageOf(e), "error");
  }
}

function OrderDetail() {
  const { id } = useParams(); const [order, setOrder] = useState(null); const [loading, setLoading] = useState(true); const { toast, notify, dismiss } = useToast(); const { user } = useAuth();
  const load = () => api.get(`/orders/${id}`).then((r) => setOrder(r.data?.data || r.data?.order || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false));
  useEffect(() => { load(); }, [id]);
  async function mark(status) { try { await api.patch(`/orders/${id}/status`, { status }); notify(`Order marked ${status}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  async function retryPayment() { try { await api.post(`/payments/${id}`, { method: "online" }); notify("Payment confirmed"); load(); } catch (e) { notify(messageOf(e), "error"); } }
  function invoice() { return openInvoice(id, notify); }
  if (loading) return <Spinner/>; if (!order) return <EmptyState title="Order not found"/>;
  const items = order.items || [];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to={user?.role === "customer" ? "/my-orders" : "/admin/orders"} className="muted" style={{ textDecoration: "none" }}>← Back to orders</Link><h2 style={{ marginTop: 10 }}>Order {order.orderNumber || `#${String(id).slice(-7)}`}</h2></div><Button variant="secondary" onClick={invoice}><Printer size={15}/>Invoice</Button></div>
    <div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Order items</h3><StatusBadge value={order.status}/></div><DataTable rows={items} columns={[{ key: "name", label: "Product", render: (v, r) => <span>{v || r.productName || val(r.product, "name") || "Product"}{(variantName(r) || r.variantSku) && <small className="order-variant-label">{variantName(r) || r.variantSku}</small>}</span> }, { key: "quantity", label: "Quantity" }, { key: "unitPrice", label: "Unit price", render: (v) => money(v) }, { key: "lineTotal", label: "Total", render: (v, r) => money(v ?? (r.quantity * r.unitPrice)) }]}/><div style={{ textAlign: "right", padding: 16, fontWeight: 800 }}>Grand total: {money(order.total ?? order.totalAmount)}</div></section>
      <section className="card panel"><div className="panel-title"><h3>Order information</h3></div><div className="detail-row"><span>Customer</span><b>{val(order.customer, "name") || order.customerName || "—"}</b></div><div className="detail-row"><span>Order status</span><StatusBadge value={order.status}/></div><div className="detail-row"><span>Payment</span><StatusBadge value={val(order.payment, "status") || order.paymentStatus}/></div><div className="detail-row"><span>Payment method</span><span>{val(order.payment, "method") || order.paymentMethod || "—"}</span></div><div className="detail-row"><span>Delivery address</span><span>{order.shippingAddress || val(order.delivery, "address") || "Pokhara, Nepal"}</span></div><div style={{ display: "flex", gap: 7, marginTop: 18 }}>{isAdmin(user) && <>{order.status === "pending" && <Button onClick={() => mark("processing")}>Start processing</Button>}{order.status === "processing" && <Button onClick={() => mark("shipped")}><Truck size={15}/>Mark shipped</Button>}{order.status === "shipped" && <Button onClick={() => mark("delivered")}><Check size={15}/>Mark delivered</Button>}{!["delivered", "cancelled"].includes(order.status) && <Button variant="danger" onClick={() => mark("cancelled")}>Cancel</Button>}</>}{user?.role === "customer" && (val(order.payment, "status") || order.paymentStatus) !== "paid" && (val(order.payment, "method") || order.paymentMethod) === "online" && <Button onClick={retryPayment}><CreditCard size={15}/>Retry online payment</Button>}</div></section></div>
  </>;
}

function CreateOrder() {
  const [products, setProducts] = useState([]); const [customers, setCustomers] = useState([]); const [customerId, setCustomerId] = useState(""); const [productId, setProductId] = useState(""); const [variantId, setVariantId] = useState(""); const [qty, setQty] = useState(1); const [cart, setCart] = useState([]); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(""); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
  async function loadOptions() {
    setLoading(true);
    setLoadError("");
    try {
      const [productResult, customerResult] = await Promise.all([api.get("/products", { params: { limit: 100 } }), api.get("/customers", { params: { limit: 100 } })]);
      setProducts(unwrap(productResult));
      setCustomers(unwrap(customerResult));
    } catch (error) {
      const message = messageOf(error);
      setLoadError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { loadOptions(); }, []);
  const selectedProduct = products.find((product) => String(idOf(product)) === String(productId));
  const selectedVariant = selectedProduct?.variants?.find((variant) => String(idOf(variant)) === String(variantId)) || selectedProduct?.variants?.[0];
  function add() { const p = selectedProduct; if (!p) return; if (qty < 1 || qty > 50) return notify("Choose a quantity between 1 and 50", "error"); const variant = selectedVariant; const variantId = idOf(variant); const existing = cart.find((item) => item.productId === idOf(p) && item.variantId === variantId); if (existing && existing.quantity + qty > 50) return notify("You can add up to 50 of this product variant", "error"); const variantLabel = variantName({ variantLabel: variant?.label, variantAttributes: variant?.attributes }); setCart((current) => { const match = current.find((item) => item.productId === idOf(p) && item.variantId === variantId); return match ? current.map((item) => item === match ? { ...item, quantity: item.quantity + Number(qty) } : item) : [...current, { productId: idOf(p), variantId, name: p.name, variantLabel, quantity: Number(qty), price: variant?.price ?? p.sellingPrice }]; }); }
  async function submit() { if (!customerId || !cart.length) return notify("Choose a customer and add at least one product", "error"); setBusy(true); try { const r = await api.post("/orders", { customer: customerId, customerId, items: cart.map(({ productId: pid, variantId: vid, quantity }) => ({ product: pid, ...(vid ? { variantId: vid } : {}), quantity })), paymentMethod: "cod" }); notify("Order created"); navigate(`/admin/orders/${idOf(r.data.order || r.data.data || r.data)}`); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  const total = cart.reduce((sum, row) => sum + row.quantity * row.price, 0);
  if (loading) return <><Toast toast={toast} dismiss={dismiss}/><Spinner label="Loading customers and products..."/></>;
  if (loadError) return <><Toast toast={toast} dismiss={dismiss}/><section className="card panel"><EmptyState title="Order options could not be loaded" text={loadError}/><Button onClick={loadOptions}>Try again</Button></section></>;
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to="/admin/orders" className="muted" style={{ textDecoration: "none" }}>← Orders</Link><h2 style={{ marginTop: 10 }}>Create order</h2></div></div><div className="grid-2"><section className="card panel"><label className="field"><span>Customer</span><select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Select customer</option>{customers.map((c) => <option key={idOf(c)} value={idOf(c)}>{c.name} · {c.phone}</option>)}</select></label><div className="form-grid"><label className="field"><span>Product</span><select value={productId} onChange={(e) => { const product = products.find((row) => String(idOf(row)) === e.target.value); setProductId(e.target.value); setVariantId(idOf(product?.variants?.[0]) || ""); }}><option value="">Select product</option>{products.map((p) => <option key={idOf(p)} value={idOf(p)}>{p.name}</option>)}</select></label><label className="field"><span>Quantity</span><input type="number" min="1" max="50" value={qty} onChange={(e) => setQty(Number(e.target.value))}/></label></div>{selectedProduct?.variants?.length > 0 && <label className="field"><span>Variant</span><select value={variantId || idOf(selectedVariant)} onChange={(e) => setVariantId(e.target.value)}>{selectedProduct.variants.map((variant, index) => <option value={idOf(variant)} key={idOf(variant) || index}>{variant.label || variant.sku || `Variant ${index + 1}`} · {variant.sku} · {money(variant.price)}</option>)}</select></label>}<Button variant="secondary" onClick={add}><Plus size={15}/>Add item</Button></section><section className="card panel"><div className="panel-title"><h3>Order summary</h3></div>{cart.length ? cart.map((row, i) => <div className="detail-row" key={i}><span>{row.name}{row.variantLabel ? ` · ${row.variantLabel}` : ""} × {row.quantity}</span><b>{money(row.price * row.quantity)}</b></div>) : <EmptyState title="Your order is empty" text="Choose products and add them to the order."/>}<div style={{ display: "flex", justifyContent: "space-between", padding: "16px 0", fontWeight: 800 }}>Total <span>{money(total)}</span></div><Button disabled={busy || !cart.length} onClick={submit}>{busy ? "Creating..." : "Create order · COD"}</Button></section></div></>;
}

function CustomerShop() {
  const [products, setProducts] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(""); const [brand, setBrand] = useState(""); const [selected, setSelected] = useState(null); const [compareIds, setCompareIds] = useState([]); const { toast, notify, dismiss } = useToast(); const [cart, setCart] = useState(() => { try { return JSON.parse(localStorage.getItem("ims-cart") || "[]"); } catch { return []; } });
  useEffect(() => { api.get("/products", { params: { search, brand: brand || undefined, limit: 100 } }).then((r) => setProducts(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, [brand]);
  function add(product, quantity = 1) { if (quantity < 1 || quantity > 50) return notify("Choose a quantity between 1 and 50", "error"); if ((product.stock ?? 0) < quantity && product.availabilityStatus !== "pre-order") return notify("Not enough stock available", "error"); const updated = [...cart]; const existing = updated.find((item) => String(item.productId || idOf(item)) === String(idOf(product)) && String(item.variantId || "") === String(product.variantId || "")); if (existing) { if (existing.quantity + quantity > 50) return notify("You can add up to 50 of this product variant", "error"); existing.quantity += Number(quantity); } else updated.push({ ...product, price: productPrice(product), productId: idOf(product), quantity: Number(quantity) }); setCart(updated); localStorage.setItem("ims-cart", JSON.stringify(updated)); notify("Added to cart"); setSelected(null); }
  function toggleCompare(product) { const id = idOf(product); setCompareIds((current) => { if (current.includes(id)) return current.filter((value) => value !== id); if (current.length >= 3) { notify("Compare up to three products at a time", "error"); return current; } return [...current, id]; }); }
  const filtered = products.filter((p) => `${p.name} ${p.sku} ${p.brand}`.toLowerCase().includes(search.toLowerCase()));
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Shop kitchenware</h2><div className="muted">Browse NK Gold and Action Flame products, priced in NPR.</div></div><Link to="/cart"><Button variant="secondary"><ShoppingCart size={15}/>Cart ({cart.reduce((n, p) => n + p.quantity, 0)})</Button></Link></div><div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search products..."/><select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select></div>
    {loading ? <Spinner/> : filtered.length ? <div className="product-grid">{filtered.map((p) => <article className="card product-card" key={idOf(p)}><button className="product-image" onClick={() => setSelected(p)} style={{ width: "100%", border: 0 }}>{productImage(p) ? <img src={productImage(p)} alt={p.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Flame size={38}/>}</button><div className="product-meta">{p.brand || "Kitchenware"} · {val(p.category, "name") || p.category || "General"}</div><h3>{p.name}</h3><div style={{ marginTop: 6 }}><StatusBadge value={p.availabilityStatus === "pre-order" ? "pre-order" : (p.stock ?? 0) > 0 ? "in stock" : "out of stock"}/></div><div className="product-card-bottom"><strong>{money(productPrice(p))}</strong><Button onClick={() => add(p, 1)} disabled={(p.stock ?? 0) < 1 && p.availabilityStatus !== "pre-order"}><Plus size={14}/>Add</Button></div><Button variant="ghost" style={{ width: "100%", marginTop: 6 }} onClick={() => toggleCompare(p)}><GitCompareArrows size={14}/>{compareIds.includes(idOf(p)) ? "Remove from compare" : "Compare"}</Button></article>)}</div> : <EmptyState title="No products found" text="Try another search or brand filter."/>}
    <ComparePanel products={compareIds.map((id) => products.find((p) => idOf(p) === id)).filter(Boolean)} onRemove={(id) => setCompareIds((current) => current.filter((value) => value !== id))}/>
    {selected && <ProductDetailModal product={selected} onClose={() => setSelected(null)} onAdd={add}/>}
  </>;
}
function ProductDetailModal({ product, onClose, onAdd }) { const [quantity, setQuantity] = useState(1); return <Modal title="Product details" onClose={onClose}><div className="product-image" style={{ height: 190 }}>{productImage(product) ? <img src={productImage(product)} alt={product.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Package size={44}/>}</div><h2 style={{ fontSize: 20 }}>{product.name}</h2><div className="muted">{product.brand} · SKU {product.sku || "—"}</div><p style={{ marginTop: 14, fontSize: 13, color: "#697180" }}>{product.description || "Quality kitchenware from NK Gupta Stores, Pokhara."}</p><div className="detail-row"><span>Price</span><b>{money(productPrice(product))}</b></div><div className="detail-row"><span>Availability</span><StatusBadge value={product.availabilityStatus === "pre-order" ? "pre-order" : (product.stock ?? 0) > 0 ? "in stock" : "out of stock"}/></div><div className="detail-row"><span>Available stock</span><span>{product.stock ?? 0}</span></div><label className="field" style={{ marginTop: 14 }}><span>Quantity (1–50)</span><input type="number" min="1" max="50" value={quantity} onChange={(e) => setQuantity(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}/></label><Button onClick={() => onAdd(product, quantity)} disabled={(product.stock ?? 0) < quantity && product.availabilityStatus !== "pre-order"}><ShoppingCart size={15}/>Add to cart</Button></Modal>; }

function CartPage() {
  const [cart, setCart] = useState(() => cartItems()); const [paymentMethod, setPaymentMethod] = useState("cod"); const [address, setAddress] = useState({ province: "", district: "", city: "", ward: "", landmark: "", country: "Nepal" }); const [checkoutStep, setCheckoutStep] = useState(1); const [deliveryAttempted, setDeliveryAttempted] = useState(false); const [busy, setBusy] = useState(false); const [checkoutError, setCheckoutError] = useState(""); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate(); const { user } = useAuth();
  const checkoutPageRef = useRef(null);
  const [removeIndex, setRemoveIndex] = useState(null);
  const previousCheckoutStepRef = useRef(checkoutStep);
  useLayoutEffect(() => {
    if (previousCheckoutStepRef.current === checkoutStep) return undefined;
    previousCheckoutStepRef.current = checkoutStep;
    if (!checkoutPageRef.current) return undefined;
    const checkoutPage = checkoutPageRef.current;
    const marginTop = Number.parseFloat(window.getComputedStyle(checkoutPage).scrollMarginTop) || 0;
    const target = window.scrollY + checkoutPage.getBoundingClientRect().top - marginTop;
    return scrollToPosition(target);
  }, [checkoutStep]);
  const selectedProvince = NEPAL_PROVINCES.find(({ value }) => value === address.province);
  const districtOptions = selectedProvince ? getDistricts(selectedProvince.id) : [];
  const selectedDistrict = districtOptions.find(({ nameEn }) => nameEn === address.district);
  const municipalityOptions = selectedDistrict ? getLocalLevels(selectedDistrict.id) : [];
  const selectedMunicipality = municipalityOptions.find(({ nameEn }) => nameEn === address.city);
  const wardOptions = selectedMunicipality
    ? Array.from({ length: selectedMunicipality.wardCount }, (_, index) => index + 1)
    : [];
  const total = cart.reduce((sum, p) => sum + productPrice(p) * p.quantity, 0);
  const itemCount = cart.reduce((sum, p) => sum + Number(p.quantity || 0), 0);
  const formattedAddress = [address.province, address.district, address.city, address.ward && `Ward ${address.ward}`, address.landmark]
    .filter(Boolean)
    .join(", ");
  useEffect(() => {
    if (user?.role !== "customer" || address.province || address.district || address.city || address.ward || address.landmark) return undefined;
    let active = true;
    api.get("/account/addresses").then(({ data }) => {
      if (!active) return;
      const saved = data?.data || [];
      const preferred = saved.find((entry) => entry.isDefault) || saved[0];
      const savedProvince = preferred?.province || user.province;
      const province = NEPAL_PROVINCES.find(({ value }) => normalizeProvinceName(value) === normalizeProvinceName(savedProvince))?.value || "";
      const provinceOption = NEPAL_PROVINCES.find(({ value }) => value === province);
      const district = provinceOption
        ? getDistricts(provinceOption.id).find(({ nameEn }) => nameEn.toLowerCase() === String(preferred?.district || "").trim().toLowerCase())?.nameEn || ""
        : "";
      const districtOption = provinceOption ? getDistricts(provinceOption.id).find(({ nameEn }) => nameEn === district) : undefined;
      const localLevel = districtOption
        ? getLocalLevels(districtOption.id).find(({ nameEn }) => nameEn.toLowerCase() === String(preferred?.city || user.city || "").trim().toLowerCase())
        : undefined;
      const savedWard = String(preferred?.ward || "").replace(/^ward\s*/i, "");
      const wardNumber = Number(savedWard);
      setAddress({
        province,
        district,
        city: localLevel?.nameEn || "",
        ward: localLevel && Number.isInteger(wardNumber) && wardNumber >= 1 && wardNumber <= localLevel.wardCount ? String(wardNumber) : "",
        landmark: preferred?.landmark || preferred?.street || user.address || "",
        country: preferred?.country || "Nepal",
      });
    }).catch((error) => {
      if (!active) return;
      setCheckoutError(`Saved addresses could not be loaded: ${messageOf(error)}. Enter your delivery details manually.`);
      setAddress((current) => ({
        ...current,
        landmark: current.landmark || user.address || "",
        province: current.province || NEPAL_PROVINCES.find(({ value }) => normalizeProvinceName(value) === normalizeProvinceName(user.province))?.value || "",
      }));
    });
    return () => { active = false; };
  }, [user?.role, user?.address, user?.city, user?.province, address.province, address.district, address.city, address.ward, address.landmark]);
  useEffect(() => {
    if (!cart.length) return;
    let active = true;
    const productIds = [...new Set(cart.map((item) => item.productId || idOf(item)))];
    Promise.allSettled(productIds.map((productId) => api.get(`/public/products/${productId}`).then(({ data }) => data.data || data)))
      .then((results) => {
        if (!active) return;
        const byId = new Map();
        const unavailableIds = new Set();
        results.forEach((result, index) => {
          const productId = String(productIds[index]);
          if (result.status === "fulfilled") {
            const product = result.value;
            byId.set(String(product.id || idOf(product)), product);
          } else if (result.reason?.response?.status === 404) {
            unavailableIds.add(productId);
          }
        });
        const updated = cartItems().map((item) => {
          const itemProductId = String(item.productId || idOf(item));
          if (unavailableIds.has(itemProductId)) return { ...item, stockLabel: "out of stock", availabilityStatus: "in-stock" };
          const product = byId.get(itemProductId);
          if (!product) return item;
          const variant = product.variants?.find((row) => String(row.id || row._id) === String(item.variantId));
          const price = variant?.price ?? product.sellingPrice;
          return {
            ...item, ...product, productId: product.id || item.productId,
            variantId: item.variantId || variant?.id || variant?._id,
            variantLabel: variant?.label || item.variantLabel,
            variantAttributes: variant?.attributes || item.variantAttributes,
            stockLabel: variant?.stockLabel || product.stockLabel,
            price, sellingPrice: price,
          };
        });
        setCart(updated);
        localStorage.setItem("ims-cart", JSON.stringify(updated));
        if (unavailableIds.size) notify("One or more items in your cart are no longer available", "error");
      });
    return () => { active = false; };
  }, []);
  function persist(next) { setCart(next); saveCart(next); setCheckoutError(""); }
  function removeCartItem() {
    if (removeIndex === null) return;
    persist(cart.filter((_, index) => index !== removeIndex));
    setRemoveIndex(null);
  }
  function getCartBlockers() {
    const blockers = [];
    if (!cart.length) blockers.push("Your cart is empty. Add an item before continuing.");
    const invalidItem = cart.find((item) => !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 50
      || (item.stockLabel === "out of stock" && item.availabilityStatus !== "pre-order"));
    if (invalidItem) blockers.push(`${invalidItem.name}: check its quantity or availability before ordering.`);
    const quantities = new Map();
    for (const item of cart) {
      const key = `${item.productId || idOf(item)}:${item.variantId || "default"}`;
      quantities.set(key, (quantities.get(key) || 0) + Number(item.quantity || 0));
    }
    if (Array.from(quantities.values()).some((quantity) => quantity > 50)) {
      blockers.push("The combined quantity for a product variant cannot exceed 50.");
    }
    return blockers;
  }
  function getDeliveryBlockers() {
    const blockers = [];
    if (!selectedProvince) blockers.push("Select your province.");
    if (!selectedDistrict) blockers.push("Select a district in your province.");
    if (!selectedMunicipality) blockers.push("Select a city or municipality in your district.");
    const wardNumber = Number(address.ward);
    if (!String(address.ward || "").trim()) blockers.push("Select your ward number.");
    else if (!selectedMunicipality || !Number.isInteger(wardNumber) || wardNumber < 1 || wardNumber > selectedMunicipality.wardCount) blockers.push("Select a valid ward for the selected municipality.");
    return blockers;
  }
  const deliveryFieldErrors = {
    province: deliveryAttempted && !selectedProvince ? "Select a province." : "",
    district: deliveryAttempted && selectedProvince && !selectedDistrict ? "Select a district." : "",
    city: deliveryAttempted && selectedDistrict && !selectedMunicipality ? "Select a city or municipality." : "",
    ward: deliveryAttempted && selectedMunicipality && !String(address.ward || "").trim()
      ? "Select a ward number."
      : deliveryAttempted && selectedMunicipality
        && (!Number.isInteger(Number(address.ward)) || Number(address.ward) < 1 || Number(address.ward) > selectedMunicipality.wardCount)
        ? "Select a valid ward for this municipality."
        : "",
  };
  function getCheckoutBlockers() {
    const blockers = getCartBlockers();
    if (!user) blockers.push("Sign in to your customer account before placing an order.");
    if (user) blockers.push(...getDeliveryBlockers());
    return blockers;
  }
  function canNavigateToCheckoutStep(step) {
    if (step <= checkoutStep) return true;
    if (step > checkoutStep + 1) return false;
    if (step === 2) return getCartBlockers().length === 0;
    if (!user || getDeliveryBlockers().length) return false;
    return step === 3 || (step === 4 && Boolean(paymentMethod));
  }
  function navigateCheckoutStep(step) {
    if (step > checkoutStep && !canNavigateToCheckoutStep(step)) {
      setCheckoutError(checkoutStep === 1
        ? "Add an available item to your cart before continuing."
        : !user ? "Sign in before continuing to payment."
          : "Complete the required delivery details before continuing.");
      return;
    }
    setCheckoutError("");
    setCheckoutStep(step);
  }
  function continueCheckout() {
    if (checkoutStep === 1 && getCartBlockers().length) {
      setCheckoutError("Add an available item to your cart before continuing.");
      return;
    }
    if (checkoutStep === 2 && !user) {
      navigate("/login", { state: { from: "/cart" } });
      return;
    }
    if (checkoutStep === 2 && getDeliveryBlockers().length) {
      setDeliveryAttempted(true);
      setCheckoutError("");
      return;
    }
    navigateCheckoutStep(checkoutStep + 1);
  }
  const checkoutBlockers = getCheckoutBlockers();
  async function checkout() {
    if (!user) return navigate("/login", { state: { from: "/cart" } });
    const blockers = getCheckoutBlockers();
    if (blockers.length) {
      if (getDeliveryBlockers().length) {
        setCheckoutStep(2);
        setDeliveryAttempted(true);
        setCheckoutError("");
      } else {
        setCheckoutError(blockers[0]);
      }
      return;
    }
    setCheckoutError("");
    setBusy(true);
    try {
      const response = await api.post("/orders", {
        items: cart.map((item) => ({
          product: item.productId || idOf(item),
          variantId: item.variantId || undefined,
          quantity: item.quantity,
        })),
        paymentMethod,
        shippingAddress: address,
      });
      const order = response.data?.order || response.data?.data || response.data;
      persist([]);
      let paymentError = "";
      if (paymentMethod === "online") {
        try {
          await api.post(`/payments/${idOf(order)}`, { method: "online" });
        } catch (error) {
          paymentError = messageOf(error);
        }
      }
      navigate(`/my-orders/${idOf(order)}`, {
        state: { orderConfirmation: true, ...(paymentError ? { paymentError } : {}) },
      });
    } catch (error) {
      setCheckoutError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div ref={checkoutPageRef} className="store-checkout-page">
      {checkoutStep === 1 && <header className="store-checkout-heading">
        <div>
          <span className="store-eyebrow">YOUR ORDER</span>
          <h1>Your cart</h1>
          <p>Review your kitchenware and delivery details before placing your order.</p>
        </div>
        <div className="store-checkout-count">
          <span className="store-checkout-count-icon"><ShoppingBag size={19}/></span>
          <span><b>{itemCount}</b><small>{itemCount === 1 ? "item in cart" : "items in cart"}</small></span>
        </div>
      </header>}

      <ProgressSteps
        currentStep={checkoutStep}
        steps={CHECKOUT_STEPS}
        heading="Checkout"
        ariaLabel="Checkout steps"
        className="store-checkout-progress"
        onStepSelect={navigateCheckoutStep}
        canNavigateToStep={canNavigateToCheckoutStep}
      />

      <div className={`store-checkout-grid ${checkoutStep === 1 ? "is-cart-step" : "is-checkout-step"}`}>
        {checkoutStep === 1 && <section className="store-cart-panel">
          <div className="store-cart-panel-heading">
            <div><span className="store-checkout-step">01</span><div><h2>Items in your cart</h2><p>Adjust quantities or remove items below.</p></div></div>
            <Link to="/products">Continue shopping <ArrowUpRight size={15}/></Link>
          </div>
          {cart.length ? <div className="store-cart-items">
            {cart.map((p, i) => <article className="store-cart-item" key={`${p.productId}-${i}`} onClick={(event) => {
              if (event.target.closest("a, .store-cart-item-controls")) return;
              navigate(`/products/${p.productId || idOf(p)}`);
            }}>
              <Link to={`/products/${p.productId || idOf(p)}`} className="store-cart-item-product" aria-label={`View ${p.name} product details`}>
                <div className="store-cart-item-image">
                  {productImage(p) ? <img src={productImage(p)} alt={p.name}/> : <Package size={28}/>}
                </div>
                <div className="store-cart-item-info">
                  <span className="store-cart-brand">{p.brand || "NK Gupta Stores"}</span>
                  <h3>{p.name}</h3>
                  {variantName(p) && <small className="store-cart-variant">{variantName(p)}</small>}
                  <p>{money(p.price ?? p.sellingPrice)} each</p>
                  <StatusBadge value={p.availabilityStatus === "pre-order" ? "pre-order" : p.stockLabel || (Number(p.stock || 0) > 0 ? "in stock" : "out of stock")}/>
                </div>
              </Link>
              <div className="store-cart-item-controls">
                <label><span>Qty</span><input aria-label={`Quantity for ${p.name}`} className="select" type="number" min="1" max="50" value={p.quantity} onChange={(e) => { const quantity = Number(e.target.value); if (quantity < 1 || quantity > 50) return notify("Choose a quantity between 1 and 50", "error"); const next = [...cart]; next[i].quantity = quantity; persist(next); }}/></label>
                <Link to={`/products/${p.productId || idOf(p)}`} className="store-cart-item-total-link" aria-label={`View ${p.name} product details`}>{money(productPrice(p) * p.quantity)}</Link>
                <button className="store-cart-remove" type="button" aria-label={`Remove ${p.name} from cart`} onClick={() => setRemoveIndex(i)}><X size={15}/></button>
              </div>
            </article>)}
          </div> : <div className="store-cart-empty">
            <span><ShoppingBag size={27}/></span>
            <h3>Your cart is ready for something good.</h3>
            <p>Explore genuine everyday cookware and kitchen essentials from NK Gold and Action Flame.</p>
            <Link to="/products">Browse all products <ArrowUpRight size={15}/></Link>
          </div>}
          <div className="store-cart-assurances">
            <div><Truck size={17}/><span><b>Delivery arranged by our team</b><small>Details confirmed after checkout</small></span></div>
            <div><CreditCard size={17}/><span><b>Cash on delivery available</b><small>Pay when your order arrives</small></span></div>
            <div><Package size={17}/><span><b>Right-size your order</b><small>Order from one item to a maximum of 50 per product</small></span></div>
          </div>
          {checkoutError && <div className="store-checkout-error" role="alert">{checkoutError}</div>}
          <div className="store-checkout-navigation">
            <Button className="store-checkout-submit" onClick={continueCheckout}>Continue to delivery address <ArrowRight size={16}/></Button>
          </div>
        </section>}

        {checkoutStep > 1 && <section className="store-checkout-panel">
          <div className="store-checkout-panel-heading">
            <span className="store-checkout-step">{String(checkoutStep).padStart(2, "0")}</span>
            <div><span className="store-eyebrow">STEP {checkoutStep} OF {CHECKOUT_STEPS.length}</span><h2>{CHECKOUT_STEPS[checkoutStep - 1]}</h2></div>
          </div>
          {user && checkoutStep === 2 ? <>
            <label className="store-checkout-field"><span>Province <b className="store-required-mark" aria-hidden="true">*</b></span><select value={address.province} onChange={(e) => { setAddress({ ...address, province: e.target.value, district: "", city: "", ward: "", landmark: "" }); setCheckoutError(""); }} autoComplete="address-level1" aria-invalid={Boolean(deliveryFieldErrors.province)} aria-describedby={deliveryFieldErrors.province ? "delivery-province-error" : undefined} required><option value="">Select province</option>{NEPAL_PROVINCES.map((province) => <option key={province.id} value={province.value}>{province.label}</option>)}</select>{deliveryFieldErrors.province && <small className="store-checkout-field-error" id="delivery-province-error" role="alert">{deliveryFieldErrors.province}</small>}</label>
            <label className="store-checkout-field"><span>District <b className="store-required-mark" aria-hidden="true">*</b></span><select value={address.district} onChange={(e) => { setAddress({ ...address, district: e.target.value, city: "", ward: "", landmark: "" }); setCheckoutError(""); }} disabled={!selectedProvince} aria-invalid={Boolean(deliveryFieldErrors.district)} aria-describedby={deliveryFieldErrors.district ? "delivery-district-error" : undefined} required><option value="">Select district</option>{districtOptions.map((district) => <option key={district.id} value={district.nameEn}>{district.nameEn}</option>)}</select>{deliveryFieldErrors.district && <small className="store-checkout-field-error" id="delivery-district-error" role="alert">{deliveryFieldErrors.district}</small>}</label>
            <label className="store-checkout-field"><span>City / municipality <b className="store-required-mark" aria-hidden="true">*</b></span><select value={address.city} onChange={(e) => { setAddress({ ...address, city: e.target.value, ward: "", landmark: "" }); setCheckoutError(""); }} autoComplete="address-level2" disabled={!selectedDistrict} aria-invalid={Boolean(deliveryFieldErrors.city)} aria-describedby={deliveryFieldErrors.city ? "delivery-city-error" : undefined} required><option value="">Select city or municipality</option>{municipalityOptions.map((municipality) => <option key={municipality.id} value={municipality.nameEn}>{municipality.nameEn} ({getLocalLevelTypeById(municipality.typeId)?.nameEn || "Local level"})</option>)}</select>{deliveryFieldErrors.city && <small className="store-checkout-field-error" id="delivery-city-error" role="alert">{deliveryFieldErrors.city}</small>}</label>
            <label className="store-checkout-field"><span>Ward number <b className="store-required-mark" aria-hidden="true">*</b></span><select value={address.ward} onChange={(e) => { setAddress({ ...address, ward: e.target.value, landmark: "" }); setCheckoutError(""); }} disabled={!selectedMunicipality} aria-invalid={Boolean(deliveryFieldErrors.ward)} aria-describedby={deliveryFieldErrors.ward ? "delivery-ward-error" : undefined} required><option value="">Select ward</option>{wardOptions.map((ward) => <option key={ward} value={ward}>Ward {ward}</option>)}</select>{deliveryFieldErrors.ward && <small className="store-checkout-field-error" id="delivery-ward-error" role="alert">{deliveryFieldErrors.ward}</small>}</label>
            <label className="store-checkout-field"><span>Landmark (optional)</span><input value={address.landmark} onChange={(e) => { setAddress({ ...address, landmark: e.target.value }); setCheckoutError(""); }} placeholder="Nearby landmark" maxLength={200}/></label>
          </> : null}
          {user && checkoutStep === 3 && <>
            <label className="store-checkout-field"><span>Payment method</span><select value={paymentMethod} onChange={(e) => { setPaymentMethod(e.target.value); setCheckoutError(""); }}><option value="cod">Cash on delivery</option><option value="online">Online (mock payment)</option></select></label>
            {paymentMethod === "online" && <div className="store-checkout-notice">Online payment is simulated for this demo; no real charge will be made.</div>}
          </>}
          {user && checkoutStep === 4 && <div className="store-checkout-review">
            <section className="store-checkout-review-items"><div><b>Items in your order</b><button type="button" className="store-checkout-review-edit" onClick={() => navigateCheckoutStep(1)}>Edit cart</button></div>{cart.map((item, index) => <p key={`${item.productId || idOf(item)}-${index}`}><span>{item.name} × {item.quantity}</span><b>{money(productPrice(item) * item.quantity)}</b></p>)}</section>
            <section><div><b>Delivery address</b><button type="button" className="store-checkout-review-edit" onClick={() => navigateCheckoutStep(2)}>Edit</button></div><p>{formattedAddress}</p></section>
            <section><div><b>Payment method</b><button type="button" className="store-checkout-review-edit" onClick={() => navigateCheckoutStep(3)}>Edit</button></div><p>{paymentMethod === "cod" ? "Cash on delivery" : "Online (mock payment)"}</p></section>
          </div>}
          {user && checkoutStep === 2 && !getDeliveryBlockers().length && <div className="store-checkout-location-confirmation" role="status">
            <MapPin size={18} aria-hidden="true"/>
            <div><span>Delivery address</span><p>{formattedAddress}</p></div>
          </div>}
          {!user && <div className="store-checkout-notice">Sign in or create a customer account to complete checkout.</div>}
          {checkoutError && <div className="store-checkout-error" role="alert">{checkoutError}</div>}
          {user && checkoutStep === 4 && <>
            <div className="store-checkout-summary">
              <div><span>Items subtotal <small>{itemCount} {itemCount === 1 ? "unit" : "units"}</small></span><b>{money(total)}</b></div>
              <div><span>Delivery</span><span className="store-delivery-note">Calculated by store</span></div>
              <div className="store-checkout-total"><span>Total</span><b>{money(total)}</b></div>
            </div>
            <div className="store-checkout-footnote"><Check size={14}/><span>Order details are reviewed with the store before delivery.</span></div>
          </>}
          <div className="store-checkout-navigation">
            {checkoutStep > 1 && <Button type="button" variant="secondary" disabled={busy} onClick={() => navigateCheckoutStep(checkoutStep - 1)}>Back</Button>}
            {!user
              ? <Button className="store-checkout-submit" onClick={() => navigate("/login", { state: { from: "/cart" } })}>Sign in to continue <ArrowUpRight size={16}/></Button>
              : checkoutStep < CHECKOUT_STEPS.length
                ? <Button className="store-checkout-submit" disabled={busy} onClick={continueCheckout}>{checkoutStep === 2 ? "Confirm location & continue" : "Continue to confirm"} <ArrowRight size={16}/></Button>
                : <Button className="store-checkout-submit" disabled={busy} onClick={checkout}>{busy ? "Placing order..." : "Place order"} <ArrowUpRight size={16}/></Button>}
          </div>
        </section>}
      </div>
    </div>
    {removeIndex !== null && cart[removeIndex] && <Modal title="Remove item?" onClose={() => setRemoveIndex(null)}>
      <div className="store-remove-confirm">
        <span className="store-remove-confirm-icon" aria-hidden="true"><ShoppingBag size={24}/></span>
        <p>Are you sure you want to remove <b>{cart[removeIndex].name}</b> from your cart?</p>
      </div>
      <div className="store-remove-actions">
        <Button variant="secondary" onClick={() => setRemoveIndex(null)}>Keep in cart</Button>
        <Button variant="danger" onClick={removeCartItem}><X size={14}/>Remove item</Button>
      </div>
    </Modal>}
  </>;
}

function FeedbackForm({ order, onDone }) {
  const [form, setForm] = useState({ rating: 5, priceRating: 5, deliveryTimeRating: 5, comment: "" }); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast();
  async function submit(e) { e.preventDefault(); setBusy(true); try { await api.post("/feedback", { ...form, order: idOf(order), orderId: idOf(order) }); notify("Thanks for sharing your feedback"); onDone?.(); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  return <><Toast toast={toast} dismiss={dismiss}/><form onSubmit={submit}><div className="form-grid">{[["rating", "Overall rating"], ["priceRating", "Price rating"], ["deliveryTimeRating", "Delivery time"]].map(([key, label]) => <label className="field" key={key}><span>{label}</span><select value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select></label>)}</div><label className="field"><span>Comments (optional)</span><textarea value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="Tell us about your experience"/></label><Button disabled={busy}>{busy ? "Submitting..." : "Submit feedback"}</Button></form></>;
}

function CustomerOrderDetail() {
  const { id } = useParams(); const location = useLocation(); const [order, setOrder] = useState(null); const [loading, setLoading] = useState(true); const [feedback, setFeedback] = useState(false); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
  useEffect(() => { if (location.state?.paymentError) notify(location.state.paymentError, "error"); }, [location.state?.paymentError]);
  useEffect(() => { api.get(`/orders/${id}`).then((r) => setOrder(r.data?.data || r.data?.order || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, [id]);
  function invoice() { return openInvoice(id, notify); }
  async function cancelOrder() {
    try { const { data } = await api.post(`/orders/${id}/cancel`); setOrder(data.data); notify("Order cancelled"); }
    catch (error) { notify(messageOf(error), "error"); }
  }
  async function reorder() {
    try { const { data } = await api.post(`/orders/${id}/reorder`); const next = data.data || data; notify("Order placed again"); navigate(`/my-orders/${idOf(next)}`); }
    catch (error) { notify(messageOf(error), "error"); }
  }
  if (loading) return <Spinner/>; if (!order) return <EmptyState title="Order not found"/>;
  const paymentStatus = val(order.payment, "status") || order.paymentStatus || "pending";
  const deliveryAddress = order.shippingAddress || val(order.delivery, "address") || "Pokhara, Nepal";
  const items = order.items || [];
  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <section className="customer-order-detail-page">
      {location.state?.orderConfirmation && <div className="store-order-confirmation" role="status"><Check size={19}/><div><b>Order placed successfully</b><span>{order.orderNumber ? `Order ${order.orderNumber} has been received.` : "Your order has been received."}</span>{location.state.paymentError && <small>Online payment needs attention: {location.state.paymentError}</small>}</div></div>}
      <header className="order-detail-hero">
        <div className="order-detail-heading">
          <Link to="/my-orders" className="order-detail-back"><ArrowLeft size={14}/>Order history</Link>
          <span className="store-eyebrow">ORDER DETAILS</span>
          <h1>{order.orderNumber || `#${id.slice(-7)}`}</h1>
          <p>{order.createdAt ? `Placed ${new Date(order.createdAt).toLocaleDateString("en-NP", { day: "numeric", month: "long", year: "numeric" })}` : "Your order"} · {items.length} {items.length === 1 ? "item" : "items"}</p>
        </div>
        <div className="order-detail-hero-actions"><StatusBadge value={order.status}/><Button variant="secondary" onClick={invoice}><Printer size={15}/>Invoice</Button></div>
        <div className="order-detail-summary-strip">
          <div><span>ORDER TOTAL</span><strong>{money(order.total ?? order.totalAmount)}</strong></div>
          <div><span>PAYMENT</span><StatusBadge value={paymentStatus}/></div>
          <div><span>DELIVERY</span><strong>{val(order.delivery, "status") || order.status}</strong></div>
        </div>
        <div className="order-detail-orbit" aria-hidden="true"/>
      </header>
      <div className="order-detail-grid">
        <section className="order-detail-panel order-detail-delivery">
          <div className="order-detail-panel-heading"><span className="order-detail-icon"><Truck size={18}/></span><div><span className="store-eyebrow">FROM OUR STORE TO YOU</span><h2>Delivery progress</h2></div></div>
          <div className="order-detail-timeline">
            {order.timeline?.length ? order.timeline.map((event, index) => <div className="order-detail-timeline-event" key={`${event.status}-${event.createdAt}-${index}`}><i/><span><b>{event.status}</b><small>{new Date(event.createdAt).toLocaleString("en-NP")}</small></span></div>) : <p className="order-detail-no-updates">Order updates will appear here as your delivery progresses.</p>}
          </div>
          <div className="order-detail-address"><span>DELIVERY ADDRESS</span><strong>{deliveryAddress}</strong><small>Delivery coordinated by our Pokhara team</small></div>
          <div className="order-detail-payment"><span>Payment status</span><StatusBadge value={paymentStatus}/></div>
          <div className="order-detail-actions">
            {["pending", "processing"].includes(order.status) && <Button variant="danger" onClick={cancelOrder}>Cancel order</Button>}
            {["cancelled", "delivered"].includes(order.status) && <Button onClick={reorder}>Order these items again</Button>}
            {order.status === "delivered" && <Link className="store-text-link" to="/account?tab=returns">Request a return</Link>}
          </div>
        </section>
        <section className="order-detail-panel order-detail-items">
          <div className="order-detail-panel-heading"><span className="order-detail-icon order-detail-icon-warm"><Package size={18}/></span><div><span className="store-eyebrow">WHAT YOU ORDERED</span><h2>Order summary</h2></div></div>
          <div className="order-detail-item-list">{items.map((item, index) => { const itemVariant = variantName(item); return <div className="order-detail-item" key={idOf(item.product) || `${item.name}-${index}`}><span className="order-detail-item-mark"><Package size={15}/></span><span className="order-detail-item-name"><b>{item.name || val(item.product, "name")}</b><small>{itemVariant ? `${itemVariant} · ` : ""}Quantity {item.quantity}</small></span><strong>{money(item.lineTotal ?? (item.unitPrice * item.quantity))}</strong></div>; })}</div>
          <div className="order-detail-total"><span>Total paid</span><strong>{money(order.total ?? order.totalAmount)}</strong></div>
          {order.status === "delivered" && !feedback && <Button className="order-detail-feedback-button" onClick={() => setFeedback(true)}><Star size={15}/>Leave feedback</Button>}
        </section>
      </div>
      {feedback && <section className="order-detail-panel order-detail-feedback"><div className="order-detail-panel-heading"><span className="order-detail-icon"><Star size={18}/></span><div><span className="store-eyebrow">YOUR EXPERIENCE</span><h2>How was your order?</h2></div></div><FeedbackForm order={order} onDone={() => setFeedback(false)}/></section>}
    </section>
  </>;
}

function AdminFeedback() {
  const [rows, setRows] = useState([]); const [ratings, setRatings] = useState([]); const [loading, setLoading] = useState(true); const [filter, setFilter] = useState("all"); const { toast, notify, dismiss } = useToast();
  const load = () => { setLoading(true); Promise.all([api.get("/feedback", { params: { status: filter === "all" ? undefined : filter, limit: 100 } }), api.get("/feedback/product-ratings")]).then(([feedbackResult, ratingResult]) => { setRows(unwrap(feedbackResult)); setRatings(unwrap(ratingResult)); }).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, [filter]);
  async function moderate(row, status) { try { await api.patch(`/feedback/${idOf(row)}`, { status, isPublished: status === "published" }); notify(`Feedback ${status}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Customer feedback</h2><div className="muted">Review and moderate feedback from delivered orders.</div></div></div><div className="tabs">{["all", "pending", "published", "rejected"].map((s) => <button key={s} className={`tab ${s === filter ? "active" : ""}`} onClick={() => setFilter(s)}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div><section className="card table-panel">  <DataTable loading={loading} rows={rows} columns={[{ key: "user", label: "Customer", render: (v, r) => val(v, "name") || r.customerName || "Customer" }, { key: "product", label: "Product", render: (v, r) => val(v, "name") || r.order?.items?.map((item) => item.name || val(item.product, "name")).filter(Boolean).join(", ") || "—" }, { key: "rating", label: "Rating", render: (v) => <RatingValue value={v}/> }, { key: "priceRating", label: "Price" }, { key: "deliveryTimeRating", label: "Delivery" }, { key: "comment", label: "Comment" }, { key: "status", label: "Status", render: (v, r) => <StatusBadge value={v || (r.isPublished ? "published" : "pending")}/> }, { key: "actions", label: "", render: (_, r) => <div style={{ display: "flex", gap: 4 }}><Button variant="ghost" onClick={() => moderate(r, "published")}>Publish</Button><Button variant="ghost" onClick={() => moderate(r, "rejected")}>Reject</Button></div> }]}/></section><section className="card table-panel" style={{ marginTop: 18 }}><div className="panel-title" style={{ padding: 16, marginBottom: 0 }}><h3>Average ratings per product</h3></div><DataTable loading={loading} rows={ratings} emptyTitle="No product ratings yet" columns={[{ key: "productName", label: "Product" }, { key: "sku", label: "SKU" },   { key: "averagePriceRating", label: "Avg. price rating", render: (v) => v == null ? "—" : <RatingValue value={v}/> }, { key: "averageDeliveryTimeRating", label: "Avg. delivery rating", render: (v) => v == null ? "—" : <RatingValue value={v}/> }, { key: "feedbackCount", label: "Responses" }]}/></section></>;
}

function ReportsPage() {
  const [tab, setTab] = useState("sales"); const [data, setData] = useState(null); const [loading, setLoading] = useState(true); const [from, setFrom] = useState(""); const [to, setTo] = useState(""); const [brand, setBrand] = useState(""); const { toast, notify, dismiss } = useToast();
  useEffect(() => { setLoading(true); api.get(`/reports/${tab}`, { params: { from: from || undefined, to: to || undefined, brand: brand || undefined } }).then((r) => setData(r.data?.data || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, [tab, from, to, brand]);
  async function exportCsv() { try { const r = await api.get(`/reports/${tab}/export`, { params: { from, to, brand }, responseType: "blob" }); const url = URL.createObjectURL(r.data); const a = document.createElement("a"); a.href = url; a.download = `${tab}-report.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); notify("Report exported"); } catch (e) { notify(messageOf(e), "error"); } }
  const rows = Array.isArray(data) ? data : data?.data || data?.results || data?.topProducts || [];
  const reportColumns = tab === "sales"
    ? [{ key: "date", label: "Date" }, { key: "brand", label: "Brand" }, { key: "revenue", label: "Revenue", render: (v) => money(v) }, { key: "orderCount", label: "Orders" }]
    : tab === "sales-vs-purchases"
      ? [{ key: "date", label: "Date" }, { key: "salesRevenue", label: "Sales revenue", render: (v) => money(v) }, { key: "purchaseCost", label: "Purchase cost", render: (v) => money(v) }]
      : tab === "customers"
        ? [{ key: "name", label: "Customer", render: (v, r) => v || r.customerName || "—" }, { key: "email", label: "Email" }, { key: "orderCount", label: "Orders" }, { key: "totalSpent", label: "Total spent", render: (v) => money(v) }]
        : tab === "inventory"
          ? [{ key: "name", label: "Product" }, { key: "variantLabel", label: "Variant", render: (v) => v || "Default" }, { key: "sku", label: "SKU", render: (v, r) => r.variantSku || v }, { key: "brand", label: "Brand" }, { key: "category", label: "Category", render: (v) => val(v, "name") || "—" }, { key: "stock", label: "Stock" }, { key: "lowStockLevel", label: "Low-stock level", render: (v, r) => v ?? r.minStock }, { key: "availabilityStatus", label: "Availability", render: (v, r) => <StatusBadge value={v || (r.stock <= 0 ? "out of stock" : r.stock <= (r.lowStockLevel ?? r.minStock) ? "low stock" : "in stock")}/> }]
          : tab === "purchases"
            ? [{ key: "name", label: "Product" }, { key: "variantLabel", label: "Variant", render: (v) => v || "Default" }, { key: "sku", label: "SKU", render: (v, r) => r.variantSku || v }, { key: "brand", label: "Brand" }, { key: "date", label: "Date" }, { key: "quantity", label: "Quantity" }, { key: "totalCost", label: "Total cost", render: (v) => money(v) }]
            : [{ key: "name", label: "Product" }, { key: "variantLabel", label: "Variant", render: (v) => v || "Default" }, { key: "sku", label: "SKU", render: (v, r) => r.variantSku || v }, { key: "brand", label: "Brand" }, { key: "quantitySold", label: "Quantity sold" }, { key: "revenue", label: "Revenue", render: (v) => money(v) }];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Reports</h2><div className="muted">Sales, purchasing, and inventory insights for your store.</div></div><Button variant="secondary" onClick={exportCsv}><Download size={15}/><span>Export {tab === "sales-vs-purchases" ? "comparison" : tab} CSV</span></Button></div><div className="tabs report-tabs">{["sales", "sales-vs-purchases", "purchases", "inventory", "customers", "top-products"].map((t) => <button className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)} key={t}>{t === "top-products" ? "Top products" : t === "sales-vs-purchases" ? "Sales vs purchases" : t[0].toUpperCase() + t.slice(1)}</button>)}</div><div className="toolbar"><label className="muted">From <input className="select" type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="muted">To <input className="select" type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label><select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select></div>{loading ? <Spinner/> : <>
    {tab === "sales" && <><div className="stat-grid"><StatCard label="Revenue" value={money(val(data, "revenue", "totalRevenue"))}/><StatCard label="Orders" value={val(data, "orderCount", "totalOrders") ?? "—"}/><StatCard label="Average order value" value={money(val(data, "averageOrderValue", "avgOrderValue"))}/></div><section className="card panel" style={{ marginBottom: 17 }}><div className="panel-title"><h3>Revenue trend</h3><small>By order date</small></div><div className="chart">{rows.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="No sales in this date range"/>}</div></section></>}
    {tab === "sales-vs-purchases" && <section className="card panel" style={{ marginBottom: 17 }}><div className="panel-title"><h3>Sales revenue vs purchase cost</h3><small>NPR by day</small></div><div className="chart">{rows.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="salesRevenue" name="Sales revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/><Area type="monotone" dataKey="purchaseCost" name="Purchase cost" stroke="#405579" fill="#e7ebf3" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="No sales or purchases in this date range"/>}</div></section>}
    <section className="card table-panel"><DataTable rows={rows} emptyTitle={`No ${tab} data in this date range`} columns={reportColumns}/></section>
    </>}</>;
}

function SettingsPage() {
  const [form, setForm] = useState({ companyName: "NK Gupta Stores", address: "Pokhara, Nepal", phone: "+977", currency: "NPR", brands: "NK Gold, Action Flame", businessHours: "Sunday-Friday, 09:00-18:00", advertisedProducts: [], sponsoredAds: [], notifications: { lowStock: true, newOrders: true, payments: true } });
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [sponsoredUploadIndex, setSponsoredUploadIndex] = useState(null);
  const { toast, notify, dismiss } = useToast();
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const [result, productResult] = await Promise.all([
        api.get("/settings"),
        api.get("/products", { params: { limit: 100 } }),
      ]);
      const settings = result.data?.data || result.data;
      const selectedAdvertisements = settings.advertisedProducts?.length
        ? settings.advertisedProducts
        : settings.advertisedProduct ? [settings.advertisedProduct] : [];
      setForm((current) => ({
        ...current,
        ...settings,
        advertisedProducts: selectedAdvertisements.map((product) => String(product?._id || product)),
        sponsoredAds: Array.isArray(settings.sponsoredAds) ? settings.sponsoredAds : [],
        advertisedProduct: null,
      }));
      setProducts((productResult.data?.data || []).filter((product) => product.isActive !== false));
    } catch (error) {
      const message = messageOf(error);
      setLoadError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);
  function toggleAdvertisedProduct(productId, checked) {
    setForm((current) => {
      const selected = new Set(current.advertisedProducts);
      if (checked) selected.add(productId);
      else selected.delete(productId);
      return { ...current, advertisedProducts: [...selected] };
    });
  }
  function updateSponsoredAd(index, patch) {
    setForm((current) => ({
      ...current,
      sponsoredAds: current.sponsoredAds.map((ad, adIndex) => adIndex === index ? { ...ad, ...patch } : ad),
    }));
  }
  function addSponsoredAd() {
    setForm((current) => current.sponsoredAds.length >= 8
      ? current
      : { ...current, sponsoredAds: [...current.sponsoredAds, { title: "", description: "", imageUrl: "", linkUrl: "" }] });
  }
  async function uploadSponsoredImage(index, file) {
    if (!file) return;
    setSponsoredUploadIndex(index);
    try {
      const body = new FormData();
      body.append("image", file);
      const result = await api.post("/uploads", body);
      const imageUrl = result.data.data?.url || result.data.url;
      if (!imageUrl) throw new Error("The uploaded image did not return a URL.");
      updateSponsoredAd(index, { imageUrl });
      notify("Sponsored image uploaded");
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setSponsoredUploadIndex(null);
    }
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        companyName: form.companyName,
        phone: form.phone,
        address: form.address,
        currency: "NPR",
        brands: form.brands,
        businessHours: form.businessHours,
        notifications: {
          lowStock: Boolean(form.notifications?.lowStock),
          newOrders: Boolean(form.notifications?.newOrders),
          payments: Boolean(form.notifications?.payments),
        },
        ...(form.currencyRates ? {
          currencyRates: {
            INR: Number(form.currencyRates.INR),
            USD: Number(form.currencyRates.USD),
          },
        } : {}),
        advertisedProducts: form.advertisedProducts,
        advertisedProduct: null,
        sponsoredAds: form.sponsoredAds.map(({ title, description, imageUrl, linkUrl }) => ({ title, description, imageUrl, linkUrl })),
      };
      await api.put("/settings", payload);
      notify("Settings saved");
    } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); }
  }
  if (loading) return <><Toast toast={toast} dismiss={dismiss}/><Spinner label="Loading settings..."/></>;
  if (loadError) return <><Toast toast={toast} dismiss={dismiss}/><section className="card panel"><EmptyState title="Settings could not be loaded" text={loadError}/><Button onClick={load}>Try again</Button></section></>;
  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading"><div><h2>Store settings</h2><div className="muted">Company details, opening hours and operational notifications.</div></div></div>
    <section className="card panel" style={{ maxWidth: 760 }}>
      <form onSubmit={save}>
        <div className="form-grid">{[["companyName", "Company name"], ["phone", "Phone number"], ["address", "Address"], ["brands", "Brands"], ["businessHours", "Business hours"]].map(([key, label]) => <label className="field" key={key}><span>{label}</span><input required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/></label>)}<label className="field"><span>Base currency</span><input value="NPR" readOnly aria-readonly="true"/></label>{form.currencyRates && <><label className="field"><span>Display rate: 1 NPR to INR</span><input required type="number" min="0.0001" max="1000" step="0.0001" value={form.currencyRates.INR ?? ""} onChange={(e) => setForm({ ...form, currencyRates: { ...form.currencyRates, INR: e.target.value } })}/></label><label className="field"><span>Display rate: 1 NPR to USD</span><input required type="number" min="0.0001" max="1000" step="0.0001" value={form.currencyRates.USD ?? ""} onChange={(e) => setForm({ ...form, currencyRates: { ...form.currencyRates, USD: e.target.value } })}/></label></>}</div>
        <fieldset className="storefront-advertisement-settings">
          <legend>Featured products ({form.advertisedProducts.length} selected)</legend>
          <p className="muted">Choose active products to feature in the Shop All product carousel.</p>
          <label className="storefront-advertisement-none"><input type="checkbox" checked={form.advertisedProducts.length === 0} onChange={(e) => { if (e.target.checked) setForm({ ...form, advertisedProducts: [] }); }}/>No advertisement</label>
          <div className="storefront-ad-product-list">{products.map((product) => {
            const productId = String(product._id || product.id);
            return <label key={productId}><input type="checkbox" checked={form.advertisedProducts.includes(productId)} onChange={(e) => toggleAdvertisedProduct(productId, e.target.checked)}/><span><b>{product.name}</b><small>{product.sku}</small></span></label>;
          })}</div>
        </fieldset>
        <fieldset className="store-sponsored-settings">
          <legend>Sponsored image ads ({form.sponsoredAds.length}/8)</legend>
          <p className="muted">Upload original campaign artwork to show in the For You Sponsored section. JPG, PNG, WebP or GIF, up to 5 MB each.</p>
          <div className="store-sponsored-editor-list">{form.sponsoredAds.map((ad, index) => {
            const preview = ad.imageUrl?.startsWith("/") ? `${apiOrigin}${ad.imageUrl}` : ad.imageUrl;
            return <article className="store-sponsored-editor" key={ad._id || `sponsored-${index}`}>
              <div className="store-sponsored-editor-heading"><b>Sponsored ad {index + 1}</b><Button type="button" variant="ghost" disabled={sponsoredUploadIndex !== null} onClick={() => setForm((current) => ({ ...current, sponsoredAds: current.sponsoredAds.filter((_, adIndex) => adIndex !== index) }))}>Remove</Button></div>
              <label className="field"><span>Headline</span><input required maxLength={140} value={ad.title || ""} onChange={(e) => updateSponsoredAd(index, { title: e.target.value })} placeholder="e.g. Bring home a better kitchen"/></label>
              <label className="field"><span>Description (optional)</span><textarea maxLength={300} value={ad.description || ""} onChange={(e) => updateSponsoredAd(index, { description: e.target.value })} placeholder="A short message for shoppers"/></label>
              <label className="field"><span>Destination (optional)</span><input maxLength={1000} value={ad.linkUrl || ""} onChange={(e) => updateSponsoredAd(index, { linkUrl: e.target.value })} placeholder="/products or https://example.com"/></label>
              <div className="store-sponsored-editor-upload">
                {preview && <img src={preview} alt={`Preview of sponsored ad ${index + 1}`}/>}
                <label className="store-sponsored-upload"><span>{sponsoredUploadIndex === index ? "Uploading..." : preview ? "Replace image" : "Upload image"}</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={sponsoredUploadIndex !== null} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; uploadSponsoredImage(index, file); }}/></label>
              </div>
              {!ad.imageUrl && <small className="store-sponsored-editor-help">An image is required before saving this ad.</small>}
            </article>;
          })}</div>
          <Button type="button" variant="secondary" disabled={form.sponsoredAds.length >= 8 || sponsoredUploadIndex !== null} onClick={addSponsoredAd}><Plus size={15}/>Add sponsored image</Button>
        </fieldset>
        <fieldset className="notification-options"><legend>Notification preferences</legend>{[["lowStock", "Reorder threshold alerts"], ["newOrders", "New customer orders"], ["payments", "Payment updates"]].map(([key, label]) => <label key={key}><input type="checkbox" checked={Boolean(form.notifications?.[key])} onChange={(e) => setForm({ ...form, notifications: { ...form.notifications, [key]: e.target.checked } })}/>{label}</label>)}</fieldset>
        <Button disabled={busy || sponsoredUploadIndex !== null || form.sponsoredAds.some((ad) => !ad.title.trim() || !ad.imageUrl)}>{busy ? "Saving..." : "Save settings"}</Button>
      </form>
    </section>
  </>;
}

function RouteShell({ title, children }) { return <Shell title={title}>{children}</Shell>; }

export default function App() {
  const { user, ready } = useAuth();
  const location = useLocation();
  const verificationAllowed = ["/login", "/register", "/forgot-password", "/admin/login", "/admin/forgot-password", "/verify-phone", "/verify-email", "/privacy-policy", "/terms-and-conditions"].includes(location.pathname);
  const needsEmailVerification = ready && user?.role === "customer" && !user.emailVerified && !verificationAllowed;
  const needsPhoneVerification = ready && user?.role === "customer" && user.emailVerified && !user.phoneVerified && !verificationAllowed;
  return <>
  <ScrollManager/>
  <StoreSupportWidget/>
  {needsEmailVerification
    ? <Navigate to="/verify-email" replace state={{ from: location.pathname }} />
    : needsPhoneVerification
      ? <Navigate to="/verify-phone" replace state={{ from: location.pathname, phone: user.phone || "" }} />
      : <Routes>
    <Route path="/login" element={<AuthPage/>}/><Route path="/register" element={<AuthPage register/>}/>
    <Route path="/auth/google/callback" element={<GoogleOAuthCallback/>}/>
    <Route path="/forgot-password" element={<ForgotPasswordPage/>}/>
    <Route path="/admin/forgot-password" element={<ForgotPasswordPage adminOnly/>}/>
    <Route path="/verify-phone" element={<PhoneVerificationPage/>}/>
    <Route path="/verify-email" element={<EmailVerificationPage/>}/>
    <Route path="/admin/login" element={<AuthPage adminOnly/>}/>
    <Route element={<StoreLayout/>}>
      <Route index element={<Navigate to="/home" replace/>}/>
      <Route path="home" element={<StoreHome/>}/>
      <Route path="about" element={<StoreAbout/>}/>
      <Route path="privacy-policy" element={<PrivacyPolicyPage/>}/>
      <Route path="terms-and-conditions" element={<TermsAndConditionsPage/>}/>
      <Route path="products" element={<StoreCatalog/>}/>
      <Route path="categories" element={<StoreCategories/>}/>
      <Route path="products/:id" element={<StoreProductDetail/>}/>
      <Route path="collections/:collection" element={<StoreCatalog/>}/>
      <Route path="brands/:brand" element={<StoreCatalog/>}/>
      <Route path="campaigns" element={<StoreCampaigns/>}/>
      <Route path="track-order" element={<Navigate to="/my-orders" replace/>}/>
      <Route path="cart" element={<CartPage/>}/>
      <Route path="shop" element={<Navigate to="/products" replace/>}/>
      <Route element={<Guard roles={["customer"]}/>}>
        <Route path="account" element={<CustomerAccount/>}/>
        <Route path="my-orders" element={<OrdersPage customer/>}/>
        <Route path="my-orders/:id" element={<CustomerOrderDetail/>}/>
      </Route>
    </Route>
    <Route element={<Guard roles={["admin"]} hidden/>}>
      <Route path="/admin" element={<RouteShell title="Dashboard"><AdminDashboard/></RouteShell>}/>
      <Route path="/admin/products" element={<RouteShell title="Products"><ResourcePage type="products"/></RouteShell>}/>
      <Route path="/admin/products/new" element={<RouteShell title="Add product"><ProductEditor/></RouteShell>}/>
      <Route path="/admin/products/:id/edit" element={<RouteShell title="Edit product"><ProductEditor/></RouteShell>}/>
      <Route path="/admin/categories" element={<RouteShell title="Categories"><ResourcePage type="categories"/></RouteShell>}/>
      <Route path="/admin/inventory" element={<RouteShell title="Inventory"><InventoryPage/></RouteShell>}/>
      <Route path="/admin/orders" element={<RouteShell title="Orders"><OrdersPage/></RouteShell>}/>
      <Route path="/admin/orders/new" element={<RouteShell title="Create order"><CreateOrder/></RouteShell>}/>
      <Route path="/admin/orders/:id" element={<RouteShell title="Order details"><OrderDetail/></RouteShell>}/>
      <Route path="/admin/customers" element={<RouteShell title="Customers"><ResourcePage type="customers"/></RouteShell>}/>
      <Route path="/admin/reports" element={<RouteShell title="Reports"><ReportsPage/></RouteShell>}/>
      <Route path="/admin/feedback" element={<RouteShell title="Feedback"><AdminFeedback/></RouteShell>}/>
      <Route path="/admin/store-tools" element={<RouteShell title="Store operations"><AdminStoreTools/></RouteShell>}/>
      <Route path="/admin/settings" element={<RouteShell title="Settings"><SettingsPage/></RouteShell>}/>
    </Route>
    <Route path="*" element={<NotFound/>}/>
      </Routes>}
  </>;
}
