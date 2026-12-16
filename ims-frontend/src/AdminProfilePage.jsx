import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api, { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, StatusBadge, Toast, useToast } from "./components";

const formatDate = (value) => value ? new Date(value).toLocaleDateString() : "—";

export default function AdminProfilePage() {
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.name || "");
  const [email, setEmail] = useState(user?.email || "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, notify, dismiss } = useToast();

  useEffect(() => {
    setName(user?.name || "");
    setEmail(user?.email || "");
    setCurrentPassword("");
  }, [user?.id, user?.name, user?.email]);

  async function saveProfile(event) {
    event.preventDefault();
    const nextName = name.trim();
    const nextEmail = email.trim().toLowerCase();
    if (!nextName) {
      notify("Enter your name before saving", "error");
      return;
    }
    if (nextEmail !== user?.email && !currentPassword) {
      notify("Enter your current password to change your email", "error");
      return;
    }

    setBusy(true);
    try {
      const payload = { name: nextName };
      if (nextEmail !== user?.email) {
        payload.email = nextEmail;
        payload.currentPassword = currentPassword;
      }
      const { data } = await api.patch("/auth/me", payload);
      const updatedUser = data?.data?.user || data?.data;
      if (!updatedUser?.id && !updatedUser?._id) {
        throw new Error("The profile was saved without returning the updated account");
      }
      updateUser(updatedUser);
      setCurrentPassword("");
      notify(nextEmail !== user?.email
        ? "Profile updated. Verify your new email address to keep it confirmed."
        : "Your profile has been updated");
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  }

  const unchanged = name.trim() === (user?.name || "") && email.trim().toLowerCase() === (user?.email || "").toLowerCase();
  const initials = (user?.name || "A").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading">
      <div>
        <h2>My profile</h2>
        <div className="muted">Your administrator account and personal details. Each team member signs in with their own account.</div>
      </div>
    </div>
    <div className="grid-2 admin-profile-grid">
      <section className="card panel admin-profile-personal">
        <div className="admin-profile-identity">
          <div className="admin-profile-avatar" aria-hidden="true">{initials}</div>
          <div className="admin-profile-identity-copy">
            <h3>{user?.name || "Administrator"}</h3>
            <span>{user?.isSuperAdmin ? "Super administrator" : "Administrator"}</span>
          </div>
        </div>
        <form className="admin-profile-form" onSubmit={saveProfile}>
          <label className="field">
            <span>Display name</span>
            <input autoComplete="name" maxLength={120} required value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <label className="field">
            <span>Email address</span>
            <input autoComplete="email" type="email" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {email.trim().toLowerCase() !== (user?.email || "").toLowerCase() && <label className="field">
            <span>Current password</span>
            <input autoComplete="current-password" type="password" required value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
          </label>}
          <Button type="submit" disabled={busy || unchanged}>{busy ? "Saving..." : "Save profile"}</Button>
        </form>
        <div className="admin-profile-contact-heading">
          <h4>Contact details</h4>
          <span>Changes require verification</span>
        </div>
        <div className="admin-profile-contact">
          <article className="admin-profile-contact-item">
            <div><span>Email address</span><StatusBadge value={user?.emailVerified ? "verified" : "not verified"}/></div>
            <strong>{user?.email || "—"}</strong>
            {!user?.emailVerified && <Link className="store-text-link" to="/verify-email" state={{ from: "/admin/profile" }}>Verify email address</Link>}
          </article>
          <article className="admin-profile-contact-item">
            <div><span>Phone number</span><StatusBadge value={user?.phoneVerified ? "verified" : "not verified"}/></div>
            <strong>{user?.phone || "—"}</strong>
            <Link className="store-text-link" to="/verify-phone" state={{ from: "/admin/profile", allowReverify: true }}>
              {user?.phoneVerified ? "Change phone number with SMS" : "Verify phone number with SMS"}
            </Link>
          </article>
        </div>
      </section>
      <section className="card panel admin-profile-account">
        <div className="panel-title"><h3>Account status</h3></div>
        <dl className="admin-profile-details">
          <div><dt>Access level</dt><dd><StatusBadge value={user?.isSuperAdmin ? "super admin" : "admin"}/></dd></div>
          <div><dt>Account status</dt><dd><StatusBadge value={user?.isActive === false ? "inactive" : "active"}/></dd></div>
          <div><dt>Member since</dt><dd>{formatDate(user?.createdAt)}</dd></div>
        </dl>
        <p className="admin-profile-access-note">Your account is individual to you. Keep your sign-in details private.</p>
      </section>
    </div>
  </>;
}
