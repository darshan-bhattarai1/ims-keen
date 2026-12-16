import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";
import { Button, Spinner } from "./components";
import { messageOf } from "./api";
import {
  firebasePhoneAuthConfigured,
  firebasePhoneErrorMessage,
  loadFirebasePhoneAuth,
  normalizePhoneNumber,
  PHONE_RESEND_COOLDOWN_SECONDS,
} from "./firebasePhoneAuth";

export default function PhoneVerificationPage() {
  const { user, ready, verifyPhone, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [phone, setPhone] = useState(location.state?.phone || user?.phone || "");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const adminUser = user?.role === "admin";
  const verifierRef = useRef(null);
  const authRef = useRef(null);
  const recaptchaRef = useRef(null);
  const firebaseConfigured = firebasePhoneAuthConfigured;

  function clearRecaptcha() {
    verifierRef.current?.clear();
    verifierRef.current = null;
    recaptchaRef.current?.replaceChildren();
  }

  useEffect(() => {
    if (resendCooldown === 0) return undefined;
    const timer = window.setTimeout(() => {
      setResendCooldown((remaining) => Math.max(remaining - 1, 0));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendCooldown]);

  useEffect(() => () => clearRecaptcha(), []);

  if (!ready) return <Spinner />;
  if (!user || !["customer", "admin"].includes(user.role)) return <Navigate to={adminUser ? "/admin/login" : "/login"} replace state={{ from: "/verify-phone" }} />;
  const defaultDestination = adminUser ? "/admin/profile" : "/shop";
  if (!user.emailVerified) return <Navigate to="/verify-email" replace state={{ from: location.state?.from || defaultDestination }} />;
  if (user.phoneVerified && !location.state?.allowReverify) return <Navigate to={location.state?.from || defaultDestination} replace />;

  const destination = typeof location.state?.from === "string" && location.state.from.startsWith("/")
    ? location.state.from
    : defaultDestination;

  async function sendCode(event) {
    event.preventDefault();
    if (resendCooldown > 0) return;
    setError("");
    setNotice("");
    if (!firebaseConfigured) {
      setError("Phone verification is currently unavailable. Please try again later or contact support.");
      return;
    }
    const normalizedPhone = normalizePhoneNumber(phone);
    if (!normalizedPhone) {
      setError("Enter a valid phone number, such as 9800000000 or +977 9800000000.");
      return;
    }

    setBusy(true);
    try {
      clearRecaptcha();
      const { auth, RecaptchaVerifier, signInWithPhoneNumber, signOut } = await loadFirebasePhoneAuth();
      authRef.current = { auth, signOut };
      auth.languageCode = "en";
      if (!recaptchaRef.current) throw new Error("The reCAPTCHA container is not ready.");
      const recaptchaElement = document.createElement("div");
      recaptchaRef.current.replaceChildren(recaptchaElement);
      const verifier = new RecaptchaVerifier(auth, recaptchaElement, { size: "invisible" });
      verifierRef.current = verifier;
      const result = await signInWithPhoneNumber(auth, normalizedPhone, verifier);
      setConfirmation(result);
      setResendCooldown(PHONE_RESEND_COOLDOWN_SECONDS);
      setCode("");
      setNotice("Enter the six-digit verification code to continue.");
    } catch (firebaseError) {
      clearRecaptcha();
      setError(firebasePhoneErrorMessage(firebaseError));
    } finally {
      setBusy(false);
    }
  }

  async function confirmCode(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!confirmation || !/^\d{6}$/.test(code.trim())) {
      setError("Enter the six-digit verification code.");
      return;
    }
    setBusy(true);
    try {
      const credential = await confirmation.confirm(code.trim());
      const firebaseIdToken = await credential.user.getIdToken();
      await authRef.current?.signOut(authRef.current.auth);
      clearRecaptcha();
      await verifyPhone(firebaseIdToken);
      setConfirmation(null);
      navigate(destination, { replace: true });
    } catch (verificationError) {
      setError(verificationError?.response
        ? messageOf(verificationError)
        : firebasePhoneErrorMessage(verificationError));
    } finally {
      setBusy(false);
    }
  }

  function signOutAccount() {
    logout();
    navigate(adminUser ? "/admin/login" : "/login", { replace: true });
  }

  return <div className="auth-page">
    <header className="auth-header">
      <Link to="/home" className="auth-brand-link">
        <span className="auth-brand-mark" aria-hidden="true">NK</span>
        <span><strong>NK Gupta Stores</strong><small>Kitchenware · Pokhara, Nepal</small></span>
      </Link>
      <div className="auth-header-actions"><Link className="auth-home-link" to="/home">Store home</Link></div>
    </header>
    <main className="auth-main">
      <section className="auth-card phone-verification-card">
        <div className="auth-card-intro">
          <span className="auth-card-mark" aria-hidden="true">NK</span>
          <h1>Verify your phone number</h1>
          <p>Phone verification is optional. Confirm a number if you want SMS contact for your account and orders.</p>
        </div>
        <div className="auth-card-body">
          {!confirmation
            ? <form className="auth-form" onSubmit={sendCode}>
              <label className="field auth-field-full">
                <span>Mobile number</span>
                <input autoComplete="tel" inputMode="tel" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="9800000000" disabled={busy} required />
              </label>
              <p className="auth-google-note">Enter a 10-digit Nepal mobile number or an international number. We’ll confirm it with a one-time code.</p>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <Button type="submit" className="auth-submit" disabled={busy || !firebaseConfigured || resendCooldown > 0}>
                {busy ? "Sending code..." : resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Send verification code"}
              </Button>
            </form>
            : <form className="auth-form" onSubmit={confirmCode}>
              <p className="auth-phone-notice" role="status">{notice}</p>
              <label className="field auth-field-full">
                <span>Six-digit verification code</span>
                <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" disabled={busy} required />
              </label>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <Button type="submit" className="auth-submit" disabled={busy || code.length !== 6}>{busy ? "Verifying..." : "Verify phone number"}</Button>
              <Button type="button" variant="secondary" disabled={busy || resendCooldown > 0} onClick={sendCode}>
                {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : "Send a new code"}
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => {
                clearRecaptcha();
                setConfirmation(null);
                setCode("");
                setNotice("");
                setError("");
              }}>Change phone number</Button>
            </form>}
          {!firebaseConfigured && <p className="auth-google-note phone-verification-config" role="status">Phone verification is currently unavailable. Please try again later or contact support.</p>}
          {!error && notice && !confirmation && <p className="auth-phone-notice" role="status">{notice}</p>}
          <div className="firebase-recaptcha-container" ref={recaptchaRef} />
          <p className="auth-card-footer"><button type="button" className="auth-signout-link" onClick={signOutAccount}>Sign out</button></p>
        </div>
      </section>
    </main>
  </div>;
}
