import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, Spinner } from "./components";
import AccountSetupProgress from "./AccountSetupProgress";
import {
  firebaseEmailErrorMessage,
  getFirebaseEmailUser,
  refreshFirebaseEmailUser,
  sendFirebaseEmailVerification,
  signInOrCreateFirebaseEmailUser,
  signOutFirebaseEmailUser,
} from "./firebaseEmailAuth";

export default function EmailVerificationPage() {
  const { user, ready, verifyEmail, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const syncedRef = useRef(false);

  const destination = typeof location.state?.from === "string" && location.state.from.startsWith("/")
    ? location.state.from
    : "/shop";

  async function completeVerification(account) {
    if (syncedRef.current || !account?.emailVerified || account.email.toLowerCase() !== user.email.toLowerCase()) return;
    syncedRef.current = true;
    setBusy(true);
    setError("");
    try {
      const firebaseIdToken = await account.getIdToken(true);
      const current = await verifyEmail(firebaseIdToken);
      if (!current.phoneVerified) {
        navigate("/verify-phone", { replace: true, state: { from: destination, phone: current.phone || "" } });
      } else {
        navigate(destination, { replace: true });
      }
    } catch (verificationError) {
      syncedRef.current = false;
      setError(verificationError?.response ? messageOf(verificationError) : firebaseEmailErrorMessage(verificationError));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (!ready || !user) return undefined;
    let active = true;
    getFirebaseEmailUser().then(async (account) => {
      if (!active || !account) return;
      const refreshed = await refreshFirebaseEmailUser(account);
      if (!active) return;
      setFirebaseUser(refreshed);
      if (refreshed.emailVerified && refreshed.email.toLowerCase() === user.email.toLowerCase()) {
        await completeVerification(refreshed);
      }
    }).catch((firebaseError) => {
      if (active) setError(firebaseEmailErrorMessage(firebaseError));
    });
    return () => { active = false; };
  }, [ready, user?.email]);

  if (!ready) return <Spinner />;
  if (!user || user.role !== "customer") return <Navigate to="/login" replace state={{ from: "/verify-email" }} />;
  if (user.emailVerified && !user.phoneVerified) return <Navigate to="/verify-phone" replace state={{ from: destination, phone: user.phone || "" }} />;
  if (user.emailVerified) return <Navigate to={destination} replace />;

  const hasMatchingFirebaseUser = firebaseUser?.email?.toLowerCase() === user.email.toLowerCase();

  async function sendVerification(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let account = hasMatchingFirebaseUser ? firebaseUser : null;
      if (!account) {
        if (!password) {
          setError("Enter your account password to continue email verification.");
          return;
        }
        const result = await signInOrCreateFirebaseEmailUser(user.email, password);
        account = result.user;
        setFirebaseUser(account);
        setPassword("");
      }
      if (account.emailVerified) {
        await completeVerification(account);
        return;
      }
      await sendFirebaseEmailVerification(account);
      setNotice(`A verification link was sent to ${user.email}. Open it, then return here to finish verification.`);
    } catch (firebaseError) {
      setError(firebaseEmailErrorMessage(firebaseError));
    } finally {
      setBusy(false);
    }
  }

  async function checkVerification() {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let account = hasMatchingFirebaseUser ? firebaseUser : await getFirebaseEmailUser();
      if (!account || account.email.toLowerCase() !== user.email.toLowerCase()) {
        setError("Sign in to the email account you're verifying, then check again.");
        return;
      }
      account = await refreshFirebaseEmailUser(account);
      setFirebaseUser(account);
      if (!account.emailVerified) {
        setNotice("This email address hasn't been verified yet. Open the link in your inbox, then check again.");
        return;
      }
      await completeVerification(account);
    } catch (firebaseError) {
      setError(firebaseEmailErrorMessage(firebaseError));
    } finally {
      setBusy(false);
    }
  }

  async function signOutCustomer() {
    try {
      await signOutFirebaseEmailUser();
      logout();
      navigate("/login", { replace: true });
    } catch (firebaseError) {
      setError(firebaseEmailErrorMessage(firebaseError));
    }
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
      <section className="auth-card email-verification-card">
        <AccountSetupProgress currentStep={2} />
        <div className="auth-card-intro">
          <span className="auth-card-mark" aria-hidden="true">NK</span>
          <h1>Verify your email address</h1>
          <p>Confirm your email so we can send account and order updates.</p>
        </div>
        <div className="auth-card-body">
          <form className="auth-form" onSubmit={sendVerification}>
            <label className="field auth-field-full">
              <span>Email address</span>
              <input type="email" value={user.email} readOnly aria-readonly="true" />
            </label>
            {!hasMatchingFirebaseUser && <label className="field auth-field-full">
              <span>Account password</span>
              <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} required />
            </label>}
            <p className="auth-google-note">Check your inbox for the verification link, or resend it below.</p>
            {error && <div className="auth-error" role="alert">{error}</div>}
            {notice && <p className="auth-phone-notice" role="status">{notice}</p>}
            <Button type="submit" className="auth-submit" disabled={busy || (!hasMatchingFirebaseUser && !password)}>{busy ? "Please wait..." : "Send verification email"}</Button>
            {hasMatchingFirebaseUser && <Button type="button" variant="secondary" disabled={busy} onClick={checkVerification}>{busy ? "Checking..." : "I've verified my email"}</Button>}
          </form>
          <p className="auth-card-footer"><button type="button" className="auth-signout-link" onClick={signOutCustomer}>Sign out</button></p>
        </div>
      </section>
    </main>
  </div>;
}
