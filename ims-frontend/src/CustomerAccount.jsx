import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Bell, Heart, LogOut, MapPin, MessageCircle, PackagePlus, RotateCcw, UserRound } from "lucide-react";
import api, { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, EmptyState, Modal, Spinner, StatusBadge, Toast, money, useToast } from "./components";
import MessageProductCard from "./MessageProductCard";
import MessageComposer from "./MessageComposer";
import MessageImage from "./MessageImage";

const idOf = (item) => item?._id || item?.id;
const list = (response) => response?.data?.data || response?.data || [];
const accountTabKeys = ["profile", "addresses", "wishlist", "recent", "orders", "messages", "returns", "requests", "notifications"];

export default function CustomerAccount() {
  const { user, updateUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState(() => {
    const requestedTab = searchParams.get("tab");
    return accountTabKeys.includes(requestedTab) ? requestedTab : "profile";
  });
  const [profile, setProfile] = useState(() => ({
    name: user?.name || "",
    email: user?.email || "",
    phone: user?.phone || "",
    currentPassword: "",
  }));
  const [addresses, setAddresses] = useState([]);
  const [orders, setOrders] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [recent, setRecent] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [thread, setThread] = useState(null);
  const [messageProducts, setMessageProducts] = useState([]);
  const [messageProductId, setMessageProductId] = useState(() => searchParams.get("productId") || "");
  const [returns, setReturns] = useState([]);
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [addressFormOpen, setAddressFormOpen] = useState(false);
  const [addressForm, setAddressForm] = useState({ label: "Home", street: "", city: "Pokhara", country: "Nepal", isDefault: false });
  const [returnForm, setReturnForm] = useState({ order: "", product: "", variantId: "", quantity: 1, reason: "" });
  const [requestForm, setRequestForm] = useState(() => ({ name: searchParams.get("product") || "", description: searchParams.get("variant") ? `Requested variant: ${searchParams.get("variant")}` : "", quantity: 1, targetPrice: "" }));
  const [currency, setCurrency] = useState(user?.currencyPreference || "NPR");
  const { toast, notify, dismiss } = useToast();
  const loadedSections = useRef(new Set());
  const inFlightSections = useRef(new Map());
  const activeLoad = useRef(0);
  function signOut() {
    logout();
    navigate("/home", { replace: true });
  }
  useEffect(() => {
    const requestedTab = searchParams.get("tab");
    setTab(accountTabKeys.includes(requestedTab) ? requestedTab : "profile");
    const requestedProduct = searchParams.get("product");
    const requestedVariant = searchParams.get("variant");
    if (requestedProduct) setRequestForm((current) => ({ ...current, name: requestedProduct, description: requestedVariant ? `Requested variant: ${requestedVariant}` : current.description }));
    setMessageProductId(searchParams.get("productId") || "");
  }, [searchParams]);

  useEffect(() => {
    setProfile((current) => ({
      ...current,
      name: user?.name ?? current.name,
      email: user?.email ?? current.email,
      phone: user?.phone ?? current.phone,
    }));
  }, [user?.name, user?.email, user?.phone]);

  async function loadSection(section, refresh = false) {
    if (section === "profile") {
      loadedSections.current.add(section);
      activeLoad.current += 1;
      setLoading(false);
      return;
    }
    if (!refresh && loadedSections.current.has(section)) {
      activeLoad.current += 1;
      setLoading(false);
      return;
    }
    const pending = inFlightSections.current.get(section);
    if (!refresh && pending) {
      const requestId = ++activeLoad.current;
      setLoading(true);
      await pending;
      if (requestId === activeLoad.current) setLoading(false);
      return;
    }

    const requestId = ++activeLoad.current;
    setLoading(true);
    let request;
    request = (async () => {
      try {
        switch (section) {
          case "addresses":
            setAddresses(list(await api.get("/account/addresses")));
            break;
          case "orders":
            setOrders(list(await api.get("/orders", { params: { limit: 100 } })));
            break;
          case "wishlist":
            setWishlist(list(await api.get("/account/wishlist")));
            break;
          case "recent":
            setRecent(list(await api.get("/account/recently-viewed")));
            break;
          case "notifications": {
            const { data } = await api.get("/account/notifications");
            setNotifications(data?.data || []);
            break;
          }
          case "messages": {
            const [threadResult, productResult] = await Promise.allSettled([
              api.get("/account/messages"),
              api.get("/public/products", { params: { limit: 100, sort: "name" } }),
            ]);
            if (threadResult.status === "rejected") throw threadResult.reason;
            setThread(threadResult.value.data?.data || null);
            if (productResult.status === "fulfilled") setMessageProducts(productResult.value.data?.data || []);
            else notify(messageOf(productResult.reason), "error");
            break;
          }
          case "returns": {
            const [orderResult, returnResult] = await Promise.all([
              api.get("/orders", { params: { limit: 100 } }),
              api.get("/account/returns"),
            ]);
            setOrders(list(orderResult));
            setReturns(list(returnResult));
            loadedSections.current.add("orders");
            break;
          }
          case "requests":
            setRequests(list(await api.get("/account/product-requests")));
            break;
          default:
            throw new Error(`Unknown account section: ${section}`);
        }
        loadedSections.current.add(section);
      } catch (error) {
        notify(error?.response?.status === 429
          ? "Account requests are temporarily limited. Please try again in a moment."
          : messageOf(error), "error");
      } finally {
        if (requestId === activeLoad.current) setLoading(false);
        if (inFlightSections.current.get(section) === request) inFlightSections.current.delete(section);
      }
    })();
    inFlightSections.current.set(section, request);
    return request;
  }
  useEffect(() => { loadSection(tab); }, [tab]);
  useEffect(() => {
    if (tab !== "messages") return undefined;
    let active = true;
    const refreshMessages = async () => {
      try {
        const { data } = await api.get("/account/messages");
        if (active) {
          const nextThread = data?.data || null;
          setThread((current) => current?.updatedAt === nextThread?.updatedAt ? current : nextThread);
        }
      } catch (error) {
        if (active) notify(messageOf(error), "error");
      }
    };
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshMessages();
    };
    const interval = window.setInterval(refreshWhenVisible, 15000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [tab]);

  async function saveProfile(event) {
    event.preventDefault(); setBusy(true);
    try {
      const payload = { ...profile };
      if (payload.email === user?.email) {
        delete payload.email;
        delete payload.currentPassword;
      }
      else if (!payload.currentPassword) {
        notify("Enter your current password to change your email", "error");
        setBusy(false);
        return;
      }
      const response = await api.patch("/account/profile", payload);
      const current = response.data?.data || response.data;
      updateUser(current); setProfile((value) => ({ ...value, currentPassword: "" })); notify("Profile updated");
    } catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function addAddress(event) {
    event.preventDefault(); setBusy(true);
    try { await api.post("/account/addresses", addressForm); setAddressForm({ label: "Home", street: "", city: "Pokhara", country: "Nepal", isDefault: false }); setAddressFormOpen(false); notify("Address saved"); await loadSection("addresses", true); }
    catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function removeAddress(address) {
    try { await api.delete(`/account/addresses/${idOf(address)}`); setAddresses((rows) => rows.filter((item) => idOf(item) !== idOf(address))); notify("Address removed"); }
    catch (error) { notify(messageOf(error), "error"); }
  }
  async function markRead(notification) {
    try {
      const { data } = await api.patch(`/account/notifications/${idOf(notification)}/read`);
      setNotifications((rows) => rows.map((row) => idOf(row) === idOf(notification) ? data.data : row));
    } catch (error) { notify(messageOf(error), "error"); }
  }
  async function sendMessage(message) {
    setBusy(true);
    try {
      const { data } = await api.post("/account/messages", message);
      setThread(data.data);
    } finally { setBusy(false); }
  }
  async function createReturn(event) {
    event.preventDefault(); setBusy(true);
    try { const payload = { ...returnForm, quantity: Number(returnForm.quantity) }; if (!payload.variantId) delete payload.variantId; await api.post("/account/returns", payload); setReturnForm({ order: "", product: "", variantId: "", quantity: 1, reason: "" }); notify("Return request submitted"); await loadSection("returns", true); }
    catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function createRequest(event) {
    event.preventDefault(); setBusy(true);
    const payload = { ...requestForm, quantity: Number(requestForm.quantity) };
    if (payload.targetPrice === "") delete payload.targetPrice; else payload.targetPrice = Number(payload.targetPrice);
    try { await api.post("/account/product-requests", payload); setRequestForm({ name: "", description: "", quantity: 1, targetPrice: "" }); notify("Product request sent"); await loadSection("requests", true); }
    catch (error) { notify(messageOf(error), "error"); }
    finally { setBusy(false); }
  }
  async function saveCurrency(event) {
    const value = event.target.value;
    setCurrency(value);
    try { await api.put("/account/settings/currency", { currencyPreference: value }); notify("Currency preference saved"); }
    catch (error) { notify(messageOf(error), "error"); }
  }

  const tabs = [
    ["profile", "Profile", UserRound], ["addresses", "Addresses", MapPin], ["wishlist", "Wishlist", Heart],
    ["recent", "Recently viewed", PackagePlus], ["orders", "Order history", RotateCcw], ["messages", "Messages", MessageCircle],
    ["returns", "Returns", RotateCcw], ["requests", "Product requests", PackagePlus], ["notifications", "Notifications", Bell],
  ];
  return <section className="store-account-page">
    <Toast toast={toast} dismiss={dismiss}/>
    <div className="store-account-heading"><div><span className="store-eyebrow">CUSTOMER ACCOUNT</span><h1>Welcome, {user?.name || "Customer"}</h1><p>Manage your profile, orders and store preferences.</p></div><div className="store-account-heading-actions"><Link to="/my-orders" className="store-text-link">View order history</Link><Button type="button" variant="secondary" onClick={signOut}><LogOut size={15}/><span>Log out</span></Button></div></div>
    <nav className="account-tabs" aria-label="Account sections">{tabs.map(([key, label, Icon]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}><Icon size={16}/>{label}{key === "notifications" && notifications.some((item) => !item.readAt) && <i/>}</button>)}</nav>
    {loading ? <Spinner/> : <div className="store-account-content">
      {tab === "profile" && <section className="card panel"><h2>My profile</h2><p className="muted">Manage your profile, verified contact details and preferences.</p><form onSubmit={saveProfile}><div className="form-grid">{[["name", "Full name"], ["email", `Email address · ${user?.emailVerified ? "verified" : "not verified"}`]].map(([key, label]) => <label className="field" key={key}><span>{label}</span><input type={key === "email" ? "email" : "text"} required value={profile[key]} onChange={(event) => setProfile({ ...profile, [key]: event.target.value })}/></label>)}<div className="field"><span>Phone number · {user?.phoneVerified ? "verified" : "not verified"}</span><input type="tel" value={profile.phone} disabled aria-describedby="profile-phone-help"/><Link className="store-text-link" to="/verify-phone" state={{ from: "/account?tab=profile", allowReverify: true }} id="profile-phone-help">{user?.phoneVerified ? "Change number with SMS verification" : "Verify number with SMS"}</Link></div></div>{profile.email !== user?.email && <label className="field"><span>Current password (required to change email)</span><input required type="password" autoComplete="current-password" value={profile.currentPassword} onChange={(event) => setProfile({ ...profile, currentPassword: event.target.value })}/></label>}<label className="field"><span>Preferred currency</span><select value={currency} onChange={saveCurrency}><option value="NPR">NPR — Nepalese rupee</option><option value="INR">INR — Indian rupee</option><option value="USD">USD — US dollar</option></select></label><Button disabled={busy}>{busy ? "Saving..." : "Save profile"}</Button></form></section>}
      {tab === "addresses" && <>
        <section className="card panel">
          <div className="panel-title"><h2>Saved addresses</h2><Button type="button" onClick={() => setAddressFormOpen(true)}>Add an address</Button></div>
          {addresses.length ? addresses.map((address) => <div className="account-row" key={idOf(address)}><div><b>{address.label || "Address"}</b>{address.isDefault && <span className="account-default">Default</span>}<p>{address.street}, {address.city}, {address.country}</p></div><div className="account-actions">{!address.isDefault && <Button variant="secondary" onClick={async () => { try { await api.patch(`/account/addresses/${idOf(address)}/default`); await loadSection("addresses", true); } catch (error) { notify(messageOf(error), "error"); } }}>Make default</Button>}<Button variant="danger" onClick={() => removeAddress(address)}>Remove</Button></div></div>) : <EmptyState title="No saved addresses"/>}
        </section>
        {addressFormOpen && <Modal title="Add an address" onClose={() => setAddressFormOpen(false)}>
          <form onSubmit={addAddress}>
            <label className="field"><span>Label</span><input value={addressForm.label} onChange={(event) => setAddressForm({ ...addressForm, label: event.target.value })}/></label>
            <label className="field"><span>Street address</span><input required value={addressForm.street} onChange={(event) => setAddressForm({ ...addressForm, street: event.target.value })}/></label>
            <div className="form-grid">
              <label className="field"><span>City</span><input value={addressForm.city} onChange={(event) => setAddressForm({ ...addressForm, city: event.target.value })}/></label>
              <label className="field"><span>Phone</span><input value={addressForm.phone || ""} onChange={(event) => setAddressForm({ ...addressForm, phone: event.target.value })}/></label>
            </div>
            <label className="account-check"><input type="checkbox" checked={addressForm.isDefault} onChange={(event) => setAddressForm({ ...addressForm, isDefault: event.target.checked })}/>Set as default</label>
            <Button disabled={busy}>{busy ? "Saving..." : "Save address"}</Button>
          </form>
        </Modal>}
      </>}
      {tab === "wishlist" && <ProductList title="Your wishlist" rows={wishlist} empty="Your wishlist is empty" onRemove={async (product) => { try { await api.delete(`/account/wishlist/${idOf(product)}`); setWishlist((rows) => rows.filter((item) => idOf(item) !== idOf(product))); } catch (error) { notify(messageOf(error), "error"); } }}/>}
      {tab === "recent" && <ProductList title="Recently viewed" rows={recent} empty="Products you view will appear here"/>}
      {tab === "orders" && <section className="card table-panel"><div className="panel-title"><h2>Order history</h2><Link to="/my-orders">View details →</Link></div>{orders.length ? orders.map((order) => <div className="account-row" key={idOf(order)}><div><b>{order.orderNumber}</b><p>{new Date(order.createdAt).toLocaleDateString()} · {money(order.total)}</p></div><StatusBadge value={order.status}/><Link to={`/my-orders/${idOf(order)}`}>View order</Link></div>) : <EmptyState title="No orders yet" text="Browse the store to place your first order."/>}</section>}
      {tab === "messages" && <div className="card panel"><h2>Store messages</h2><div className="account-messages">{thread?.messages?.length ? thread.messages.map((message) => <div className={`account-message ${message.role === "admin" ? "reply" : ""}`} key={idOf(message)}><b>{message.role === "admin" ? "NK Gupta Stores" : "You"}</b><p>{message.body}</p>{message.product && <MessageProductCard product={message.product} />}{message.imageUrl && <MessageImage imageUrl={message.imageUrl}/>}<small>{new Date(message.createdAt).toLocaleString()}</small></div>) : <EmptyState title="No messages yet" text="Send us a message if you need help with an order."/>}</div><MessageComposer key={messageProductId || "customer-message"} products={messageProducts} initialProductId={messageProductId} busy={busy} onSend={sendMessage} onError={notify} placeholder="Write a message to our team" submitLabel="Send message"/></div>}
      {tab === "returns" && <div className="account-two-col"><section className="card panel"><h2>Return requests</h2>{returns.length ? returns.map((item) => <div className="account-row" key={idOf(item)}><div><b>{item.productName}{item.variantLabel ? ` · ${item.variantLabel}` : ""}</b><p>{item.order?.orderNumber} · Qty {item.quantity}</p></div><StatusBadge value={item.status}/></div>) : <EmptyState title="No return requests"/>}</section><section className="card panel"><h2>Request a return</h2><form onSubmit={createReturn}><label className="field"><span>Delivered order</span><select required value={returnForm.order} onChange={(event) => setReturnForm({ ...returnForm, order: event.target.value, product: "", variantId: "" })}><option value="">Select an order</option>{orders.filter((order) => order.status === "delivered").map((order) => <option key={idOf(order)} value={idOf(order)}>{order.orderNumber}</option>)}</select></label><label className="field"><span>Product variant</span><select required value={returnForm.variantId || returnForm.product} onChange={(event) => { const item = orders.find((order) => idOf(order) === returnForm.order)?.items?.find((row) => String(row.variantId || idOf(row.variant) || idOf(row.product)) === event.target.value); setReturnForm({ ...returnForm, product: idOf(item?.product), variantId: item?.variantId || idOf(item?.variant) || "" }); }}><option value="">Select an item</option>{orders.find((order) => idOf(order) === returnForm.order)?.items?.map((item, index) => { const variantId = item.variantId || idOf(item.variant); const attributes = item.variantAttributes || item.variant?.attributes || {}; const label = item.variantLabel || item.variant?.label || Object.values(attributes).filter(Boolean).join(" · "); return <option key={`${variantId || idOf(item.product)}-${index}`} value={variantId || idOf(item.product)}>{item.name}{label ? ` · ${label}` : ""}</option>; })}</select></label><label className="field"><span>Quantity</span><input required type="number" min="1" value={returnForm.quantity} onChange={(event) => setReturnForm({ ...returnForm, quantity: event.target.value })}/></label><label className="field"><span>Reason</span><textarea required value={returnForm.reason} onChange={(event) => setReturnForm({ ...returnForm, reason: event.target.value })}/></label><Button disabled={busy}>Submit return request</Button></form></section></div>}
      {tab === "requests" && <div className="account-two-col"><section className="card panel"><h2>Requested products</h2>{requests.length ? requests.map((item) => <div className="account-row" key={idOf(item)}><div><b>{item.name}</b><p>Quantity {item.quantity} · {item.description}</p></div><StatusBadge value={item.status}/></div>) : <EmptyState title="No product requests"/>}</section><section className="card panel"><h2>Request a product</h2><form onSubmit={createRequest}><label className="field"><span>Product name</span><input required value={requestForm.name} onChange={(event) => setRequestForm({ ...requestForm, name: event.target.value })}/></label><label className="field"><span>Details</span><textarea value={requestForm.description} onChange={(event) => setRequestForm({ ...requestForm, description: event.target.value })}/></label><div className="form-grid"><label className="field"><span>Quantity</span><input type="number" min="1" value={requestForm.quantity} onChange={(event) => setRequestForm({ ...requestForm, quantity: event.target.value })}/></label><label className="field"><span>Target unit price (NPR)</span><input type="number" min="0" step="0.01" value={requestForm.targetPrice} onChange={(event) => setRequestForm({ ...requestForm, targetPrice: event.target.value })}/></label></div><Button disabled={busy}>Send product request</Button></form></section></div>}
      {tab === "notifications" && <section className="card panel"><h2>Notifications</h2>{notifications.length ? notifications.map((item) => <div className={`account-row ${item.readAt ? "" : "unread"}`} key={idOf(item)}><div><b>{item.message}</b><p>{new Date(item.createdAt).toLocaleString()}</p></div>{!item.readAt && <Button variant="secondary" onClick={() => markRead(item)}>Mark read</Button>}</div>) : <EmptyState title="No notifications"/>}</section>}
    </div>}
  </section>;
}

function ProductList({ title, rows, empty, onRemove }) {
  return <section className="card panel"><h2>{title}</h2>{rows.length ? <div className="account-product-list">{rows.map((product) => <div className="account-product" key={idOf(product)}><Link to={`/products/${idOf(product)}`}><b>{product.name}</b><small>{product.brand} · {money(product.sellingPrice)}</small></Link>{onRemove && <Button variant="danger" onClick={() => onRemove(product)}>Remove</Button>}</div>)}</div> : <EmptyState title={empty}/>}</section>;
}
