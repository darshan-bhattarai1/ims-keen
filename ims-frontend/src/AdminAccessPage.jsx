import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Check, Copy, MailPlus, ShieldOff, X } from "lucide-react";
import api, { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, DataTable, Spinner, StatusBadge, Toast, useToast } from "./components";

const formatDate = (value) => value ? new Date(value).toLocaleString() : "—";

const activityLabels = {
  "Administrator access requested": "Access request received",
  "Administrator access approved": "Administrator access approved",
  "Administrator access rejected": "Access request declined",
  "Administrator access revoked": "Administrator access removed",
};

function activityActorLabel(action) {
  if (action === "Administrator access requested") return "Requested by";
  if (action === "Administrator access revoked") return "Removed by";
  return "Reviewed by";
}

export default function AdminAccessPage() {
  const { user, ready } = useAuth();
  const [requests, setRequests] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [activity, setActivity] = useState([]);
  const [tab, setTab] = useState("admins");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteAccessLevel, setInviteAccessLevel] = useState("admin");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [invitationLink, setInvitationLink] = useState("");
  const [invitationLinkEmail, setInvitationLinkEmail] = useState("");
  const { toast, notify, dismiss } = useToast();

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/access");
      setRequests(data?.data?.requests || []);
      setInvitations(data?.data?.invitations || []);
      setAdmins(data?.data?.admins || []);
      setActivity(data?.data?.activity || []);
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (ready && user?.isSuperAdmin) load();
  }, [ready, user?.isSuperAdmin]);

  if (!ready) return <Spinner/>;
  if (!user?.isSuperAdmin) return <Navigate to="/admin" replace />;

  async function reviewRequest(row, action) {
    if (action === "reject" && !window.confirm(`Reject administrator access for ${row.name}?`)) return;
    setBusy(row.id);
    try {
      await api.patch(`/admin/access/requests/${row.id}`, { action });
      notify(action === "approve" ? `${row.name} approved as an administrator` : "Administrator access request rejected");
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy("");
    }
  }

  async function createInvitation(event) {
    event.preventDefault();
    setInviteBusy(true);
    setInvitationLink("");
    setInvitationLinkEmail("");
    try {
      const { data } = await api.post("/admin/access/invitations", {
        email: inviteEmail.trim(),
        accessLevel: inviteAccessLevel,
      });
      const { token, message } = data?.data || {};
      if (token) {
        setInvitationLink(`${window.location.origin}/register#adminInvite=${encodeURIComponent(token)}`);
        setInvitationLinkEmail(inviteEmail.trim().toLowerCase());
      } else if (!data?.data?.accountExists) {
        throw new Error("The invitation was created without a shareable link");
      }
      setInviteEmail("");
      setInviteAccessLevel("admin");
      notify(message || "Invitation link created. Share it with the invited person.");
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setInviteBusy(false);
    }
  }

  async function copyInvitationLink() {
    try {
      await navigator.clipboard.writeText(invitationLink);
      notify("Invitation link copied");
    } catch (error) {
      notify("Could not copy the link. Select and copy it from the field.", "error");
    }
  }

  async function revokeInvitation(row) {
    if (!window.confirm(`Revoke the administrator invitation for ${row.email}?`)) return;
    setBusy(row.id);
    try {
      await api.patch(`/admin/access/invitations/${row.id}/revoke`);
      notify("Administrator invitation revoked");
      if (invitationLinkEmail === row.email) {
        setInvitationLink("");
        setInvitationLinkEmail("");
      }
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy("");
    }
  }

  async function removeAdmin(row) {
    if (!window.confirm(`Remove administrator access for ${row.name}? They will retain customer access.`)) return;
    setBusy(row.id);
    try {
      await api.patch(`/admin/access/admins/${row.id}/revoke`);
      notify(`Administrator access removed for ${row.name}`);
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy("");
    }
  }

  async function changeAdminAccessLevel(row, accessLevel) {
    const promoting = accessLevel === "superAdmin";
    const prompt = promoting
      ? `Grant super administrator access to ${row.name}? They will be able to manage team access.`
      : `Change ${row.name} to a regular administrator? They will lose team-management access.`;
    if (!window.confirm(prompt)) return;
    setBusy(row.id);
    try {
      await api.patch(`/admin/access/admins/${row.id}/role`, { accessLevel });
      notify(promoting ? `${row.name} is now a super administrator` : `${row.name} is now a regular administrator`);
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy("");
    }
  }

  const activeSuperAdminCount = admins.filter((admin) => admin.isSuperAdmin && admin.isActive).length;
  const requestColumns = [
    { key: "name", label: "Requester" },
    { key: "email", label: "Email" },
    { key: "phone", label: "Phone" },
    { key: "emailVerified", label: "Email status", render: (value) => <StatusBadge value={value ? "verified" : "not verified"}/> },
    { key: "reason", label: "Reason", render: (value) => <span style={{ whiteSpace: "normal" }}>{value}</span> },
    { key: "requestedAt", label: "Requested", render: formatDate },
    {
      key: "actions",
      label: "",
      render: (_, row) => <div style={{ display: "flex", gap: 6 }}>
        <Button disabled={busy === row.id || !row.emailVerified} onClick={() => reviewRequest(row, "approve")}><Check size={15}/>Approve</Button>
        <Button variant="secondary" disabled={busy === row.id} onClick={() => reviewRequest(row, "reject")}><X size={15}/>Reject</Button>
      </div>,
    },
  ];
  const adminColumns = [
    { key: "name", label: "Administrator" },
    { key: "email", label: "Email" },
    { key: "phone", label: "Phone" },
    {
      key: "verification",
      label: "Verification",
      render: (_, row) => <div style={{ display: "grid", gap: 4 }}>
        <span>Email <StatusBadge value={row.emailVerified ? "verified" : "not verified"}/></span>
        <span>Phone <StatusBadge value={row.phoneVerified ? "verified" : "not verified"}/></span>
      </div>,
    },
    { key: "isSuperAdmin", label: "Access", render: (value) => value ? <StatusBadge value="super admin"/> : <StatusBadge value="admin"/> },
    { key: "isActive", label: "Account", render: (value) => <StatusBadge value={value ? "active" : "inactive"}/> },
    { key: "createdAt", label: "Added", render: formatDate },
    {
      key: "actions",
      label: "",
      render: (_, row) => <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {row.isSuperAdmin
          ? activeSuperAdminCount > 1
            ? <Button variant="secondary" disabled={busy === row.id} onClick={() => changeAdminAccessLevel(row, "admin")}>Make admin</Button>
            : <span className="muted">Last super admin</span>
          : <Button variant="secondary" disabled={busy === row.id} onClick={() => changeAdminAccessLevel(row, "superAdmin")}>Make super admin</Button>}
        {!row.isSuperAdmin && <Button variant="danger" disabled={busy === row.id} onClick={() => removeAdmin(row)}><ShieldOff size={15}/>Remove access</Button>}
      </div>,
    },
  ];
  const invitationColumns = [
    { key: "email", label: "Invited email" },
    { key: "accessLevel", label: "Access", render: (value) => <StatusBadge value={value === "superAdmin" ? "super admin" : "admin"}/> },
    { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
    { key: "createdAt", label: "Created", render: formatDate },
    { key: "expiresAt", label: "Expires", render: formatDate },
    {
      key: "actions",
      label: "",
      render: (_, row) => row.status === "pending"
        ? <Button variant="danger" disabled={busy === row.id} onClick={() => revokeInvitation(row)}><X size={15}/>Revoke</Button>
        : <span className="muted">—</span>,
    },
  ];
  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading">
      <div><h2>Administrator access</h2><div className="muted">View all administrator accounts, review access requests, manage invitations, and inspect the access history.</div></div>
    </div>
    <div className="tabs admin-access-tabs" role="tablist" aria-label="Administrator access management">
      <button type="button" className={`tab${tab === "requests" ? " active" : ""}`} onClick={() => setTab("requests")}>Requests ({requests.length})</button>
      <button type="button" className={`tab${tab === "invitations" ? " active" : ""}`} onClick={() => setTab("invitations")}>Invitations ({invitations.filter((item) => item.status === "pending").length})</button>
      <button type="button" className={`tab${tab === "admins" ? " active" : ""}`} onClick={() => setTab("admins")}>Administrators ({admins.length})</button>
      <button type="button" className={`tab${tab === "activity" ? " active" : ""}`} onClick={() => setTab("activity")}>Access history</button>
    </div>
    {loading ? <Spinner/> : tab === "requests"
      ? <section className="card table-panel"><DataTable rows={requests} columns={requestColumns} emptyTitle="No pending administrator requests"/></section>
      : tab === "invitations"
        ? <>
          <section className="card panel admin-invitation-panel">
            <div className="panel-title"><h3>Invite a new administrator</h3><MailPlus size={18}/></div>
            <p className="muted">Choose administrator or super administrator access. Super administrators can manage the team, so assign that level only to trusted people. Existing administrators can be upgraded here too. New invitees will add their name and phone, then verify their email. Links expire after 7 days.</p>
            <form className="admin-invitation-form" onSubmit={createInvitation}>
              <label className="field"><span>Email address</span><input type="email" autoComplete="email" required value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="person@example.com" /></label>
              <label className="field"><span>Access level</span>
                <select value={inviteAccessLevel} onChange={(event) => setInviteAccessLevel(event.target.value)}>
                  <option value="admin">Administrator</option>
                  <option value="superAdmin">Super administrator</option>
                </select>
              </label>
              <Button type="submit" disabled={inviteBusy || !inviteEmail.trim()}><MailPlus size={15}/>{inviteBusy ? "Creating link..." : "Create invitation"}</Button>
            </form>
            {invitationLink && <div className="admin-invitation-link">
              <label className="field"><span>Share this one-time link</span><input type="url" readOnly value={invitationLink} onFocus={(event) => event.target.select()} /></label>
              <Button type="button" variant="secondary" onClick={copyInvitationLink}><Copy size={15}/>Copy link</Button>
              <small>This link is shown only once. If it is lost, revoke the invitation and create a new one.</small>
            </div>}
          </section>
          <section className="card table-panel"><DataTable rows={invitations} columns={invitationColumns} emptyTitle="No administrator invitations"/></section>
        </>
        : tab === "admins"
          ? <section className="card table-panel">
            <p className="muted admin-access-credentials-note">Passwords are securely hashed and are never displayed here.</p>
            <DataTable rows={admins} columns={adminColumns} emptyTitle="No administrators found"/>
          </section>
        : <section className="card panel admin-access-activity">
          <div className="panel-title"><h3>Administrator access history</h3></div>
          <p className="muted admin-access-activity-intro">This history shows access requests, approvals, and removals. Routine system activity is left out.</p>
          {activity.length
            ? <div className="admin-access-activity-list">
              {activity.map((item, index) => {
                const action = String(item.action || "");
                const title = activityLabels[action] || "Administrator access updated";
                return <article className="admin-access-activity-item" key={`${item.at || "activity"}-${index}`}>
                  <div className="admin-access-activity-heading">
                    <h4>{title}</h4>
                    <time>{formatDate(item.at)}</time>
                  </div>
                  <p className="admin-access-activity-account">
                    <strong>{item.targetName || "Administrator account"}</strong>
                    {item.targetEmail && <span>{item.targetEmail}</span>}
                  </p>
                  {action !== "Administrator access requested" && item.actorName && <p className="admin-access-activity-actor">
                    {activityActorLabel(action)} {item.actorName}{item.actorEmail ? ` · ${item.actorEmail}` : ""}
                  </p>}
                  {item.note && action !== "Administrator access revoked" && <p className="admin-access-activity-note">
                    <strong>Details:</strong> {item.note}
                  </p>}
                </article>;
              })}
            </div>
            : <div className="admin-access-activity-empty">There are no administrator access changes to show yet.</div>}
        </section>}
  </>;
}
