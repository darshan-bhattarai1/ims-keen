import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MessageCircle } from "lucide-react";
import { Link } from "react-router-dom";
import api, { messageOf } from "./api";
import { Button, DataTable, EmptyState, SearchBox, Spinner, StatusBadge, Toast, money, useToast } from "./components";
import MessageProductCard from "./MessageProductCard";
import MessageComposer from "./MessageComposer";
import MessageImage from "./MessageImage";

const idOf = (item) => item?._id || item?.id;
const unwrap = (response) => response?.data?.data || [];
const isTestProduct = (product) => Array.isArray(product?.tags) && product.tags.some((tag) => String(tag).toLowerCase() === "e2e")
  || /^e2e\b/i.test(String(product?.name || ""));
const isUnreadThread = (thread) => {
  const lastMessage = thread.messages?.at(-1);
  return lastMessage?.role === "customer"
    && new Date(lastMessage.createdAt).getTime() > new Date(thread.adminReadAt || 0).getTime();
};
const threadActivityTime = (thread) => {
  const timestamp = new Date(thread.messages?.at(-1)?.createdAt || thread.updatedAt || thread.createdAt || 0).getTime();
  return Number.isNaN(timestamp) ? 0 : timestamp;
};
const datetime = (date) => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime()) ? "" : new Date(parsed.getTime() - parsed.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

export default function AdminStoreTools() {
  const [tab, setTab] = useState("campaigns");
  const [campaigns, setCampaigns] = useState([]);
  const [products, setProducts] = useState([]);
  const [threads, setThreads] = useState([]);
  const [conversationSearch, setConversationSearch] = useState("");
  const [returns, setReturns] = useState([]);
  const [requests, setRequests] = useState([]);
  const [returnsVisibleCount, setReturnsVisibleCount] = useState(10);
  const [requestsVisibleCount, setRequestsVisibleCount] = useState(10);
  const [selectedThread, setSelectedThread] = useState("");
  const [customerDetailsOpen, setCustomerDetailsOpen] = useState(false);
  const [customerHistory, setCustomerHistory] = useState(null);
  const [customerHistoryLoading, setCustomerHistoryLoading] = useState(false);
  const [customerHistoryError, setCustomerHistoryError] = useState("");
  const [campaign, setCampaign] = useState({ title: "", bannerImage: "", startsAt: "", endsAt: "", percentDiscount: "", products: [], isActive: true });
  const [campaignProductSearch, setCampaignProductSearch] = useState("");
  const [returnsSearch, setReturnsSearch] = useState("");
  const [requestsSearch, setRequestsSearch] = useState("");
  const [editing, setEditing] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const { toast, notify, dismiss } = useToast();
  const notifyRef = useRef(notify);
  const productsLoaded = useRef(false);
  const lastTabLoad = useRef("");
  const loadSequence = useRef(0);
  notifyRef.current = notify;

  async function load(activeTab = tab) {
    const sequence = ++loadSequence.current;
    setLoading(true);
    try {
      if (activeTab === "campaigns") {
        const [campaignResult, productResult] = await Promise.all([
          api.get("/campaigns"),
          api.get("/products", { params: { limit: 100 } }),
        ]);
        setCampaigns(unwrap(campaignResult));
        setProducts(unwrap(productResult));
        productsLoaded.current = true;
      } else if (activeTab === "messages") {
        const [threadResult, productResult] = await Promise.all([
          api.get("/admin/messages"),
          productsLoaded.current ? Promise.resolve(null) : api.get("/products", { params: { limit: 100 } }),
        ]);
        setThreads(unwrap(threadResult));
        if (productResult) {
          setProducts(unwrap(productResult));
          productsLoaded.current = true;
        }
      } else if (activeTab === "returns") {
        setReturns(unwrap(await api.get("/admin/returns", { params: { limit: 100 } })));
      } else if (activeTab === "requests") {
        setRequests(unwrap(await api.get("/admin/product-requests")));
      }
    } catch (error) { notify(messageOf(error), "error"); }
    finally { if (sequence === loadSequence.current) setLoading(false); }
  }
  useEffect(() => {
    if (lastTabLoad.current === tab) return;
    lastTabLoad.current = tab;
    load(tab);
  }, [tab]);
  useEffect(() => {
    if (tab !== "messages") return undefined;
    const refreshMessages = async () => {
      try {
        const result = await api.get("/admin/messages");
        let updatedThreads = unwrap(result);
        const openThread = updatedThreads.find((thread) => idOf(thread) === selectedThread);
        if (document.visibilityState === "visible" && openThread && isUnreadThread(openThread)) {
          try {
            const { data } = await api.post(`/admin/messages/${selectedThread}/read`);
            updatedThreads = updatedThreads.map((thread) => idOf(thread) === selectedThread ? data.data : thread);
            window.dispatchEvent(new Event("admin-message-read"));
          } catch (error) { notifyRef.current(messageOf(error), "error"); }
        }
        setThreads(updatedThreads);
      } catch (error) { notifyRef.current(messageOf(error), "error"); }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshMessages();
    };
    const interval = window.setInterval(refreshWhenVisible, 60000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [tab, selectedThread]);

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
    event.preventDefault();
    if (!campaign.products.length) { notify("Select at least one product for the campaign", "error"); return; }
    setBusy(true);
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
  async function sendReply(message) {
    if (!selectedThread) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/admin/messages/${selectedThread}/reply`, message);
      setThreads((rows) => rows.map((row) => idOf(row) === selectedThread ? data.data : row));
      window.dispatchEvent(new Event("admin-message-read"));
      notify("Reply sent");
    } finally { setBusy(false); }
  }
  async function openThread(thread) {
    const threadId = idOf(thread);
    setSelectedThread(threadId);
    setCustomerDetailsOpen(false); setCustomerHistory(null); setCustomerHistoryError("");
    try {
      const { data } = await api.post(`/admin/messages/${threadId}/read`);
      setThreads((rows) => rows.map((row) => idOf(row) === threadId ? data.data : row));
      window.dispatchEvent(new Event("admin-message-read"));
    } catch (error) { notify(messageOf(error), "error"); }
  }
  async function toggleCustomerDetails() {
    if (customerDetailsOpen) {
      setCustomerDetailsOpen(false);
      return;
    }
    setCustomerDetailsOpen(true);
    if (customerHistory?.threadId === selectedThread) return;
    setCustomerHistoryError("");
    setCustomerHistoryLoading(true);
    try {
      const history = { orders: [], returns: [], productRequests: [] };
      let page = 1;
      let pages = 1;
      do {
        const { data } = await api.get(`/admin/messages/${selectedThread}/customer-history`, { params: { page, limit: 100 } });
        history.orders.push(...(data.data?.orders || []));
        history.returns.push(...(data.data?.returns || []));
        history.productRequests.push(...(data.data?.productRequests || []));
        pages = data.pagination?.pages || 1;
        page += 1;
      } while (page <= pages);
      setCustomerHistory({ threadId: selectedThread, ...history });
    } catch (error) {
      setCustomerHistoryError(messageOf(error));
      notify(messageOf(error), "error");
    } finally { setCustomerHistoryLoading(false); }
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
  const selectedCustomer = selected?.customer;
  const selectedAddress = selectedCustomer?.addresses?.find((address) => address.isDefault) || selectedCustomer?.addresses?.[0];
  const unreadThreadCount = threads.filter(isUnreadThread).length;
  const filteredThreads = threads.filter((thread) => {
    const searchText = `${thread.customer?.name || ""} ${thread.customer?.email || ""} ${thread.messages?.at(-1)?.body || ""}`.toLowerCase();
    return searchText.includes(conversationSearch.trim().toLowerCase());
  }).sort((first, second) => Number(isUnreadThread(second)) - Number(isUnreadThread(first))
    || threadActivityTime(second) - threadActivityTime(first));
  const selectableCampaignProducts = products.filter((product) => (
    (product.isActive !== false && !isTestProduct(product))
    || campaign.products.includes(String(idOf(product)))
  ));
  const messageProducts = products.filter((product) => product.isActive !== false && product.status !== "draft" && !isTestProduct(product));
  const visibleCustomerHistory = customerHistory?.threadId === selectedThread ? customerHistory : null;
  const filteredCampaignProducts = selectableCampaignProducts.filter((product) => `${product.name || ""} ${product.sku || ""} ${product.brand || ""}`.toLowerCase().includes(campaignProductSearch.trim().toLowerCase()));
  const filteredReturns = returns.filter((item) => `${item.customer?.name || ""} ${item.customer?.email || ""} ${item.order?.orderNumber || ""} ${item.productName || ""} ${item.variantLabel || item.variant?.label || ""} ${item.reason || ""} ${item.status || ""}`.toLowerCase().includes(returnsSearch.trim().toLowerCase()));
  const filteredRequests = requests.filter((item) => `${item.customer?.name || ""} ${item.customer?.email || ""} ${item.name || ""} ${item.description || ""} ${item.status || ""}`.toLowerCase().includes(requestsSearch.trim().toLowerCase()));
  const displayedReturns = filteredReturns.slice(0, returnsVisibleCount);
  const displayedRequests = filteredRequests.slice(0, requestsVisibleCount);
  const tabs = [["campaigns", "Campaigns"], ["messages", "Messages"], ["returns", "Returns"], ["requests", "Product requests"]];
  if (loading) return <Spinner label="Loading store operations..."/>;
  return <section className={`admin-store-tools${tab === "messages" && selected ? " is-chat-open" : ""}`}>
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="page-heading"><div><h2>Store operations</h2><div className="muted">Manage promotions and customer support workflows.</div></div></div>
    <div className="tabs">{tabs.map(([key, label]) => <button key={key} className={`tab ${tab === key ? "active" : ""}`} onClick={() => { if (key !== "messages") { setSelectedThread(""); setCustomerDetailsOpen(false); setCustomerHistory(null); } setTab(key); }} aria-label={key === "messages" && unreadThreadCount ? `${label}, ${unreadThreadCount} unread conversations` : label}>{label}{key === "messages" && unreadThreadCount > 0 && <span className="admin-message-count-badge" aria-hidden="true">{unreadThreadCount > 99 ? "99+" : unreadThreadCount}</span>}</button>)}</div>
    {tab === "campaigns" && <div className="admin-tools-grid admin-campaigns-grid">
      <section className="card panel admin-campaign-form-panel"><div className="admin-section-heading"><div><span className="admin-section-kicker">PROMOTIONS</span><h3>{editing ? "Edit campaign" : "Create campaign"}</h3><p>Set a promotion period and choose the products it applies to.</p></div></div><form id="campaign-form" onSubmit={saveCampaign}>
        <label className="field"><span>Campaign title</span><input required maxLength={140} value={campaign.title} onChange={(event) => setCampaign({ ...campaign, title: event.target.value })}/></label>
        <label className="field"><span>Banner image URL (optional)</span><input value={campaign.bannerImage} onChange={(event) => setCampaign({ ...campaign, bannerImage: event.target.value })} placeholder="/uploads/banner.jpg or https://..."/></label>
        <div className="form-grid"><label className="field"><span>Starts</span><input required type="datetime-local" value={campaign.startsAt} onChange={(event) => setCampaign({ ...campaign, startsAt: event.target.value })}/></label><label className="field"><span>Ends</span><input required type="datetime-local" value={campaign.endsAt} onChange={(event) => setCampaign({ ...campaign, endsAt: event.target.value })}/></label></div>
        <label className="field"><span>Discount percent (optional)</span><input type="number" min="0" max="100" step="0.01" value={campaign.percentDiscount} onChange={(event) => setCampaign({ ...campaign, percentDiscount: event.target.value })}/></label>
        <div className="field campaign-product-field">
          <div className="campaign-product-heading"><span id="campaign-products-label">Products</span><small>{campaign.products.length} selected · {selectableCampaignProducts.length} available</small></div>
          <SearchBox value={campaignProductSearch} onChange={setCampaignProductSearch} placeholder="Find products by name or SKU..."/>
          <div className="campaign-product-picker" role="group" aria-labelledby="campaign-products-label">
            {filteredCampaignProducts.length ? filteredCampaignProducts.map((product) => {
              const productId = String(idOf(product));
              const isSelected = campaign.products.includes(productId);
              return <label className="campaign-product-option" key={productId}>
                <input type="checkbox" checked={isSelected} onChange={(event) => setCampaign((current) => ({ ...current, products: event.target.checked ? [...current.products, productId] : current.products.filter((id) => id !== productId) }))}/>
                <span><b>{product.name}</b><small>{[product.brand, product.sku && `SKU ${product.sku}`].filter(Boolean).join(" · ")}</small></span>
              </label>;
            }) : <p className="campaign-product-empty">{products.length ? "No products match your search." : "No products available."}</p>}
          </div>
          <small className="muted">Select at least one product. You can search by product name or SKU.</small>
        </div>
        <label className="account-check"><input type="checkbox" checked={campaign.isActive} onChange={(event) => setCampaign({ ...campaign, isActive: event.target.checked })}/>Active</label>
        <div className="form-actions">{editing && <Button type="button" variant="secondary" onClick={() => { setEditing(""); setCampaign({ title: "", bannerImage: "", startsAt: "", endsAt: "", percentDiscount: "", products: [], isActive: true }); }}>Cancel edit</Button>}<Button disabled={busy}>{busy ? "Saving..." : editing ? "Save campaign" : "Create campaign"}</Button></div>
      </form></section>
      <section className="card panel admin-campaign-list">
        <div className="admin-section-heading"><div><span className="admin-section-kicker">LIVE PROMOTIONS</span><h3>Campaigns</h3><p>{campaigns.length} {campaigns.length === 1 ? "campaign" : "campaigns"} in your store</p></div></div>
        {campaigns.length ? campaigns.map((item) => <article className="admin-campaign-row" key={idOf(item)}>
          <div className="admin-campaign-details"><b>{item.title}</b><p>{new Date(item.startsAt).toLocaleDateString()} – {new Date(item.endsAt).toLocaleDateString()} · {item.percentDiscount ? `${item.percentDiscount}% off` : "No price discount"}</p><small>{item.products?.length || 0} selected products</small></div>
          <StatusBadge value={item.isActive ? "active" : "inactive"}/>
          <div className="account-actions"><Button variant="secondary" onClick={() => editCampaign(item)}>Edit</Button><Button variant="danger" onClick={() => deleteCampaign(item)}>Delete</Button></div>
        </article>) : <EmptyState title="No campaigns created" text="Create a promotion to highlight products in your store."/>}
      </section>
    </div>}
    {tab === "messages" && <div className={`admin-tools-grid admin-messages-grid${selected ? " has-selected-thread" : ""}`}>
      <section className="card panel admin-conversation-panel">
        <div className="admin-conversation-heading"><div><h3>Customer conversations</h3><span>{threads.length} {threads.length === 1 ? "conversation" : "conversations"}</span></div></div>
        {unreadThreadCount > 0 && <div className="admin-unread-notice" role="status" aria-live="polite">
          <span className="admin-unread-notice-icon"><MessageCircle size={17} aria-hidden="true"/></span>
          <span className="admin-unread-notice-copy"><strong>{unreadThreadCount} unread {unreadThreadCount === 1 ? "conversation" : "conversations"}</strong><small>New customer messages are waiting for review.</small></span>
          <span className="admin-unread-notice-count" aria-hidden="true">{unreadThreadCount > 99 ? "99+" : unreadThreadCount}</span>
        </div>}
        <SearchBox value={conversationSearch} onChange={setConversationSearch} placeholder="Search customers or messages..."/>
        <div className="admin-thread-list" role="list" aria-label="Customer conversations">
          {filteredThreads.length ? filteredThreads.map((thread) => {
            const lastMessage = thread.messages?.at(-1);
            const customerName = thread.customer?.name || thread.customer?.email || "Customer";
            const unread = isUnreadThread(thread);
            return <button type="button" className={`admin-thread ${selectedThread === idOf(thread) ? "active" : ""} ${unread ? "unread" : ""}`} key={idOf(thread)} onClick={() => openThread(thread)} aria-pressed={selectedThread === idOf(thread)} aria-label={`${customerName}${unread ? ", unread message" : ""}`}>
              <span className="admin-thread-top"><b>{customerName}</b>{unread && <span className="admin-thread-unread">New</span>}<small>{thread.messages?.length || 0} {thread.messages?.length === 1 ? "message" : "messages"}</small></span>
              <span className="admin-thread-preview">{lastMessage?.body || "No messages yet"}</span>
              {thread.customer?.email && <small className="admin-thread-email">{thread.customer.email}</small>}
            </button>;
          }) : <p className="admin-thread-empty">{threads.length ? "No conversations match your search." : "Customer messages will appear here."}</p>}
        </div>
      </section>
      <section className="card panel admin-reply-panel">
        {selected ? <>
          <div className="admin-reply-heading"><button type="button" className="admin-mobile-conversations-back" onClick={() => { setSelectedThread(""); setCustomerDetailsOpen(false); setCustomerHistory(null); }} aria-label="Back to conversations"><ArrowLeft size={20}/></button><div><span>CONVERSATION</span><h3>{selected.customer?.name || selected.customer?.email || "Customer"}</h3><small>{selected.customer?.email || "Customer support messages"}</small></div></div>
          <Button type="button" variant="secondary" className="admin-customer-details-toggle" onClick={toggleCustomerDetails} aria-expanded={customerDetailsOpen}>{customerDetailsOpen ? "Hide customer details & history" : "See customer details & history"}</Button>
          {customerDetailsOpen && <section className="admin-customer-history-panel" aria-label="Customer details and history">
            {idOf(selectedCustomer) && <Link className="admin-customer-profile-link" to={`/admin/customers/${idOf(selectedCustomer)}`}>Open full customer profile →</Link>}
            <section className="admin-customer-details">
              <strong>Customer details</strong>
              <div className="admin-customer-detail-grid">
                {selectedCustomer?.email && <span><small>Email</small><a href={`mailto:${selectedCustomer.email}`}>{selectedCustomer.email}</a></span>}
                {selectedCustomer?.phone && <span><small>Phone{selectedCustomer.phoneVerified ? " · verified" : ""}</small><a href={`tel:${selectedCustomer.phone}`}>{selectedCustomer.phone}</a></span>}
                {selectedAddress && <span><small>Default address</small><span>{[selectedAddress.street, selectedAddress.city, selectedAddress.province, selectedAddress.country].filter(Boolean).join(", ")}</span></span>}
                {selectedCustomer?.createdAt && <span><small>Customer since</small><span>{new Date(selectedCustomer.createdAt).toLocaleDateString()}</span></span>}
              </div>
            </section>
            <section className="admin-customer-history">
              <strong>Customer history</strong>
              {customerHistoryLoading ? <Spinner label="Loading customer history..."/> : customerHistoryError ? <p>{customerHistoryError}</p> : visibleCustomerHistory ? <>
                <div className="admin-customer-history-group"><b>Orders · {visibleCustomerHistory.orders.length}</b>{visibleCustomerHistory.orders.length ? visibleCustomerHistory.orders.map((order) => <article key={idOf(order)}><span><strong>{order.orderNumber}</strong><StatusBadge value={order.status}/></span><small>{new Date(order.createdAt).toLocaleDateString()} · {money(order.total)}</small><p>{order.items?.map((item) => `${item.name} × ${item.quantity}`).join(" · ")}</p></article>) : <small>No orders yet.</small>}</div>
                <div className="admin-customer-history-group"><b>Returns · {visibleCustomerHistory.returns.length}</b>{visibleCustomerHistory.returns.length ? visibleCustomerHistory.returns.map((item, index) => <article key={`${idOf(item)}-${index}`}><span><strong>{item.productName}</strong><StatusBadge value={item.status}/></span><small>{item.order?.orderNumber || "Order"} · Qty {item.quantity} · {new Date(item.createdAt).toLocaleDateString()}</small><p>{item.reason}</p></article>) : <small>No returns.</small>}</div>
                <div className="admin-customer-history-group"><b>Product requests · {visibleCustomerHistory.productRequests.length}</b>{visibleCustomerHistory.productRequests.length ? visibleCustomerHistory.productRequests.map((item, index) => <article key={`${idOf(item)}-${index}`}><span><strong>{item.name}</strong><StatusBadge value={item.status}/></span><small>Qty {item.quantity} · {new Date(item.createdAt).toLocaleDateString()}</small>{item.description && <p>{item.description}</p>}</article>) : <small>No product requests.</small>}</div>
              </> : null}
            </section>
          </section>}
          <div className="admin-message-history">{selected.messages?.map((message) => <div className={`account-message ${message.role === "admin" ? "reply" : ""}`} key={idOf(message)}><b>{message.role === "admin" ? "Store" : selected.customer?.name || "Customer"}</b><p>{message.body}</p>{message.product && <MessageProductCard product={message.product} />}{message.imageUrl && <MessageImage imageUrl={message.imageUrl}/>}<small>{new Date(message.createdAt).toLocaleString()}</small></div>)}</div>
          <MessageComposer key={selectedThread} products={messageProducts} busy={busy} onSend={sendReply} onError={notify} placeholder="Write a reply" submitLabel="Send reply"/>
        </> : <div className="admin-reply-empty"><MessageCircle size={28} aria-hidden="true"/><h3>Choose a conversation</h3><p>Select a customer on the left to read their messages and reply.</p></div>}
      </section>
    </div>}
    {tab === "returns" && <section className="card panel admin-queue-panel">
      <div className="admin-queue-heading"><div><span className="admin-section-kicker">CUSTOMER CARE</span><h3>Return requests</h3><p>Review and action requests submitted by your customers.</p></div><div className="admin-queue-tools"><span className="admin-queue-count">{filteredReturns.length} of {returns.length}</span><SearchBox value={returnsSearch} onChange={(value) => { setReturnsSearch(value); setReturnsVisibleCount(10); }} placeholder="Search returns..."/></div></div>
      <div className="admin-queue-desktop-table"><DataTable rows={filteredReturns} emptyTitle={returns.length ? "No matching return requests" : "No return requests"} columns={[
      { key: "customer", label: "Customer", render: (value) => <span className="admin-customer-cell"><strong>{value?.name || value?.email || "Customer"}</strong>{value?.email && value?.name && <small>{value.email}</small>}</span> },
      { key: "order", label: "Order", render: (value) => value?.orderNumber || "—" },
      { key: "productName", label: "Product" }, { key: "variantLabel", label: "Variant", render: (value, row) => value || row.variant?.label || "Default" }, { key: "quantity", label: "Qty" },
      { key: "reason", label: "Reason" }, { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
      { key: "actions", label: "Actions", render: (_, row) => <div className="account-actions">{row.status === "pending" && <><Button variant="secondary" onClick={() => updateReturn(row, "approved")}>Approve</Button><Button variant="danger" onClick={() => updateReturn(row, "rejected")}>Reject</Button></>}{row.status === "approved" && <Button onClick={() => updateReturn(row, "refunded")}>Mark refunded</Button>}</div> },
      ]}/></div>
      <div className="admin-queue-mobile-list">
        {displayedReturns.length ? displayedReturns.map((item, index) => <article className="admin-queue-mobile-card" key={`${idOf(item) || item.order?.orderNumber || "return"}-${index}`}>
          <div className="admin-queue-mobile-heading"><span><strong>{item.customer?.name || item.customer?.email || "Customer"}</strong>{item.customer?.email && item.customer?.name && <small>{item.customer.email}</small>}</span><StatusBadge value={item.status}/></div>
          <div className="admin-queue-mobile-product"><strong>{item.productName || "Product return"}</strong><span>{item.variantLabel || item.variant?.label || "Default"}</span></div>
          <div className="admin-queue-mobile-meta"><span><small>Order</small><strong>{item.order?.orderNumber || "—"}</strong></span><span><small>Quantity</small><strong>{item.quantity ?? "—"}</strong></span><span><small>Reason</small><strong>{item.reason || "—"}</strong></span></div>
          {item.status === "pending" && <div className="admin-queue-mobile-actions"><Button type="button" variant="secondary" onClick={() => updateReturn(item, "approved")}>Approve</Button><Button type="button" variant="danger" onClick={() => updateReturn(item, "rejected")}>Reject</Button></div>}
          {item.status === "approved" && <Button type="button" onClick={() => updateReturn(item, "refunded")}>Mark refunded</Button>}
        </article>) : <EmptyState title={returns.length ? "No matching return requests" : "No return requests"}/>}
      </div>
      {filteredReturns.length > 10 && <div className="admin-queue-pagination"><span>Showing {displayedReturns.length} of {filteredReturns.length}</span><div>{returnsVisibleCount > 10 && <Button type="button" variant="secondary" onClick={() => setReturnsVisibleCount(10)}>Show fewer</Button>}{returnsVisibleCount < filteredReturns.length && <Button type="button" variant="secondary" onClick={() => setReturnsVisibleCount((count) => Math.min(count + 10, filteredReturns.length))}>Show 10 more</Button>}</div></div>}
    </section>}
    {tab === "requests" && <section className="card panel admin-queue-panel">
      <div className="admin-queue-heading"><div><span className="admin-section-kicker">CUSTOMER DEMAND</span><h3>Product requests</h3><p>Review requested products and update their progress.</p></div><div className="admin-queue-tools"><span className="admin-queue-count">{filteredRequests.length} of {requests.length}</span><SearchBox value={requestsSearch} onChange={(value) => { setRequestsSearch(value); setRequestsVisibleCount(10); }} placeholder="Search product requests..."/></div></div>
      <div className="admin-queue-desktop-table"><DataTable rows={filteredRequests} emptyTitle={requests.length ? "No matching product requests" : "No product requests"} columns={[
      { key: "customer", label: "Customer", render: (value) => <span className="admin-customer-cell"><strong>{value?.name || value?.email || "Customer"}</strong>{value?.email && value?.name && <small>{value.email}</small>}</span> },
      { key: "name", label: "Product" }, { key: "description", label: "Details" }, { key: "quantity", label: "Qty" },
      { key: "targetPrice", label: "Target price", render: (value) => value == null ? "—" : money(value) },
      { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
      { key: "actions", label: "Update", render: (_, row) => <select className="select" value={row.status} onChange={(event) => updateRequest(row, event.target.value)}>{row.status === "new" && <option value="new" disabled>new</option>}{["reviewing", "fulfilled", "rejected"].map((status) => <option key={status} value={status}>{status}</option>)}</select> },
      ]}/></div>
      <div className="admin-queue-mobile-list">
        {displayedRequests.length ? displayedRequests.map((item, index) => <article className="admin-queue-mobile-card" key={`${idOf(item) || item.name || "request"}-${index}`}>
          <div className="admin-queue-mobile-heading"><span><strong>{item.customer?.name || item.customer?.email || "Customer"}</strong>{item.customer?.email && item.customer?.name && <small>{item.customer.email}</small>}</span><StatusBadge value={item.status}/></div>
          <div className="admin-queue-mobile-product"><strong>{item.name || "Product request"}</strong>{item.description && <span>{item.description}</span>}</div>
          <div className="admin-queue-mobile-meta"><span><small>Quantity</small><strong>{item.quantity ?? "—"}</strong></span><span><small>Target price</small><strong>{item.targetPrice == null ? "—" : money(item.targetPrice)}</strong></span></div>
          <label className="admin-queue-mobile-status"><span>Update status</span><select className="select" aria-label={`Update status for ${item.name || "product request"}`} value={item.status} onChange={(event) => updateRequest(item, event.target.value)}>{item.status === "new" && <option value="new" disabled>new</option>}{["reviewing", "fulfilled", "rejected"].map((status) => <option key={status} value={status}>{status}</option>)}</select></label>
        </article>) : <EmptyState title={requests.length ? "No matching product requests" : "No product requests"}/>}
      </div>
      {filteredRequests.length > 10 && <div className="admin-queue-pagination"><span>Showing {displayedRequests.length} of {filteredRequests.length}</span><div>{requestsVisibleCount > 10 && <Button type="button" variant="secondary" onClick={() => setRequestsVisibleCount(10)}>Show fewer</Button>}{requestsVisibleCount < filteredRequests.length && <Button type="button" variant="secondary" onClick={() => setRequestsVisibleCount((count) => Math.min(count + 10, filteredRequests.length))}>Show 10 more</Button>}</div></div>}
    </section>}
  </section>;
}
