import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./auth";
import { Button, Spinner } from "./components";
import { messageOf } from "./api";
import { firebasePhoneAuthConfigured, firebasePhoneErrorMessage, loadFirebasePhoneAuth } from "./firebasePhoneAuth";

export default function PhoneVerificationPage() {
  const { user, ready, verifyPhone, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [phone, setPhone] = useState(location.state?.phone || user?.phone || "");
  const [code, setCode] = useState("");
  const [confirmation, setConfirmation] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const verifierRef = useRef(null);
  const authRef = useRef(null);
  const recaptchaRef = useRef(null);
  const firebaseConfigured = firebasePhoneAuthConfigured;

  function clearRecaptcha() {
    verifierRef.current?.clear();
    verifierRef.current = null;
    recaptchaRef.current?.replaceChildren();
  }

  useEffect(() => () => clearRecaptcha(), []);

  if (!ready) return <Spinner />;
  if (!user || user.role !== "customer") return <Navigate to="/login" replace state={{ from: "/verify-phone" }} />;
  if (user.phoneVerified && !location.state?.allowReverify) return <Navigate to={location.state?.from || "/shop"} replace />;

  const destination = typeof location.state?.from === "string" && location.state.from.startsWith("/")
    ? location.state.from
    : "/shop";

  async function sendCode(event) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!firebaseConfigured) {
      setError("Firebase phone verification is not configured yet. Add the Firebase web app settings to the frontend environment.");
      return;
    }
    const normalizedPhone = phone.replace(/\s/g, "");
    if (!/^\+[1-9]\d{7,14}$/.test(normalizedPhone)) {
      setError("Enter your phone number in international format, such as +977 98XXXXXXXX.");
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
      setCode("");
      setNotice(`A verification code was sent to ${normalizedPhone}.`);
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
      setError("Enter the six-digit code from the text message.");
      return;
    }
    setBusy(true);
    try {
      const credential = await confirmation.confirm(code.trim());
      const firebaseIdToken = await credential.user.getIdToken();
      await authRef.current?.signOut(authRef.current.auth);
      clearRecaptcha();
      setConfirmation(null);
      await verifyPhone(firebaseIdToken);
      navigate(destination, { replace: true });
    } catch (verificationError) {
      setConfirmation(null);
      setError(verificationError?.response
        ? messageOf(verificationError)
        : firebasePhoneErrorMessage(verificationError));
    } finally {
      setBusy(false);
    }
  }

  function signOutCustomer() {
    logout();
    navigate("/login", { replace: true });
  }

  return <div className="auth-page">
    <header className="auth-header">
      <Link to="/home" className="auth-brand-link">
        <span className="auth-brand-mark" aria-hidden="true">NK</span>
        <span><strong>NK Gupta Stores</strong><small>Kitchen essentials · Pokhara</small></span>
      </Link>
      <div className="auth-header-actions"><Link className="auth-home-link" to="/home">Store home</Link></div>
    </header>
    <main className="auth-main">
      <section className="auth-card phone-verification-card">
        <div className="auth-card-intro">
          <span className="auth-card-mark" aria-hidden="true">NK</span>
          <h1>Verify your phone number</h1>
          <p>Confirm a number so we can contact you about your account and orders.</p>
        </div>
        <div className="auth-card-body">
          {!confirmation
            ? <form className="auth-form" onSubmit={sendCode}>
              <label className="field auth-field-full">
                <span>Mobile number</span>
                <input autoComplete="tel" inputMode="tel" type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="+977 98XXXXXXXX" disabled={busy} required />
              </label>
              <p className="auth-google-note">Firebase will send a one-time code by SMS. Message and data rates may apply.</p>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <Button type="submit" className="auth-submit" disabled={busy || !firebaseConfigured}>{busy ? "Sending code..." : "Send verification code"}</Button>
            </form>
            : <form className="auth-form" onSubmit={confirmCode}>
              <p className="auth-phone-notice" role="status">{notice}</p>
              <label className="field auth-field-full">
                <span>Six-digit verification code</span>
                <input autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" disabled={busy} required />
              </label>
              {error && <div className="auth-error" role="alert">{error}</div>}
              <Button type="submit" className="auth-submit" disabled={busy || code.length !== 6}>{busy ? "Verifying..." : "Verify phone number"}</Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={sendCode}>Send a new code</Button>
            </form>}
          {!firebaseConfigured && <p className="auth-google-note phone-verification-config" role="status">Phone verification needs your Firebase web app config: API key, Auth domain, project ID and app ID.</p>}
          {!error && notice && !confirmation && <p className="auth-phone-notice" role="status">{notice}</p>}
          <div className="firebase-recaptcha-container" ref={recaptchaRef} />
          <p className="auth-card-footer"><button type="button" className="auth-signout-link" onClick={signOutCustomer}>Sign out</button></p>
        </div>
      </section>
    </main>
  </div>;
}
