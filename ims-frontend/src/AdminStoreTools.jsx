import { useEffect, useState } from "react";
import api, { messageOf } from "./api";
import { Button, DataTable, EmptyState, Spinner, StatusBadge, Toast, money, useToast } from "./components";

const idOf = (item) => item?._id || item?.id;
const unwrap = (response) => response?.data?.data || [];
const datetime = (date) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "" : new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function AdminStoreTools() {
  const [tab, setTab] = useState("campaigns");
  const [campaigns, setCampaigns] = useState([]);
  const [products, setProducts] = useState([]);
  const [threads, setThreads] = useState([]);
  const [returns, setReturns] = useState([]);
  const [requests, setRequests] = useState([]);
  const [selectedThread, setSelectedThread] = useState("");
  const [reply, setReply] = useState("");
  const [campaign, setCampaign] = useState({ title: "", bannerImage: "", startsAt: "", endsAt: "", percentDiscount: "", products: [], isActive: true });
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const { toast, notify, dismiss } = useToast();

  async function load() {
    setLoading(true);
    try {
      const [campaignResult, productResult, threadResult, returnResult, requestResult] = await Promise.all([
        api.get("/campaigns"),
        api.get("/products", { params: { limit: 100 } }),
        api.get("/admin/messages"),
        api.get("/admin/returns", { params: { limit: 100 } }),
        api.get("/admin/product-requests"),
      ]);
      setCampaigns(unwrap(campaignResult)); setProducts(unwrap(productResult)); setThreads(unwrap(threadResult));
      setReturns(unwrap(returnResult)); setRequests(unwrap(requestResult));
    } catch (error) { notify(messageOf(error), "error"); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);

  function editCampaign(item) {
    setEditing(idOf(item));
    setCampaign({
      title: item.title || "",
      bannerImage: item.bannerImage || "",
      startsAt: datetime(item.startsAt),
      endsAt: datetime(item.endsAt),
      percentDiscount: item.percentDiscount ?? "",
      products: (item.products || []).map((product) => String(idOf(product))),
      isActive: item.isActive !== false,
    });
    document.getElementById("campaign-form")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function saveCampaign(event) {
    event.preventDefault(); setBusy(true);
    const body = {
      ...campaign,
      startsAt: new Date(campaign.startsAt).toISOString(),
      endsAt: new Date(campaign.endsAt).toISOString(),
      products: campaign.products,
      ...(campaign.percentDiscount === "" ? { percentDiscount: null } : { percentDiscount: Number(campaign.percentDiscount) }),
    };
    try {
      if (editing) await api.patch(`/campaigns/${editing}`, body); else await api.post("/campaigns", body);
      setEditing(""); setCampaign({ title: "", bannerImage: "", startsAt: "", endsAt: "", percentDiscount: "", products: [], isActive: true });
      notify(editing ? "Campaign updated" : "Campaign created"); await load();
    } catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function deleteCampaign(item) {
    try { await api.delete(`/campaigns/${idOf(item)}`); notify("Campaign deleted"); await load(); }
    catch (error) { notify(messageOf(error), "error"); }
  }
  async function sendReply(event) {
    event.preventDefault(); if (!selectedThread || !reply.trim()) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/admin/messages/${selectedThread}/reply`, { body: reply });
      setThreads((rows) => rows.map((row) => idOf(row) === selectedThread ? data.data : row));
      setReply(""); notify("Reply sent");
    } catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function updateReturn(item, status) {
    try { await api.patch(`/admin/returns/${idOf(item)}`, { status }); notify(`Return ${status}`); await load(); }
    catch (error) { notify(messageOf(error), "error"); }
  }
  async function updateRequest(item, status) {
    try { await api.patch(`/admin/product-requests/${idOf(item)}`, { status }); notify("Product request updated"); await load(); }
    catch (error) { notify(messageOf(error), "error"); }
  }

  const selected = threads.find((thread) => idOf(thread) === selectedThread);
  const tabs = [["campaigns", "Campaigns"], ["messages", "Messages"], ["returns", "Returns"], ["requests", "Product requests"]];
  if (loading) return <Spinner label="Loading store operations..."/>;
  return <section className="admin-store-tools">
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading"><div><h2>Store operations</h2><div className="muted">Manage promotions and customer support workflows.</div></div></div>
    <div className="tabs">{tabs.map(([key, label]) => <button key={key} className={`tab ${tab === key ? "active" : ""}`} onClick={() => setTab(key)}>{label}</button>)}</div>
    {tab === "campaigns" && <div className="admin-tools-grid">
      <section className="card panel"><h3>{editing ? "Edit campaign" : "Create campaign"}</h3><form id="campaign-form" onSubmit={saveCampaign}>
        <label className="field"><span>Campaign title</span><input required maxLength={140} value={campaign.title} onChange={(event) => setCampaign({ ...campaign, title: event.target.value })}/></label>
        <label className="field"><span>Banner image URL (optional)</span><input value={campaign.bannerImage} onChange={(event) => setCampaign({ ...campaign, bannerImage: event.target.value })} placeholder="/uploads/banner.jpg or https://..."/></label>
        <div className="form-grid"><label className="field"><span>Starts</span><input required type="datetime-local" value={campaign.startsAt} onChange={(event) => setCampaign({ ...campaign, startsAt: event.target.value })}/></label><label className="field"><span>Ends</span><input required type="datetime-local" value={campaign.endsAt} onChange={(event) => setCampaign({ ...campaign, endsAt: event.target.value })}/></label></div>
        <label className="field"><span>Discount percent (optional)</span><input type="number" min="0" max="100" step="0.01" value={campaign.percentDiscount} onChange={(event) => setCampaign({ ...campaign, percentDiscount: event.target.value })}/></label>
        <label className="field"><span>Products</span><select multiple required value={campaign.products} onChange={(event) => setCampaign({ ...campaign, products: [...event.target.selectedOptions].map((option) => option.value) })}>{products.map((product) => <option key={idOf(product)} value={idOf(product)}>{product.name} · {product.sku}</option>)}</select><small className="muted">Hold Command (Mac) or Control (Windows) to select multiple products.</small></label>
        <label className="account-check"><input type="checkbox" checked={campaign.isActive} onChange={(event) => setCampaign({ ...campaign, isActive: event.target.checked })}/>Active</label>
        <div className="form-actions">{editing && <Button type="button" variant="secondary" onClick={() => { setEditing(""); setCampaign({ title: "", bannerImage: "", startsAt: "", endsAt: "", percentDiscount: "", products: [], isActive: true }); }}>Cancel edit</Button>}<Button disabled={busy}>{busy ? "Saving..." : editing ? "Save campaign" : "Create campaign"}</Button></div>
      </form></section>
      <section className="card table-panel"><div className="panel-title"><h3>Campaigns</h3></div>{campaigns.length ? campaigns.map((item) => <div className="admin-campaign-row" key={idOf(item)}><div><b>{item.title}</b><p>{new Date(item.startsAt).toLocaleDateString()} – {new Date(item.endsAt).toLocaleDateString()} · {item.percentDiscount ? `${item.percentDiscount}% off` : "No price discount"}</p><small>{item.products?.length || 0} selected products</small></div><StatusBadge value={item.isActive ? "active" : "inactive"}/><div className="account-actions"><Button variant="secondary" onClick={() => editCampaign(item)}>Edit</Button><Button variant="danger" onClick={() => deleteCampaign(item)}>Delete</Button></div></div>) : <EmptyState title="No campaigns created"/>}</section>
    </div>}
    {tab === "messages" && <div className="admin-tools-grid"><section className="card panel"><h3>Customer conversations</h3>{threads.length ? threads.map((thread) => <button className={`admin-thread ${selectedThread === idOf(thread) ? "active" : ""}`} key={idOf(thread)} onClick={() => setSelectedThread(idOf(thread))}><b>{thread.customer?.name || thread.customer?.email || "Customer"}</b><span>{thread.messages?.at(-1)?.body || "No messages"}</span><small>{thread.messages?.length || 0} messages</small></button>) : <EmptyState title="No conversations"/>}</section><section className="card panel"><h3>Reply to customer</h3>{selected ? <><div className="admin-message-history">{selected.messages?.map((message) => <div className={`account-message ${message.role === "admin" ? "reply" : ""}`} key={idOf(message)}><b>{message.role === "admin" ? "Store" : selected.customer?.name || "Customer"}</b><p>{message.body}</p><small>{new Date(message.createdAt).toLocaleString()}</small></div>)}</div><form className="account-message-form" onSubmit={sendReply}><textarea required value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Write a reply"/><Button disabled={busy || !reply.trim()}>Send reply</Button></form></> : <EmptyState title="Choose a conversation"/>}</section></div>}
    {tab === "returns" && <section className="card table-panel"><DataTable rows={returns} emptyTitle="No return requests" columns={[
      { key: "customer", label: "Customer", render: (value) => value?.name || value?.email || "—" },
      { key: "order", label: "Order", render: (value) => value?.orderNumber || "—" },
      { key: "productName", label: "Product" }, { key: "variantLabel", label: "Variant", render: (value, row) => value || row.variant?.label || "Default" }, { key: "quantity", label: "Qty" },
      { key: "reason", label: "Reason" }, { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
      { key: "actions", label: "Actions", render: (_, row) => <div className="account-actions">{row.status === "pending" && <><Button variant="secondary" onClick={() => updateReturn(row, "approved")}>Approve</Button><Button variant="danger" onClick={() => updateReturn(row, "rejected")}>Reject</Button></>}{row.status === "approved" && <Button onClick={() => updateReturn(row, "refunded")}>Mark refunded</Button>}</div> },
    ]}/></section>}
    {tab === "requests" && <section className="card table-panel"><DataTable rows={requests} emptyTitle="No product requests" columns={[
      { key: "customer", label: "Customer", render: (value) => value?.name || value?.email || "—" },
      { key: "name", label: "Product" }, { key: "description", label: "Details" }, { key: "quantity", label: "Qty" },
      { key: "targetPrice", label: "Target price", render: (value) => value == null ? "—" : money(value) },
      { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
      { key: "actions", label: "Update", render: (_, row) => <select className="select" value={row.status} onChange={(event) => updateRequest(row, event.target.value)}>{row.status === "new" && <option value="new" disabled>new</option>}{["reviewing", "fulfilled", "rejected"].map((status) => <option key={status} value={status}>{status}</option>)}</select> },
    ]}/></section>}
  </section>;
}
