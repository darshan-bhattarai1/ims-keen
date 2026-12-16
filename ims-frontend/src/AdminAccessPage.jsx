import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Check, ShieldOff, X } from "lucide-react";
import api, { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, DataTable, Spinner, StatusBadge, Toast, useToast } from "./components";

const formatDate = (value) => value ? new Date(value).toLocaleString() : "—";

export default function AdminAccessPage() {
  const { user, ready } = useAuth();
  const [requests, setRequests] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [activity, setActivity] = useState([]);
  const [tab, setTab] = useState("requests");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const { toast, notify, dismiss } = useToast();

  async function load() {
    setLoading(true);
    try {
      const { data } = await api.get("/admin/access");
      setRequests(data?.data?.requests || []);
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

  const requestColumns = [
    { key: "name", label: "Requester" },
    { key: "email", label: "Email" },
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
    { key: "isSuperAdmin", label: "Access", render: (value) => value ? <StatusBadge value="super admin"/> : <StatusBadge value="admin"/> },
    { key: "isActive", label: "Account", render: (value) => <StatusBadge value={value ? "active" : "inactive"}/> },
    { key: "createdAt", label: "Added", render: formatDate },
    {
      key: "actions",
      label: "",
      render: (_, row) => row.isSuperAdmin
        ? <span className="muted">Protected</span>
        : <Button variant="danger" disabled={busy === row.id} onClick={() => removeAdmin(row)}><ShieldOff size={15}/>Remove access</Button>,
    },
  ];
  const activityColumns = [
    { key: "at", label: "When", render: formatDate },
    { key: "action", label: "Activity", render: (value) => String(value || "").replace(/^./, (letter) => letter.toUpperCase()) },
    { key: "targetName", label: "Account" },
    { key: "targetEmail", label: "Account email" },
    { key: "actorName", label: "Changed by" },
    { key: "actorEmail", label: "Administrator email" },
    { key: "note", label: "Note", render: (value) => <span style={{ whiteSpace: "normal" }}>{value || "—"}</span> },
  ];

  return <>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading">
      <div><h2>Administrator access</h2><div className="muted">Review access requests, manage administrators, and inspect the access history.</div></div>
    </div>
    <div className="tabs" role="tablist" aria-label="Administrator access management">
      <button type="button" className={`tab${tab === "requests" ? " active" : ""}`} onClick={() => setTab("requests")}>Requests ({requests.length})</button>
      <button type="button" className={`tab${tab === "admins" ? " active" : ""}`} onClick={() => setTab("admins")}>Administrators ({admins.length})</button>
      <button type="button" className={`tab${tab === "activity" ? " active" : ""}`} onClick={() => setTab("activity")}>Activity</button>
    </div>
    {loading ? <Spinner/> : tab === "requests"
      ? <section className="card table-panel"><DataTable rows={requests} columns={requestColumns} emptyTitle="No pending administrator requests"/></section>
      : tab === "admins"
        ? <section className="card table-panel"><DataTable rows={admins} columns={adminColumns} emptyTitle="No administrators found"/></section>
        : <section className="card table-panel"><DataTable rows={activity} columns={activityColumns} emptyTitle="No administrator access activity yet"/></section>}
  </>;
}
