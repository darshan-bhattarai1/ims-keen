import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowLeft, ArrowUpRight, BarChart3, Boxes, Check, ChevronDown, CircleDollarSign,
  ClipboardCheck, ClipboardList, CreditCard, Download, Flame, GitCompareArrows, LayoutDashboard, LogOut,
  Menu, Package, Plus, Printer, Search, Settings, ShoppingBag, ShoppingCart, Star, Truck, Users, X
} from "lucide-react";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api, { messageOf } from "./api";
import { useAuth } from "./auth";
import { Button, DataTable, EmptyState, Modal, SearchBox, Spinner, StatCard, StatusBadge, Toast, money, useToast } from "./components";

const ADMIN_LINKS = [
  ["Overview", [["Dashboard", "/admin", LayoutDashboard], ["Products", "/admin/products", Package], ["Categories", "/admin/categories", Boxes], ["Inventory", "/admin/inventory", Activity], ["Orders", "/admin/orders", ClipboardList], ["Purchases", "/admin/purchase-orders", ClipboardCheck]]],
  ["Management", [["Suppliers", "/admin/suppliers", Truck], ["Customers", "/admin/customers", Users], ["Reports", "/admin/reports", BarChart3], ["Feedback", "/admin/feedback", Star]]],
  ["System", [["Settings", "/admin/settings", Settings]]]
];
const CUSTOMER_LINKS = [["Shop", [["Products", "/shop", ShoppingBag], ["Cart", "/cart", ShoppingCart], ["My orders", "/my-orders", ClipboardList]]]];
const SUPPLIER_LINKS = [["Workspace", [["My products", "/supplier/products", Package], ["Sales orders", "/supplier/orders", ClipboardList], ["Purchase requests", "/supplier/purchase-orders", ClipboardCheck], ["Profile", "/supplier/profile", Settings]]]];
const BRAND_COLORS = ["#b91c1c", "#405579", "#e7a34d", "#55a478", "#8b70c3"];
const unwrap = (result) => {
  const data = result?.data ?? result;
  return Array.isArray(data) ? data : data?.data ?? data?.results ?? data?.items ?? data?.[Object.keys(data || {}).find((key) => Array.isArray(data[key]))] ?? [];
};
const idOf = (item) => item?._id || item?.id;
const val = (item, ...keys) => keys.map((key) => item?.[key]).find((entry) => entry !== undefined && entry !== null);
const productPrice = (product) => Number(product?.sellingPrice ?? product?.price ?? 0);
const apiOrigin = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/api\/?$/, "");
const FALLBACK_IMAGE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180" viewBox="0 0 320 180"><rect width="320" height="180" fill="#f3f4f6"/><path d="M126 111h68l-8-42h-52z" fill="#d1d5db"/><path d="M144 69V50h32v19" fill="none" stroke="#9ca3af" stroke-width="5"/><text x="160" y="146" text-anchor="middle" fill="#6b7280" font-family="Arial" font-size="12">NK Gupta Stores</text></svg>')}`;
const productImage = (product) => {
  const image = product?.imageUrl || product?.image || "";
  return image && image.startsWith("/") ? `${apiOrigin}${image}` : image;
};
const roleHome = (role) => role === "admin" ? "/admin" : role === "supplier" ? "/supplier/products" : role === "customer" ? "/shop" : "/";
const isAdmin = (user) => user?.role === "admin";

function Guard({ roles }) {
  const { user, ready } = useAuth();
  const location = useLocation();
  if (!ready) return <Spinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <NotAllowed role={user.role} />;
  return <Outlet />;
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
  const links = user?.role === "admin" ? ADMIN_LINKS : user?.role === "supplier" ? SUPPLIER_LINKS : CUSTOMER_LINKS;
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  return <div className="app-shell">
    {open && <div className="mobile-shade" onClick={() => setOpen(false)} />}
    <aside className={`sidebar ${open ? "open" : ""}`}>
      <Link to={roleHome(user?.role)} className="brand-lockup" style={{ textDecoration: "none" }}>
        <div className="brand-mark">NK</div><div><div className="brand-name">NK Gupta Stores</div><div className="brand-caption">INVENTORY MANAGEMENT</div></div>
      </Link>
      {links.map(([section, entries]) => <div key={section}><div className="nav-label">{section}</div>{entries.map(([label, path, Icon]) =>
        <Link key={path} to={path} onClick={() => setOpen(false)} className={`nav-link ${location.pathname === path || (path !== roleHome(user?.role) && location.pathname.startsWith(`${path}/`)) ? "active" : ""}`}><Icon size={17} />{label}</Link>
      )}</div>)}
      <div className="sidebar-bottom">
        <button className="nav-link" onClick={() => { logout(); navigate("/"); }} style={{ border: 0, background: "transparent", width: "100%" }}><LogOut size={17} />Sign out</button>
        <div className="brand-caption" style={{ padding: "10px" }}>Pokhara, Nepal · NPR</div>
      </div>
    </aside>
    <main className="main-area">
      <header className="topbar">
        <div className="topbar-left"><button onClick={() => setOpen(true)} className="icon-btn mobile-toggle"><Menu size={20} /></button><h1>{title}</h1></div>
        <div className="topbar-right">
          {isAdmin(user) && <SearchBox value={query} onChange={(v) => setQuery(v)} onKeyDown={(e) => { if (e.key === "Enter" && query.trim()) navigate(`/admin/products?search=${encodeURIComponent(query.trim())}`); }} placeholder="Search products..." />}
          <div className="user-chip"><div className="avatar">{(user?.name || "N").slice(0, 1).toUpperCase()}</div><span className="user-text">{user?.name || user?.email || user?.role}</span><ChevronDown size={14} color="#9aa1ad" /></div>
        </div>
      </header>
      <div className="content">{children}</div>
    </main>
  </div>;
}

function Landing() {
  const { user } = useAuth();
  if (user) return <Navigate to={roleHome(user.role)} replace />;
  return <div className="landing">
    <nav className="landing-nav"><Link className="brand-lockup" to="/" style={{ padding: 0, textDecoration: "none" }}><div className="brand-mark">NK</div><span className="brand-name">NK Gupta Stores</span></Link><div style={{ display: "flex", gap: 9 }}><Link to="/login"><Button variant="secondary">Sign in</Button></Link><Link to="/register"><Button>Create account <ArrowUpRight size={15} /></Button></Link></div></nav>
    <section className="landing-hero">
      <div><span className="eyebrow">WHOLESALE KITCHENWARE · POKHARA</span><h1>Everything for your kitchen, under one roof.</h1><p>NK Gupta Stores brings trusted kitchenware brands to retailers and households across Nepal. Browse our collection and manage every order with ease.</p><div style={{ display: "flex", gap: 10, marginTop: 23 }}><Link to="/register"><Button>Explore products <ArrowUpRight size={16} /></Button></Link><Link to="/login"><Button variant="secondary">Sign in</Button></Link></div></div>
      <div className="brand-cards"><div className="brand-card"><b>NK Gold</b><p>Reliable essentials with a golden standard of quality.</p></div><div className="brand-card"><b>Action Flame</b><p>Practical cookware made for everyday performance.</p></div><div className="brand-card" style={{ gridColumn: "1 / -1", minHeight: 100 }}><span className="eyebrow">SERVING POKHARA</span><p style={{ marginTop: 5 }}>Wholesale orders · Friendly support · NPR pricing</p></div></div>
    </section>
  </div>;
}

function AuthPage({ register = false }) {
  const { login, register: signUp } = useAuth();
  const [role, setRole] = useState(register ? "customer" : "admin");
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const put = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const current = register ? await signUp({ ...form, companyName: form.businessName || undefined, role, address: form.address || "Pokhara, Nepal" }) : await login({ ...form, role });
      if (current) navigate(location.state?.from || roleHome(current.role || role), { replace: true });
      else navigate("/login", { replace: true });
    } catch (e) { setError(messageOf(e)); } finally { setBusy(false); }
  }
  const roles = register ? [["customer", "Customer"], ["supplier", "Supplier"]] : [["admin", "Admin"], ["supplier", "Supplier"], ["customer", "Customer"]];
  return <div className="auth-page">
    <section className="auth-brand"><div className="brand-lockup" style={{ padding: 0, marginBottom: 60 }}><div className="brand-mark" style={{ background: "#fff", color: "#b91c1c" }}>NK</div><div className="brand-name" style={{ color: "white" }}>NK Gupta Stores</div></div><h1>Wholesale made simple.</h1><p>Browse products, manage your inventory, and keep every order moving. Proudly serving Pokhara and beyond.</p><div style={{ display: "flex", gap: 10, marginTop: 18 }}><span className="badge" style={{ background: "#ffffff20", color: "white" }}>NK Gold</span><span className="badge" style={{ background: "#ffffff20", color: "white" }}>Action Flame</span></div></section>
    <section className="auth-box">
      <Link className="muted" to="/" style={{ textDecoration: "none" }}>← Back to home</Link><h2 style={{ marginTop: 32 }}>{register ? "Create your account" : "Welcome back"}</h2><p className="muted">{register ? "Choose your account type to get started." : "Sign in to your NK Gupta Stores workspace."}</p>
      <div className="tabs">{roles.map(([id, label]) => <button key={id} className={`tab ${role === id ? "active" : ""}`} onClick={() => setRole(id)}>{label}</button>)}</div>
      <form onSubmit={submit}>
        {register && <label className="field"><span>Full name</span><input required value={form.name || ""} onChange={(e) => put("name", e.target.value)} placeholder="Your full name" minLength={2} /></label>}
        <label className="field"><span>Email address</span><input required type="email" autoComplete="email" value={form.email || ""} onChange={(e) => put("email", e.target.value)} placeholder="you@example.com" /></label>
        {register && <><label className="field"><span>Phone number</span><input required value={form.phone || ""} onChange={(e) => put("phone", e.target.value)} placeholder="+977 98XXXXXXXX" /></label>{role === "supplier" && <label className="field"><span>Business name</span><input required value={form.businessName || ""} onChange={(e) => put("businessName", e.target.value)} placeholder="Your business name" /></label>}</>}
        <label className="field"><span>Password</span><input required type="password" autoComplete={register ? "new-password" : "current-password"} minLength={8} value={form.password || ""} onChange={(e) => put("password", e.target.value)} placeholder="At least 8 characters" /></label>
        {error && <div className="callout" style={{ background: "#fff0f0", color: "#a21c1c" }}>{error}</div>}
        <Button type="submit" disabled={busy} className="w-full" style={{ width: "100%", marginTop: 5 }}>{busy ? "Please wait..." : register ? "Create account" : "Sign in"}</Button>
      </form>
      <p className="muted" style={{ marginTop: 19, textAlign: "center" }}>{register ? "Already registered? " : "New to NK Gupta Stores? "}<Link to={register ? "/login" : "/register"} style={{ color: "#b91c1c", fontWeight: 700 }}>{register ? "Sign in" : "Create account"}</Link></p>
      {!register && import.meta.env.DEV && <small className="muted" style={{ display: "block", textAlign: "center", marginTop: 23 }}>Demo admin: admin@example.com / Admin123!</small>}
    </section>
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
  return <><Toast toast={toast} dismiss={dismiss} /><div className="page-heading"><div><h2>Good day, welcome back</h2><div className="muted">Here’s what’s happening with your store today.</div></div><div className="muted">{new Date().toLocaleDateString("en-NP", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div></div>
    <div className="stat-grid">
      <StatCard label="Total revenue" value={money(val(stats, "totalRevenue", "revenue"))} note="Across all completed sales" icon={CircleDollarSign} />
      <StatCard label="New orders" value={val(stats, "newOrders", "orderCount") ?? "0"} note="Orders awaiting action" icon={ClipboardList} />
      <StatCard label="Active products" value={val(stats, "activeProducts", "productCount") ?? "0"} note="Listed in your catalogue" icon={Package} />
      <StatCard label="Active customers" value={val(stats, "activeCustomers", "customerCount") ?? "0"} note="Registered store customers" icon={Users} />
    </div>
    {reorderAlerts.length > 0 && <section className="card panel reorder-alerts"><div className="panel-title"><h3><AlertTriangle size={16}/> Reorder threshold alerts</h3><Link to="/admin/inventory" className="muted">Review inventory →</Link></div><div className="alert-list">{reorderAlerts.slice(0, 5).map((product) => <div className="detail-row" key={idOf(product)}><span>{product.name} · {product.sku}</span><StatusBadge value={`${product.stock} / threshold ${product.minStock}`}/></div>)}</div></section>}
    <div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Monthly sales</h3><small>NK Gold & Action Flame</small></div><div className="chart">{sales.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={sales}><defs><linearGradient id="redFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#b91c1c" stopOpacity={.18}/><stop offset="100%" stopColor="#b91c1c" stopOpacity={0}/></linearGradient><linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#405579" stopOpacity={.14}/><stop offset="100%" stopColor="#405579" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="nkGold" name="NK Gold" stroke="#b91c1c" fill="url(#redFill)" strokeWidth={2}/><Area type="monotone" dataKey="actionFlame" name="Action Flame" stroke="#405579" fill="url(#blueFill)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="Sales data will appear here" text="Sales reports populate as orders are completed."/>}</div></section>
      <section className="card panel"><div className="panel-title"><h3>Stock by category</h3><small>Current inventory units</small></div><div className="chart">{stock.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stock} dataKey="stock" nameKey="name" cx="50%" cy="48%" innerRadius={58} outerRadius={90} paddingAngle={3}>{stock.map((_, i) => <Cell key={i} fill={BRAND_COLORS[i % BRAND_COLORS.length]}/>)}</Pie><Tooltip/><LegendCustom data={stock}/></PieChart></ResponsiveContainer> : <EmptyState title="No stock summary yet" />}</div></section></div>
    <div className="grid-2"><section className="card table-panel"><div className="panel panel-title" style={{ marginBottom: 0 }}><h3>Recent orders</h3><Link to="/admin/orders" className="muted" style={{ textDecoration: "none" }}>View all →</Link></div><DataTable columns={[{ key: "orderNumber", label: "Order" }, { key: "customer", label: "Customer", render: (v, row) => val(v, "name") || row.customerName || "—" }, { key: "total", label: "Amount", render: (v, row) => money(v ?? row.totalAmount) }, { key: "status", label: "Status", render: (v) => <StatusBadge value={v}/> }]} rows={orders.slice(0, 5)} /></section>
      <section className="card table-panel"><div className="panel panel-title" style={{ marginBottom: 0 }}><h3>Recent feedback</h3><Link to="/admin/feedback" className="muted" style={{ textDecoration: "none" }}>View all →</Link></div><DataTable columns={[{ key: "user", label: "Customer", render: (v, row) => val(v, "name") || row.customerName || "Customer" }, { key: "rating", label: "Rating", render: (v) => <span style={{ color: "#d69227" }}>★ {v || "—"}</span> }, { key: "comment", label: "Feedback", render: (v) => <span style={{ whiteSpace: "normal" }}>{v || "—"}</span> }]} rows={feedback.slice(0, 5)} /></section></div>
  </>;
}
function LegendCustom({ data }) { return <div style={{ display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 13, fontSize: 10, color: "#667085" }}>{data.slice(0, 5).map((item, i) => <span key={i}><i style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: BRAND_COLORS[i], marginRight: 5 }}/>{item.name}</span>)}</div>; }

const RESOURCE_CONFIG = {
  products: { title: "Products", singular: "Product", icon: Package, fields: [["name", "Product name", "text"], ["sku", "SKU", "text"], ["brand", "Brand", "select", ["NK Gold", "Action Flame"]], ["category", "Category", "text"], ["supplier", "Supplier", "supplier"], ["costPrice", "Cost price (NPR)", "number"], ["sellingPrice", "Selling price (NPR)", "number"], ["stock", "Stock quantity", "number"], ["minOrderQuantity", "Minimum order", "number"], ["minStock", "Low-stock threshold", "number"], ["availabilityStatus", "Availability", "select", ["in-stock", "pre-order"]]] },
  categories: { title: "Categories", singular: "Category", icon: Boxes, fields: [["name", "Category name", "text"], ["description", "Description", "text"]] },
  customers: { title: "Customers", singular: "Customer", icon: Users, fields: [["name", "Full name", "text"], ["email", "Email", "email"], ["phone", "Phone (+977)", "tel"], ["address", "Address, Pokhara", "text"], ["password", "Temporary password", "password"]] },
  suppliers: { title: "Suppliers", singular: "Supplier", icon: Truck, fields: [["name", "Contact name", "text"], ["companyName", "Business name", "text"], ["email", "Email", "email"], ["phone", "Phone (+977)", "tel"], ["address", "Address, Pokhara", "text"], ["password", "Temporary password", "password"]] }
};

function ResourcePage({ type, readOnly = false }) {
  const config = RESOURCE_CONFIG[type]; const Icon = config.icon;
  const location = useLocation();
  const navigate = useNavigate();
  const [rows, setRows] = useState([]); const [categories, setCategories] = useState([]); const [suppliers, setSuppliers] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(() => new URLSearchParams(location.search).get("search") || ""); const [modal, setModal] = useState(null); const [form, setForm] = useState({}); const [busy, setBusy] = useState(false); const [filter, setFilter] = useState(""); const [categoryFilter, setCategoryFilter] = useState(""); const [compareIds, setCompareIds] = useState([]); const { toast, notify, dismiss } = useToast();
  const endpoint = `/${type}`;
  const load = () => { setLoading(true); api.get(endpoint, { params: { search, brand: filter || undefined, page: 1, limit: 100 } }).then((r) => setRows(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); if (type === "products" && !readOnly) Promise.all([api.get("/categories", { params: { limit: 100 } }), api.get("/suppliers", { params: { limit: 100 } })]).then(([categoryResult, supplierResult]) => { setCategories(unwrap(categoryResult)); setSuppliers(unwrap(supplierResult)); }).catch((e) => notify(messageOf(e), "error")); }, [type, readOnly]);
  useEffect(() => { setSearch(new URLSearchParams(location.search).get("search") || ""); }, [location.search]);
  const filtered = rows.filter((row) => {
    const q = search.toLowerCase(); const text = `${row.name || ""} ${row.sku || ""} ${row.email || ""} ${row.brand || ""} ${row.businessName || ""}`.toLowerCase();
    const categoryName = val(row.category, "name") || row.category;
    return text.includes(q) && (!filter || (type === "products" ? row.brand === filter : true)) && (!categoryFilter || categoryName === categoryFilter);
  });
  const edit = (row) => { setForm(row ? { ...row, category: row.category?._id || row.category, supplier: row.supplier?._id || row.supplier } : { stock: 0, costPrice: 0, minOrderQuantity: 1, minStock: 5, availabilityStatus: "in-stock" }); setModal(row || {}); };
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
      const payload = { ...form };
      if (!payload.password) delete payload.password;
      config.fields.filter((f) => f[2] === "number").forEach(([key]) => { if (payload[key] !== "") payload[key] = Number(payload[key]); });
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
  const stockStatus = (row) => (row.stock ?? row.quantity ?? 0) <= 0 ? "Out of stock" : (row.stock ?? row.quantity) <= (row.minStock || 5) ? "Low stock" : "In stock";
  const columns = type === "products" ? [
    { key: "name", label: "Product", render: (v, row) => <div style={{ display: "flex", gap: 10, alignItems: "center" }}>{productImage(row) ? <img src={productImage(row)} alt="" onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }} style={{ width: 34, height: 34, borderRadius: 6, objectFit: "cover" }}/> : <div className="avatar"><Package size={15}/></div>}<div><b style={{ color: "#323a47" }}>{v}</b><div className="muted" style={{ fontSize: 10 }}>{row.sku || "No SKU"}</div></div></div> },
    { key: "brand", label: "Brand" }, { key: "category", label: "Category", render: (v) => val(v, "name") || v || "—" }, { key: "sellingPrice", label: "Price", render: (v, row) => money(v ?? row.price) }, { key: "stock", label: "Stock", render: (v, row) => <><b>{v ?? row.quantity ?? 0}</b><div style={{ marginTop: 3 }}><StatusBadge value={stockStatus(row)}/></div></> },
    { key: "availabilityStatus", label: "Availability", render: (v, row) => <StatusBadge value={v || "in-stock"}/> },
    { key: "actions", label: "", render: (_, row) => <div style={{ display: "flex", gap: 4 }}><Button variant="ghost" onClick={(e) => { e.stopPropagation(); toggleCompare(row); }}><GitCompareArrows size={14}/>{compareIds.includes(idOf(row)) ? "Selected" : "Compare"}</Button><Button variant="ghost" onClick={(e) => { e.stopPropagation(); navigate(`/admin/products/${idOf(row)}/edit`); }}>Edit</Button></div> }
  ] : type === "categories" ? [
    { key: "name", label: "Category" }, { key: "description", label: "Description" }, { key: "productCount", label: "Products", render: (v) => v ?? "—" }, { key: "actions", label: "", render: (_, row) => <Button variant="ghost" onClick={() => edit(row)}>Edit</Button> }
  ] : [
    { key: "name", label: "Name", render: (v, row) => v || row.businessName || "—" }, { key: "email", label: "Email" }, { key: "phone", label: "Phone" }, { key: type === "suppliers" ? "productCount" : "orderCount", label: type === "suppliers" ? "Products" : "Orders", render: (v) => v ?? "—" }, ...(type === "customers" ? [{ key: "totalSpent", label: "Total spent", render: (v) => money(v) }] : []), { key: "isActive", label: "Status", render: (v, row) => <StatusBadge value={(v ?? row.active) === false ? "inactive" : "active"}/> }, { key: "actions", label: "Actions", render: (_, row) => <Button variant="ghost" onClick={() => { setForm(row); setModal(row); }}>Edit</Button> }
  ];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>{config.title}</h2><div className="muted">Manage your store {config.title.toLowerCase()}.</div></div>{!readOnly && <Button onClick={() => type === "products" ? navigate("/admin/products/new") : edit(null)}><Plus size={15}/>Add {config.singular}</Button>}</div>
    {!readOnly && type !== "categories" && <div className="stat-grid" style={{ gridTemplateColumns: "repeat(2,minmax(0,1fr))", maxWidth: 520 }}><StatCard label={`Total ${config.title.toLowerCase()}`} value={rows.length}/><StatCard label="Active" value={rows.filter((r) => (r.isActive ?? r.active) !== false).length}/></div>}
    <section className="card panel table-panel"><div className="toolbar"><SearchBox value={search} onChange={(v) => setSearch(v)} placeholder={`Search ${config.title.toLowerCase()}...`}/>{type === "products" && !readOnly && <><select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select><select className="select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}><option value="">All categories</option>{categories.map((category) => <option value={category.name} key={idOf(category)}>{category.name}</option>)}</select></>}</div>
      {type === "categories" && !loading ? (filtered.length ? <div className="product-grid category-grid">{filtered.map((category) => <article className="card product-card" key={idOf(category)}><div className="product-image">{productImage(category) ? <img src={productImage(category)} alt={category.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Boxes size={34}/>}</div><h3>{category.name}</h3><div className="product-meta" style={{ minHeight: 34 }}>{category.description || "Kitchenware category"}</div><div className="product-card-bottom"><span className="muted">{category.productCount ?? 0} products</span><div style={{ display: "flex", gap: 5 }}><Button variant="secondary" onClick={() => edit(category)}>Edit</Button><Button variant="danger" onClick={async () => { if (!window.confirm(`Delete ${category.name}?`)) return; try { await api.delete(`${endpoint}/${idOf(category)}`); notify("Category deleted"); load(); } catch (e) { notify(messageOf(e), "error"); } }}>Delete</Button></div></div></article>)}</div> : <EmptyState title="No categories found"/>) : <DataTable columns={readOnly ? columns.filter((col) => col.key !== "actions") : columns.map((col) => col.key === "actions" && ["customers", "suppliers"].includes(type) ? { ...col, render: (_, row) => <div style={{ display: "flex", gap: 5 }}><Button variant="ghost" onClick={() => { setForm(row); setModal(row); }}>Edit</Button><Button variant="danger" onClick={() => activate(row)}>{(row.isActive ?? row.active) === false ? "Activate" : "Deactivate"}</Button></div> } : col)} rows={filtered} loading={loading} emptyTitle={`No ${type} found`}/>}</section>
    {modal !== null && <Modal title={`${modal?._id || modal?.id ? "Edit" : "Add"} ${config.singular}`} onClose={() => setModal(null)}><form onSubmit={save}><div className="form-grid">{config.fields.map(([key, label, kind, options]) => <label className="field" key={key}><span>{label}</span>{key === "category" && type === "products" ? <select required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Choose category</option>{categories.map((category) => <option key={idOf(category)} value={idOf(category)}>{category.name}</option>)}</select> : key === "supplier" && type === "products" ? <select required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Choose supplier</option>{suppliers.map((supplier) => <option key={idOf(supplier)} value={idOf(supplier)}>{supplier.companyName || supplier.name}</option>)}</select> : kind === "select" ? <select required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}><option value="">Choose brand</option>{options.map((op) => <option key={op}>{op}</option>)}</select> : <input required={["name", "email", "brand", "costPrice", "sellingPrice"].includes(key) || (key === "password" && !modal?._id && !modal?.id)} minLength={kind === "password" ? 8 : undefined} disabled={key === "stock" && Boolean(modal?._id || modal?.id)} type={kind} min={kind === "number" ? 0 : undefined} value={form[key] ?? ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/>}</label>)}
      {(type === "products" || type === "categories") && <label className="field"><span>{type === "products" ? "Product image" : "Category image"}</span><input type="file" accept="image/*" onChange={async (e) => { const file = e.target.files?.[0]; if (!file) return; const body = new FormData(); body.append("image", file); try { const r = await api.post("/uploads", body); setForm((current) => ({ ...current, imageUrl: r.data.data?.url || r.data.url || "" })); notify("Image uploaded"); } catch (err) { notify(messageOf(err), "error"); } }}/></label>}</div><div className="form-actions"><Button type="button" variant="secondary" onClick={() => setModal(null)}>Cancel</Button><Button disabled={busy}>{busy ? "Saving..." : "Save changes"}</Button></div></form></Modal>}
    {type === "products" && !readOnly && <ComparePanel products={compareIds.map((id) => rows.find((row) => idOf(row) === id)).filter(Boolean)} onRemove={(id) => setCompareIds((current) => current.filter((value) => value !== id))}/>}
  </>;
}

function ProductEditor() {
  const { id } = useParams();
  const navigate = useNavigate();
  const editing = Boolean(id);
  const [form, setForm] = useState({ name: "", sku: "", brand: "", category: "", supplier: "", costPrice: "", sellingPrice: "", stock: 0, minOrderQuantity: 1, minStock: 5, availabilityStatus: "in-stock", description: "", imageUrl: "" });
  const [categories, setCategories] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const { toast, notify, dismiss } = useToast();
  useEffect(() => {
    Promise.all([
      api.get("/categories", { params: { limit: 100 } }),
      api.get("/suppliers", { params: { limit: 100 } }),
      editing ? api.get(`/products/${id}`) : Promise.resolve({ data: { data: null } }),
    ]).then(([categoryResult, supplierResult, productResult]) => {
      setCategories(unwrap(categoryResult));
      setSuppliers(unwrap(supplierResult));
      const product = productResult.data?.data || productResult.data;
      if (product) setForm((current) => ({ ...current, ...product, category: product.category?._id || product.category, supplier: product.supplier?._id || product.supplier }));
    }).catch((error) => notify(messageOf(error), "error")).finally(() => setLoading(false));
  }, [editing, id]);
  function set(key, value) { setForm((current) => ({ ...current, [key]: value })); }
  async function upload(file) {
    const body = new FormData();
    body.append("image", file);
    try {
      const result = await api.post("/uploads", body);
      set("imageUrl", result.data.data?.url || result.data.url || "");
      notify("Product image uploaded");
    } catch (error) {
      notify(messageOf(error), "error");
    }
  }
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    const payload = { ...form, costPrice: Number(form.costPrice), sellingPrice: Number(form.sellingPrice), minOrderQuantity: Number(form.minOrderQuantity), minStock: Number(form.minStock) };
    if (!editing) payload.stock = Number(form.stock);
    else delete payload.stock;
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
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to="/admin/products" className="muted">← Products</Link><h2 style={{ marginTop: 8 }}>{editing ? "Edit product" : "Add product"}</h2><div className="muted">Set pricing, supplier, availability and reorder threshold.</div></div></div><section className="card panel" style={{ maxWidth: 920 }}><form onSubmit={save}><div className="form-grid">
    <label className="field"><span>Product name</span><input required minLength={2} maxLength={160} value={form.name} onChange={(e) => set("name", e.target.value)}/></label>
    <label className="field"><span>SKU</span><input required maxLength={64} value={form.sku} onChange={(e) => set("sku", e.target.value)}/></label>
    <label className="field"><span>Brand</span><select required value={form.brand} onChange={(e) => set("brand", e.target.value)}><option value="">Select brand</option><option>NK Gold</option><option>Action Flame</option></select></label>
    <label className="field"><span>Category</span><select required value={form.category || ""} onChange={(e) => set("category", e.target.value)}><option value="">Select category</option>{categories.map((category) => <option key={idOf(category)} value={idOf(category)}>{category.name}</option>)}</select></label>
    <label className="field"><span>Supplier</span><select required value={form.supplier || ""} onChange={(e) => set("supplier", e.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={idOf(supplier)} value={idOf(supplier)}>{supplier.companyName || supplier.name}</option>)}</select></label>
    <label className="field"><span>Cost price (NPR)</span><input required type="number" min="0" step="0.01" value={form.costPrice} onChange={(e) => set("costPrice", e.target.value)}/></label>
    <label className="field"><span>Selling price (NPR)</span><input required type="number" min="0" step="0.01" value={form.sellingPrice} onChange={(e) => set("sellingPrice", e.target.value)}/></label>
    <label className="field"><span>Minimum order quantity</span><input required type="number" min="1" step="1" value={form.minOrderQuantity} onChange={(e) => set("minOrderQuantity", e.target.value)}/></label>
    <label className="field"><span>Reorder threshold</span><input required type="number" min="0" step="1" value={form.minStock} onChange={(e) => set("minStock", e.target.value)}/></label>
    <label className="field"><span>Availability</span><select value={form.availabilityStatus} onChange={(e) => set("availabilityStatus", e.target.value)}><option value="in-stock">In stock</option><option value="pre-order">Pre-order</option></select></label>
    {!editing && <label className="field"><span>Opening stock</span><input required type="number" min="0" step="1" value={form.stock} onChange={(e) => set("stock", e.target.value)}/></label>}
  </div><label className="field"><span>Description</span><textarea maxLength={2000} value={form.description || ""} onChange={(e) => set("description", e.target.value)}/></label><label className="field"><span>Product image</span><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])}/></label>{form.imageUrl && <img className="editor-preview" src={productImage(form) || FALLBACK_IMAGE} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }} alt="Product preview"/>}<div className="form-actions"><Button type="button" variant="secondary" onClick={() => navigate("/admin/products")}>Cancel</Button><Button disabled={busy}>{busy ? "Saving..." : editing ? "Save product" : "Create product"}</Button></div></form></section></>;
}

function InventoryPage() {
  const [summary, setSummary] = useState({}); const [movements, setMovements] = useState([]); const [products, setProducts] = useState([]); const [stockFilter, setStockFilter] = useState(""); const [loading, setLoading] = useState(true); const [form, setForm] = useState({ productId: "", type: "add", quantity: 1, reason: "restock" }); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast();
  const load = () => Promise.all([api.get("/inventory"), api.get("/inventory/movements", { params: { limit: 50 } }), api.get("/products", { params: { limit: 100 } })]).then(([a, b, c]) => { setSummary(a.data?.summary || a.data?.data?.summary || a.data); setMovements(unwrap(b)); setProducts(unwrap(c)); }).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false));
  useEffect(() => { load(); }, []);
  async function update(e) { e.preventDefault(); setBusy(true); try { await api.post("/inventory/update-stock", { ...form, quantity: Number(form.quantity) }); notify("Stock updated and movement recorded"); setForm({ ...form, quantity: 1 }); load(); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  const visibleProducts = products.filter((p) => { const stock = p.stock ?? p.quantity ?? 0; return stockFilter === "low-stock" ? stock > 0 && stock <= (p.minStock || 5) : stockFilter === "out-of-stock" ? stock <= 0 : stockFilter === "in-stock" ? stock > (p.minStock || 5) : true; });
  const reorderAlerts = summary.lowStockProducts || [];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Inventory</h2><div className="muted">Stock levels and movement history.</div></div></div><div className="stat-grid"><StatCard label="Total products" value={summary.totalProducts ?? summary.total ?? products.length} icon={Package}/><StatCard label="In stock" value={summary.inStock ?? summary.inStockCount ?? "—"} icon={Check}/><StatCard label="Low stock" value={summary.lowStock ?? summary.lowStockCount ?? "—"} icon={AlertTriangle}/><StatCard label="Out of stock" value={summary.outOfStock ?? summary.outOfStockCount ?? "—"} icon={Boxes}/></div>
    {reorderAlerts.length > 0 && <section className="card panel reorder-alerts"><div className="panel-title"><h3><AlertTriangle size={16}/> Products at or below reorder threshold</h3></div>{reorderAlerts.map((product) => <div className="detail-row" key={idOf(product)}><span>{product.name} · {product.sku}</span><StatusBadge value={`${product.stock} / threshold ${product.minStock}`}/></div>)}</section>}
    <div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Update stock</h3></div><form onSubmit={update}><label className="field"><span>Product</span><select required value={form.productId} onChange={(e) => setForm({ ...form, productId: e.target.value })}><option value="">Select a product</option>{products.map((p) => <option value={idOf(p)} key={idOf(p)}>{p.name} · {p.sku || p.brand || ""}</option>)}</select></label><div className="form-grid"><label className="field"><span>Adjustment</span><select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>{["add", "remove", "set"].map((x) => <option key={x} value={x}>{x[0].toUpperCase() + x.slice(1)}</option>)}</select></label><label className="field"><span>Quantity</span><input type="number" min="0" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })}/></label></div><label className="field"><span>Reason</span><select value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}><option value="restock">Restock</option><option value="adjustment">Adjustment</option><option value="damage">Damaged goods</option><option value="return">Return</option></select></label><label className="field"><span>Notes</span><input value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Optional details"/></label><Button disabled={busy || !products.length}>{busy ? "Updating..." : "Update stock"}</Button></form></section>
      <section className="card table-panel"><div className="panel panel-title"><h3>Recent movements</h3></div><DataTable loading={loading} rows={movements.slice(0, 8)} columns={[{ key: "product", label: "Product", render: (v, r) => val(v, "name") || r.productName || "Product" }, { key: "type", label: "Type" }, { key: "quantity", label: "Qty" }, { key: "reason", label: "Reason" }, { key: "createdAt", label: "Date", render: (v) => v ? new Date(v).toLocaleDateString() : "—" }]}/></section></div>
    <section className="card table-panel" style={{ marginTop: 18 }}><div className="panel panel-title"><h3>Current stock</h3><span className="muted">{visibleProducts.length} of {products.length} products</span></div><div style={{ padding: "0 16px 14px" }}><select className="select" value={stockFilter} onChange={(e) => setStockFilter(e.target.value)}><option value="">All stock statuses</option><option value="in-stock">In stock</option><option value="low-stock">Low stock</option><option value="out-of-stock">Out of stock</option></select></div><DataTable rows={visibleProducts} columns={[{ key: "name", label: "Product" }, { key: "sku", label: "SKU" }, { key: "brand", label: "Brand" }, { key: "category", label: "Category", render: (v) => val(v, "name") || v || "—" }, { key: "stock", label: "Available", render: (v, r) => v ?? r.quantity ?? 0 }, { key: "status", label: "Status", render: (_, r) => <StatusBadge value={(r.stock ?? r.quantity ?? 0) <= 0 ? "out of stock" : (r.stock ?? r.quantity) <= (r.minStock || 5) ? "low stock" : "in stock"}/> }]}/></section>
  </>;
}

function OrdersPage({ supplier = false, customer = false }) {
  const endpoint = customer ? "/orders?mine=true" : "/orders";
  const [orders, setOrders] = useState([]); const [loading, setLoading] = useState(true); const [tab, setTab] = useState("all"); const [search, setSearch] = useState(""); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
  const load = () => { setLoading(true); api.get(endpoint, { params: { status: tab === "all" ? undefined : tab, search, limit: 100 } }).then((r) => setOrders(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, [tab, customer, supplier, search]);
  async function status(order, value) { try { await api.patch(`/orders/${idOf(order)}/status`, { status: value }); notify(`Order marked ${value}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  const states = ["all", "pending", "processing", "shipped", "delivered", "cancelled"];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>{customer ? "My orders" : "Orders"}</h2><div className="muted">{customer ? "View order status, payment, and delivery." : supplier ? "Orders that include your products." : "Track and manage customer orders."}</div></div>{!customer && !supplier && <Link to="/admin/orders/new"><Button><Plus size={15}/>Create order</Button></Link>}</div>
    <div className="stat-grid" style={{ gridTemplateColumns: "repeat(3,minmax(0,1fr))" }}><StatCard label="Total orders" value={orders.length}/><StatCard label="Processing" value={orders.filter((o) => ["pending", "processing"].includes(o.status)).length}/><StatCard label="Delivered" value={orders.filter((o) => o.status === "delivered").length}/></div>
    <section className="card panel table-panel"><div className="tabs">{states.map((s) => <button key={s} onClick={() => setTab(s)} className={`tab ${tab === s ? "active" : ""}`}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div>{!customer && <div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search order or customer..."/></div>}
      <DataTable loading={loading} rows={orders} onRowClick={(r) => navigate(`${customer ? "/my-orders" : supplier ? "/supplier/orders" : "/admin/orders"}/${idOf(r)}`)} columns={[{ key: "orderNumber", label: "Order ID", render: (v, r) => v || `#${String(idOf(r)).slice(-7)}` }, { key: "customer", label: "Customer", render: (v, r) => val(v, "name") || r.customerName || "—" }, { key: "createdAt", label: "Date", render: (v) => v ? new Date(v).toLocaleDateString() : "—" }, { key: "total", label: "Amount", render: (v, r) => money(v ?? r.totalAmount) }, { key: "paymentStatus", label: "Payment", render: (v, r) => <StatusBadge value={v || r.payment?.status || "pending"}/> }, { key: "status", label: "Status", render: (v) => <StatusBadge value={v}/> }, { key: "actions", label: "", render: (_, r) => isAdmin({ role: "admin" }) && !customer && !supplier ? <select className="select" value={r.status} onClick={(e) => e.stopPropagation()} onChange={(e) => { e.stopPropagation(); status(r, e.target.value); }}><option value={r.status}>{r.status}</option>{["processing", "shipped", "delivered", "cancelled"].filter((s) => s !== r.status).map((s) => <option value={s} key={s}>{s}</option>)}</select> : <span className="muted">Details →</span> }]}/>
    </section>
  </>;
}

function OrderDetail() {
  const { id } = useParams(); const [order, setOrder] = useState(null); const [loading, setLoading] = useState(true); const { toast, notify, dismiss } = useToast(); const { user } = useAuth();
  const load = () => api.get(`/orders/${id}`).then((r) => setOrder(r.data?.data || r.data?.order || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false));
  useEffect(() => { load(); }, [id]);
  async function mark(status) { try { await api.patch(`/orders/${id}/status`, { status }); notify(`Order marked ${status}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  async function retryPayment() { try { await api.post(`/payments/${id}`, { method: "online" }); notify("Payment confirmed"); load(); } catch (e) { notify(messageOf(e), "error"); } }
  async function invoice() { const printWindow = window.open("about:blank", "_blank"); if (!printWindow) return notify("Allow pop-ups to open the printable invoice", "error"); try { const r = await api.get(`/orders/${id}/invoice`, { responseType: "blob" }); const url = URL.createObjectURL(r.data); printWindow.location.href = url; window.setTimeout(() => URL.revokeObjectURL(url), 60000); } catch (e) { printWindow.close(); notify(messageOf(e), "error"); } }
  if (loading) return <Spinner/>; if (!order) return <EmptyState title="Order not found"/>;
  const items = order.items || [];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to={user?.role === "customer" ? "/my-orders" : user?.role === "supplier" ? "/supplier/orders" : "/admin/orders"} className="muted" style={{ textDecoration: "none" }}>← Back to orders</Link><h2 style={{ marginTop: 10 }}>Order {order.orderNumber || `#${String(id).slice(-7)}`}</h2></div><Button variant="secondary" onClick={invoice}><Printer size={15}/>Invoice</Button></div>
    <div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Order items</h3><StatusBadge value={order.status}/></div><DataTable rows={items} columns={[{ key: "name", label: "Product", render: (v, r) => v || r.productName || val(r.product, "name") || "Product" }, { key: "quantity", label: "Quantity" }, { key: "unitPrice", label: "Unit price", render: (v) => money(v) }, { key: "lineTotal", label: "Total", render: (v, r) => money(v ?? (r.quantity * r.unitPrice)) }]}/><div style={{ textAlign: "right", padding: 16, fontWeight: 800 }}>Grand total: {money(order.total ?? order.totalAmount)}</div></section>
      <section className="card panel"><div className="panel-title"><h3>Order information</h3></div><div className="detail-row"><span>Customer</span><b>{val(order.customer, "name") || order.customerName || "—"}</b></div><div className="detail-row"><span>Order status</span><StatusBadge value={order.status}/></div><div className="detail-row"><span>Payment</span><StatusBadge value={val(order.payment, "status") || order.paymentStatus}/></div><div className="detail-row"><span>Payment method</span><span>{val(order.payment, "method") || order.paymentMethod || "—"}</span></div><div className="detail-row"><span>Delivery address</span><span>{order.shippingAddress || val(order.delivery, "address") || "Pokhara, Nepal"}</span></div><div style={{ display: "flex", gap: 7, marginTop: 18 }}>{isAdmin(user) && <>{order.status === "pending" && <Button onClick={() => mark("processing")}>Start processing</Button>}{order.status === "processing" && <Button onClick={() => mark("shipped")}><Truck size={15}/>Mark shipped</Button>}{order.status === "shipped" && <Button onClick={() => mark("delivered")}><Check size={15}/>Mark delivered</Button>}{!["delivered", "cancelled"].includes(order.status) && <Button variant="danger" onClick={() => mark("cancelled")}>Cancel</Button>}</>}{user?.role === "customer" && (val(order.payment, "status") || order.paymentStatus) !== "paid" && (val(order.payment, "method") || order.paymentMethod) === "online" && <Button onClick={retryPayment}><CreditCard size={15}/>Retry online payment</Button>}</div></section></div>
  </>;
}

function CreateOrder() {
  const [products, setProducts] = useState([]); const [customers, setCustomers] = useState([]); const [customerId, setCustomerId] = useState(""); const [productId, setProductId] = useState(""); const [qty, setQty] = useState(1); const [cart, setCart] = useState([]); const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [loadError, setLoadError] = useState(""); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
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
  function add() { const p = products.find((x) => idOf(x) === productId); if (!p) return; if (qty < (p.minOrderQuantity || 1)) return notify(`Minimum order quantity is ${p.minOrderQuantity || 1}`, "error"); setCart((c) => [...c, { product: idOf(p), productId: idOf(p), name: p.name, quantity: Number(qty), price: productPrice(p) }]); }
  async function submit() { if (!customerId || !cart.length) return notify("Choose a customer and add at least one product", "error"); setBusy(true); try { const r = await api.post("/orders", { customer: customerId, customerId, items: cart.map(({ productId: pid, quantity }) => ({ product: pid, productId: pid, quantity })), paymentMethod: "cod" }); notify("Order created"); navigate(`/admin/orders/${idOf(r.data.order || r.data.data || r.data)}`); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  const total = cart.reduce((sum, row) => sum + row.quantity * row.price, 0);
  if (loading) return <><Toast toast={toast} dismiss={dismiss}/><Spinner label="Loading customers and products..."/></>;
  if (loadError) return <><Toast toast={toast} dismiss={dismiss}/><section className="card panel"><EmptyState title="Order options could not be loaded" text={loadError}/><Button onClick={loadOptions}>Try again</Button></section></>;
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to="/admin/orders" className="muted" style={{ textDecoration: "none" }}>← Orders</Link><h2 style={{ marginTop: 10 }}>Create order</h2></div></div><div className="grid-2"><section className="card panel"><label className="field"><span>Customer</span><select value={customerId} onChange={(e) => setCustomerId(e.target.value)}><option value="">Select customer</option>{customers.map((c) => <option key={idOf(c)} value={idOf(c)}>{c.name} · {c.phone}</option>)}</select></label><div className="form-grid"><label className="field"><span>Product</span><select value={productId} onChange={(e) => setProductId(e.target.value)}><option value="">Select product</option>{products.map((p) => <option key={idOf(p)} value={idOf(p)}>{p.name} · {money(productPrice(p))}</option>)}</select></label><label className="field"><span>Quantity</span><input type="number" min="1" value={qty} onChange={(e) => setQty(Number(e.target.value))}/></label></div><Button variant="secondary" onClick={add}><Plus size={15}/>Add item</Button></section><section className="card panel"><div className="panel-title"><h3>Order summary</h3></div>{cart.length ? cart.map((row, i) => <div className="detail-row" key={i}><span>{row.name} × {row.quantity}</span><b>{money(row.price * row.quantity)}</b></div>) : <EmptyState title="Your order is empty" text="Choose products and add them to the order."/>}<div style={{ display: "flex", justifyContent: "space-between", padding: "16px 0", fontWeight: 800 }}>Total <span>{money(total)}</span></div><Button disabled={busy || !cart.length} onClick={submit}>{busy ? "Creating..." : "Create order · COD"}</Button></section></div></>;
}

function CustomerShop() {
  const [products, setProducts] = useState([]); const [loading, setLoading] = useState(true); const [search, setSearch] = useState(""); const [brand, setBrand] = useState(""); const [selected, setSelected] = useState(null); const [compareIds, setCompareIds] = useState([]); const { toast, notify, dismiss } = useToast(); const [cart, setCart] = useState(() => { try { return JSON.parse(localStorage.getItem("ims-cart") || "[]"); } catch { return []; } });
  useEffect(() => { api.get("/products", { params: { search, brand: brand || undefined, limit: 100 } }).then((r) => setProducts(unwrap(r))).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, [brand]);
  function add(product, quantity = 1) { const min = product.minOrderQuantity || 1; if (quantity < min) return notify(`Minimum order quantity is ${min}`, "error"); if ((product.stock ?? 0) < quantity && product.availabilityStatus !== "pre-order") return notify("Not enough stock available", "error"); const updated = [...cart, { ...product, price: productPrice(product), productId: idOf(product), quantity: Number(quantity) }]; setCart(updated); localStorage.setItem("ims-cart", JSON.stringify(updated)); notify("Added to cart"); setSelected(null); }
  function toggleCompare(product) { const id = idOf(product); setCompareIds((current) => { if (current.includes(id)) return current.filter((value) => value !== id); if (current.length >= 3) { notify("Compare up to three products at a time", "error"); return current; } return [...current, id]; }); }
  const filtered = products.filter((p) => `${p.name} ${p.sku} ${p.brand}`.toLowerCase().includes(search.toLowerCase()));
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Shop kitchenware</h2><div className="muted">Browse NK Gold and Action Flame products, priced in NPR.</div></div><Link to="/cart"><Button variant="secondary"><ShoppingCart size={15}/>Cart ({cart.reduce((n, p) => n + p.quantity, 0)})</Button></Link></div><div className="toolbar"><SearchBox value={search} onChange={setSearch} placeholder="Search products..."/><select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select></div>
    {loading ? <Spinner/> : filtered.length ? <div className="product-grid">{filtered.map((p) => <article className="card product-card" key={idOf(p)}><button className="product-image" onClick={() => setSelected(p)} style={{ width: "100%", border: 0 }}>{productImage(p) ? <img src={productImage(p)} alt={p.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Flame size={38}/>}</button><div className="product-meta">{p.brand || "Kitchenware"} · {val(p.category, "name") || p.category || "General"}</div><h3>{p.name}</h3><div style={{ marginTop: 6 }}><StatusBadge value={p.availabilityStatus === "pre-order" ? "pre-order" : (p.stock ?? 0) > 0 ? "in stock" : "out of stock"}/></div><div className="product-card-bottom"><strong>{money(productPrice(p))}</strong><Button onClick={() => add(p, p.minOrderQuantity || 1)} disabled={(p.stock ?? 0) < (p.minOrderQuantity || 1) && p.availabilityStatus !== "pre-order"}><Plus size={14}/>Add</Button></div><Button variant="ghost" style={{ width: "100%", marginTop: 6 }} onClick={() => toggleCompare(p)}><GitCompareArrows size={14}/>{compareIds.includes(idOf(p)) ? "Remove from compare" : "Compare"}</Button></article>)}</div> : <EmptyState title="No products found" text="Try another search or brand filter."/>}
    <ComparePanel products={compareIds.map((id) => products.find((p) => idOf(p) === id)).filter(Boolean)} onRemove={(id) => setCompareIds((current) => current.filter((value) => value !== id))}/>
    {selected && <ProductDetailModal product={selected} onClose={() => setSelected(null)} onAdd={add}/>}
  </>;
}
function ProductDetailModal({ product, onClose, onAdd }) { const [quantity, setQuantity] = useState(product.minOrderQuantity || 1); return <Modal title="Product details" onClose={onClose}><div className="product-image" style={{ height: 190 }}>{productImage(product) ? <img src={productImage(product)} alt={product.name} onError={(e) => { e.currentTarget.onerror = null; e.currentTarget.src = FALLBACK_IMAGE; }}/> : <Package size={44}/>}</div><h2 style={{ fontSize: 20 }}>{product.name}</h2><div className="muted">{product.brand} · SKU {product.sku || "—"}</div><p style={{ marginTop: 14, fontSize: 13, color: "#697180" }}>{product.description || "Quality kitchenware from NK Gupta Stores, Pokhara."}</p><div className="detail-row"><span>Price</span><b>{money(productPrice(product))}</b></div><div className="detail-row"><span>Availability</span><StatusBadge value={product.availabilityStatus === "pre-order" ? "pre-order" : (product.stock ?? 0) > 0 ? "in stock" : "out of stock"}/></div><div className="detail-row"><span>Available stock</span><span>{product.stock ?? 0}</span></div><label className="field" style={{ marginTop: 14 }}><span>Quantity (minimum {product.minOrderQuantity || 1})</span><input type="number" min={product.minOrderQuantity || 1} max={product.availabilityStatus === "pre-order" ? undefined : product.stock} value={quantity} onChange={(e) => setQuantity(Number(e.target.value))}/></label><Button onClick={() => onAdd(product, quantity)} disabled={(product.stock ?? 0) < quantity && product.availabilityStatus !== "pre-order"}><ShoppingCart size={15}/>Add to cart</Button></Modal>; }

function CartPage() {
  const [cart, setCart] = useState(() => { try { return JSON.parse(localStorage.getItem("ims-cart") || "[]"); } catch { return []; } }); const [paymentMethod, setPaymentMethod] = useState("cod"); const [address, setAddress] = useState(""); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast(); const navigate = useNavigate();
  const total = cart.reduce((sum, p) => sum + productPrice(p) * p.quantity, 0);
  function persist(next) { setCart(next); localStorage.setItem("ims-cart", JSON.stringify(next)); }
  async function checkout() { if (!cart.length) return; const invalid = cart.find((p) => p.quantity < (p.minOrderQuantity || 1) || ((p.stock ?? 0) < p.quantity && p.availabilityStatus !== "pre-order")); if (invalid) return notify(invalid.quantity < (invalid.minOrderQuantity || 1) ? `${invalid.name}: minimum order quantity is ${invalid.minOrderQuantity || 1}` : `${invalid.name}: insufficient stock and pre-order is unavailable`, "error"); setBusy(true); try { const r = await api.post("/orders", { items: cart.map((p) => ({ product: p.productId || idOf(p), productId: p.productId || idOf(p), quantity: p.quantity })), paymentMethod, shippingAddress: { street: address, city: "Pokhara", country: "Nepal" } }); const order = r.data?.order || r.data?.data || r.data; persist([]); if (paymentMethod === "online") { try { await api.post(`/payments/${idOf(order)}`, { method: "online" }); } catch (e) { notify(messageOf(e), "error"); } } notify("Order placed successfully"); navigate(`/my-orders/${idOf(order)}`); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Your cart</h2><div className="muted">Review your items and choose a delivery payment method.</div></div><Link className="muted" to="/shop">← Continue shopping</Link></div><div className="grid-2"><section className="card panel">{cart.length ? cart.map((p, i) => <div className="detail-row" key={`${p.productId}-${i}`}><div style={{ flex: 1 }}><b>{p.name}</b><div className="muted">{money(p.price)} each · minimum {p.minOrderQuantity || 1} · {p.availabilityStatus === "pre-order" ? "Pre-order" : `${p.stock ?? 0} in stock`}</div></div><input aria-label="Quantity" className="select" type="number" min={p.minOrderQuantity || 1} value={p.quantity} style={{ width: 75 }} onChange={(e) => { const quantity = Number(e.target.value); if (quantity < (p.minOrderQuantity || 1)) return notify(`Minimum order quantity is ${p.minOrderQuantity || 1}`, "error"); const n = [...cart]; n[i].quantity = quantity; persist(n); }}/><b>{money(p.price * p.quantity)}</b><button className="icon-btn" onClick={() => persist(cart.filter((_, j) => i !== j))}><X size={15}/></button></div>) : <EmptyState title="Your cart is empty" text="Find something great in the shop."/>}</section>
      <section className="card panel"><h3>Checkout</h3><label className="field"><span>Delivery address</span><textarea value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Street, ward, Pokhara" required/></label><label className="field"><span>Payment method</span><select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}><option value="cod">Cash on delivery</option><option value="online">Online (mock payment)</option></select></label>{paymentMethod === "online" && <div className="callout">Online payment is simulated for this demo; no real charge will be made.</div>}<div className="detail-row"><span>Items total</span><b>{money(total)}</b></div><div className="detail-row"><span>Delivery</span><span>Calculated by store</span></div><div className="detail-row"><b>Total</b><b>{money(total)}</b></div><Button disabled={!cart.length || busy || !address.trim()} onClick={checkout} style={{ width: "100%", marginTop: 15 }}>{busy ? "Placing order..." : "Place order"}</Button></section></div></>;
}

function FeedbackForm({ order, onDone }) {
  const [form, setForm] = useState({ rating: 5, priceRating: 5, deliveryTimeRating: 5, comment: "" }); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast();
  async function submit(e) { e.preventDefault(); setBusy(true); try { await api.post("/feedback", { ...form, order: idOf(order), orderId: idOf(order) }); notify("Thanks for sharing your feedback"); onDone?.(); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  return <><Toast toast={toast} dismiss={dismiss}/><form onSubmit={submit}><div className="form-grid">{[["rating", "Overall rating"], ["priceRating", "Price rating"], ["deliveryTimeRating", "Delivery time"]].map(([key, label]) => <label className="field" key={key}><span>{label}</span><select value={form[key]} onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} stars</option>)}</select></label>)}</div><label className="field"><span>Comments (optional)</span><textarea value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} placeholder="Tell us about your experience"/></label><Button disabled={busy}>{busy ? "Submitting..." : "Submit feedback"}</Button></form></>;
}

function CustomerOrderDetail() {
  const { id } = useParams(); const [order, setOrder] = useState(null); const [loading, setLoading] = useState(true); const [feedback, setFeedback] = useState(false); const { toast, notify, dismiss } = useToast();
  useEffect(() => { api.get(`/orders/${id}`).then((r) => setOrder(r.data?.data || r.data?.order || r.data)).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); }, [id]);
  if (loading) return <Spinner/>; if (!order) return <EmptyState title="Order not found"/>;
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><Link to="/my-orders" className="muted" style={{ textDecoration: "none" }}>← My orders</Link><h2 style={{ marginTop: 10 }}>Track order {order.orderNumber || `#${id.slice(-7)}`}</h2></div><StatusBadge value={order.status}/></div><div className="grid-2"><section className="card panel"><div className="panel-title"><h3>Delivery progress</h3><Truck size={18} color="#b91c1c"/></div><div style={{ display: "flex", gap: 8, margin: "27px 0" }}>{["processing", "shipped", "delivered"].map((state, i) => { const passed = ["processing", "shipped", "delivered"].indexOf(order.status) >= i; return <div key={state} style={{ flex: 1, textAlign: "center", color: passed ? "#b91c1c" : "#b8bec7" }}><div style={{ height: 9, background: passed ? "#b91c1c" : "#eceef2", borderRadius: 5, marginBottom: 9 }}/><b style={{ fontSize: 11, textTransform: "capitalize" }}>{state}</b></div>; })}</div><p className="muted">Status: <b style={{ textTransform: "capitalize" }}>{order.status}</b>. Your delivery is being handled in Pokhara.</p><div className="detail-row"><span>Delivery address</span><span>{order.shippingAddress || val(order.delivery, "address") || "Pokhara, Nepal"}</span></div><div className="detail-row"><span>Payment</span><StatusBadge value={val(order.payment, "status") || order.paymentStatus || "pending"}/></div></section><section className="card panel"><h3>Order summary</h3>{(order.items || []).map((item, i) => <div className="detail-row" key={i}><span>{item.name || val(item.product, "name")} × {item.quantity}</span><b>{money(item.lineTotal ?? (item.unitPrice * item.quantity))}</b></div>)}<div className="detail-row"><b>Total</b><b>{money(order.total ?? order.totalAmount)}</b></div>{order.status === "delivered" && !feedback && <Button style={{ marginTop: 17 }} onClick={() => setFeedback(true)}><Star size={15}/>Leave feedback</Button>}</section></div>{feedback && <section className="card panel" style={{ marginTop: 17 }}><h3>How was your order?</h3><FeedbackForm order={order} onDone={() => setFeedback(false)}/></section>}</>;
}

function AdminFeedback() {
  const [rows, setRows] = useState([]); const [ratings, setRatings] = useState([]); const [loading, setLoading] = useState(true); const [filter, setFilter] = useState("all"); const { toast, notify, dismiss } = useToast();
  const load = () => { setLoading(true); Promise.all([api.get("/feedback", { params: { status: filter === "all" ? undefined : filter, limit: 100 } }), api.get("/feedback/product-ratings")]).then(([feedbackResult, ratingResult]) => { setRows(unwrap(feedbackResult)); setRatings(unwrap(ratingResult)); }).catch((e) => notify(messageOf(e), "error")).finally(() => setLoading(false)); };
  useEffect(() => { load(); }, [filter]);
  async function moderate(row, status) { try { await api.patch(`/feedback/${idOf(row)}`, { status, isPublished: status === "published" }); notify(`Feedback ${status}`); load(); } catch (e) { notify(messageOf(e), "error"); } }
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Customer feedback</h2><div className="muted">Review and moderate feedback from delivered orders.</div></div></div><div className="tabs">{["all", "pending", "published", "rejected"].map((s) => <button key={s} className={`tab ${s === filter ? "active" : ""}`} onClick={() => setFilter(s)}>{s[0].toUpperCase() + s.slice(1)}</button>)}</div><section className="card table-panel"><DataTable loading={loading} rows={rows} columns={[{ key: "user", label: "Customer", render: (v, r) => val(v, "name") || r.customerName || "Customer" }, { key: "product", label: "Product", render: (v, r) => val(v, "name") || r.order?.items?.map((item) => item.name || val(item.product, "name")).filter(Boolean).join(", ") || "—" }, { key: "rating", label: "Rating", render: (v) => <span style={{ color: "#d69227" }}>★ {v}</span> }, { key: "priceRating", label: "Price" }, { key: "deliveryTimeRating", label: "Delivery" }, { key: "comment", label: "Comment" }, { key: "status", label: "Status", render: (v, r) => <StatusBadge value={v || (r.isPublished ? "published" : "pending")}/> }, { key: "actions", label: "", render: (_, r) => <div style={{ display: "flex", gap: 4 }}><Button variant="ghost" onClick={() => moderate(r, "published")}>Publish</Button><Button variant="ghost" onClick={() => moderate(r, "rejected")}>Reject</Button></div> }]}/></section><section className="card table-panel" style={{ marginTop: 18 }}><div className="panel-title" style={{ padding: 16, marginBottom: 0 }}><h3>Average ratings per product</h3></div><DataTable loading={loading} rows={ratings} emptyTitle="No product ratings yet" columns={[{ key: "productName", label: "Product" }, { key: "sku", label: "SKU" }, { key: "averagePriceRating", label: "Avg. price rating", render: (v) => v == null ? "—" : `★ ${v}` }, { key: "averageDeliveryTimeRating", label: "Avg. delivery rating", render: (v) => v == null ? "—" : `★ ${v}` }, { key: "feedbackCount", label: "Responses" }]}/></section></>;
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
          ? [{ key: "name", label: "Product" }, { key: "sku", label: "SKU" }, { key: "brand", label: "Brand" }, { key: "category", label: "Category", render: (v) => val(v, "name") || "—" }, { key: "stock", label: "Stock" }, { key: "minStock", label: "Reorder threshold" }, { key: "availabilityStatus", label: "Availability", render: (v, r) => <StatusBadge value={v || (r.stock <= 0 ? "out of stock" : r.stock <= r.minStock ? "low stock" : "in stock")}/> }]
          : tab === "purchases"
            ? [{ key: "name", label: "Product" }, { key: "sku", label: "SKU" }, { key: "brand", label: "Brand" }, { key: "date", label: "Date" }, { key: "quantity", label: "Quantity" }, { key: "totalCost", label: "Total cost", render: (v) => money(v) }]
            : [{ key: "name", label: "Product" }, { key: "sku", label: "SKU" }, { key: "brand", label: "Brand" }, { key: "quantitySold", label: "Quantity sold" }, { key: "revenue", label: "Revenue", render: (v) => money(v) }];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Reports</h2><div className="muted">Sales, purchasing, and inventory insights for your business.</div></div><Button variant="secondary" onClick={exportCsv}><Download size={15}/><span>Export {tab === "sales-vs-purchases" ? "comparison" : tab} CSV</span></Button></div><div className="tabs report-tabs">{["sales", "sales-vs-purchases", "purchases", "inventory", "customers", "top-products"].map((t) => <button className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)} key={t}>{t === "top-products" ? "Top products" : t === "sales-vs-purchases" ? "Sales vs purchases" : t[0].toUpperCase() + t.slice(1)}</button>)}</div><div className="toolbar"><label className="muted">From <input className="select" type="date" value={from} onChange={(e) => setFrom(e.target.value)}/></label><label className="muted">To <input className="select" type="date" value={to} onChange={(e) => setTo(e.target.value)}/></label><select className="select" value={brand} onChange={(e) => setBrand(e.target.value)}><option value="">All brands</option><option>NK Gold</option><option>Action Flame</option></select></div>{loading ? <Spinner/> : <>
    {tab === "sales" && <><div className="stat-grid"><StatCard label="Revenue" value={money(val(data, "revenue", "totalRevenue"))}/><StatCard label="Orders" value={val(data, "orderCount", "totalOrders") ?? "—"}/><StatCard label="Average order value" value={money(val(data, "averageOrderValue", "avgOrderValue"))}/></div><section className="card panel" style={{ marginBottom: 17 }}><div className="panel-title"><h3>Revenue trend</h3><small>By order date</small></div><div className="chart">{rows.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="No sales in this date range"/>}</div></section></>}
    {tab === "sales-vs-purchases" && <section className="card panel" style={{ marginBottom: 17 }}><div className="panel-title"><h3>Sales revenue vs purchase cost</h3><small>NPR by day</small></div><div className="chart">{rows.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(n) => money(n)}/><Area type="monotone" dataKey="salesRevenue" name="Sales revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/><Area type="monotone" dataKey="purchaseCost" name="Purchase cost" stroke="#405579" fill="#e7ebf3" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="No sales or purchases in this date range"/>}</div></section>}
    <section className="card table-panel"><DataTable rows={rows} emptyTitle={`No ${tab} data in this date range`} columns={reportColumns}/></section>
    </>}</>;
}

function SettingsPage() {
  const [form, setForm] = useState({ companyName: "NK Gupta Stores", address: "Pokhara, Nepal", phone: "+977", currency: "NPR", brands: "NK Gold, Action Flame", businessHours: "Sunday-Friday, 09:00-18:00", notifications: { lowStock: true, newOrders: true, payments: true } });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const { toast, notify, dismiss } = useToast();
  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const result = await api.get("/settings");
      setForm((current) => ({ ...current, ...(result.data?.data || result.data) }));
    } catch (error) {
      const message = messageOf(error);
      setLoadError(message);
      notify(message, "error");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, []);
  async function save(e) { e.preventDefault(); setBusy(true); try { await api.put("/settings", form); notify("Settings saved"); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  if (loading) return <><Toast toast={toast} dismiss={dismiss}/><Spinner label="Loading settings..."/></>;
  if (loadError) return <><Toast toast={toast} dismiss={dismiss}/><section className="card panel"><EmptyState title="Settings could not be loaded" text={loadError}/><Button onClick={load}>Try again</Button></section></>;
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Store settings</h2><div className="muted">Company details, opening hours and operational notifications.</div></div></div><section className="card panel" style={{ maxWidth: 760 }}><form onSubmit={save}><div className="form-grid">{[["companyName", "Company name"], ["phone", "Phone number"], ["address", "Address"], ["currency", "Currency"], ["brands", "Brands"], ["businessHours", "Business hours"]].map(([key, label]) => <label className="field" key={key}><span>{label}</span><input required value={form[key] || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })}/></label>)}</div><fieldset className="notification-options"><legend>Notification preferences</legend>{[["lowStock", "Reorder threshold alerts"], ["newOrders", "New customer orders"], ["payments", "Payment updates"]].map(([key, label]) => <label key={key}><input type="checkbox" checked={Boolean(form.notifications?.[key])} onChange={(e) => setForm({ ...form, notifications: { ...form.notifications, [key]: e.target.checked } })}/>{label}</label>)}</fieldset><Button disabled={busy}>{busy ? "Saving..." : "Save settings"}</Button></form></section></>;
}

function PurchaseOrdersPage({ supplier = false }) {
  const [orders, setOrders] = useState([]);
  const [products, setProducts] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ product: "", supplier: "", quantity: 1, unitCost: "" });
  const { toast, notify, dismiss } = useToast();
  async function load() {
    setLoading(true);
    try {
      const result = await api.get("/purchase-orders", { params: { limit: 100 } });
      setOrders(unwrap(result));
      if (!supplier) {
        const [productResult, supplierResult] = await Promise.all([
          api.get("/products", { params: { limit: 100 } }),
          api.get("/suppliers", { params: { limit: 100 } }),
        ]);
        setProducts(unwrap(productResult));
        setSuppliers(unwrap(supplierResult));
      }
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { load(); }, [supplier]);
  function chooseProduct(id) {
    const product = products.find((item) => idOf(item) === id);
    const assignedSupplier = product?.supplier?._id || product?.supplier || "";
    setForm((current) => ({ ...current, product: id, supplier: assignedSupplier, unitCost: product?.costPrice ?? "" }));
  }
  async function create(e) {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/purchase-orders", { ...form, quantity: Number(form.quantity), unitCost: Number(form.unitCost) });
      notify("Purchase request sent to supplier");
      setForm({ product: "", supplier: "", quantity: 1, unitCost: "" });
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    } finally {
      setBusy(false);
    }
  }
  async function updateStatus(order, status) {
    try {
      await api.patch(`/purchase-orders/${idOf(order)}/status`, { status });
      notify(status === "delivered" ? "Purchase received; inventory updated" : `Purchase request ${status}`);
      await load();
    } catch (error) {
      notify(messageOf(error), "error");
    }
  }
  const columns = [
    { key: "orderNumber", label: "Request" },
    { key: "product", label: "Product", render: (value) => val(value, "name") || "—" },
    ...(!supplier ? [{ key: "supplier", label: "Supplier", render: (value) => val(value, "companyName", "name") || "—" }] : []),
    { key: "quantity", label: "Quantity" },
    { key: "totalCost", label: "Total cost", render: (value) => money(value) },
    { key: "status", label: "Status", render: (value) => <StatusBadge value={value}/> },
    { key: "actions", label: "Actions", render: (_, order) => order.status === "requested"
      ? <Button variant="secondary" onClick={() => updateStatus(order, "accepted")}>Accept</Button>
      : order.status === "accepted" && !supplier ? <Button onClick={() => updateStatus(order, "delivered")}>Mark received</Button> : "—" },
  ];
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>{supplier ? "Purchase requests" : "Supplier purchases"}</h2><div className="muted">{supplier ? "Accept requests; NK Gupta Stores confirms receipt." : "Request supplier stock and track receipt into inventory."}</div></div></div>
    {!supplier && <section className="card panel" style={{ marginBottom: 18 }}><h3>Create supplier purchase</h3><form onSubmit={create}><div className="form-grid"><label className="field"><span>Product</span><select required value={form.product} onChange={(e) => chooseProduct(e.target.value)}><option value="">Select product</option>{products.map((product) => <option key={idOf(product)} value={idOf(product)}>{product.name} · {product.sku}</option>)}</select></label><label className="field"><span>Supplier</span><select required value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })}><option value="">Select supplier</option>{suppliers.map((item) => <option key={idOf(item)} value={idOf(item)}>{item.companyName || item.name}</option>)}</select></label><label className="field"><span>Quantity</span><input type="number" min="1" step="1" required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })}/></label><label className="field"><span>Unit cost (NPR)</span><input type="number" min="0" step="0.01" required value={form.unitCost} onChange={(e) => setForm({ ...form, unitCost: e.target.value })}/></label></div><Button disabled={busy || !products.length || !suppliers.length}>{busy ? "Sending request..." : "Send purchase request"}</Button></form></section>}
    <section className="card table-panel"><DataTable loading={loading} rows={orders} emptyTitle="No purchase requests yet" columns={columns}/></section>
  </>;
}

function SupplierProfile() {
  const { user, updateUser } = useAuth(); const [form, setForm] = useState({ name: user?.name || "", email: user?.email || "", phone: user?.phone || "", companyName: user?.companyName || "" }); const [savedEmail, setSavedEmail] = useState(user?.email || ""); const [currentPassword, setCurrentPassword] = useState(""); const [busy, setBusy] = useState(false); const { toast, notify, dismiss } = useToast();
  const emailChanged = form.email !== savedEmail;
  async function save(e) { e.preventDefault(); setBusy(true); try { const payload = { name: form.name, phone: form.phone, companyName: form.companyName }; if (emailChanged) { payload.email = form.email; payload.currentPassword = currentPassword; } const { data } = await api.put("/auth/me", payload); updateUser(data.data); setSavedEmail(data.data.email); setCurrentPassword(""); notify("Profile updated"); } catch (e) { notify(messageOf(e), "error"); } finally { setBusy(false); } }
  return <><Toast toast={toast} dismiss={dismiss}/><div className="page-heading"><div><h2>Supplier profile</h2><div className="muted">Keep your business contact details up to date.</div></div></div><section className="card panel" style={{ maxWidth: 600 }}><form onSubmit={save}>{Object.entries(form).map(([key, value]) => <label className="field" key={key}><span>{key[0].toUpperCase() + key.slice(1)}</span><input type={key === "email" ? "email" : "text"} value={value || ""} onChange={(e) => setForm({ ...form, [key]: e.target.value })} required/></label>)}{emailChanged && <label className="field"><span>Current password (required to change email)</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} required/></label>}<Button disabled={busy}>{busy ? "Saving..." : "Save profile"}</Button></form></section></>;
}

function RouteShell({ title, children }) { return <Shell title={title}>{children}</Shell>; }

export default function App() {
  return <Routes>
    <Route path="/" element={<Landing/>}/><Route path="/login" element={<AuthPage/>}/><Route path="/register" element={<AuthPage register/>}/>
    <Route element={<Guard roles={["admin"]}/>}>
      <Route path="/admin" element={<RouteShell title="Dashboard"><AdminDashboard/></RouteShell>}/>
      <Route path="/admin/products" element={<RouteShell title="Products"><ResourcePage type="products"/></RouteShell>}/>
      <Route path="/admin/products/new" element={<RouteShell title="Add product"><ProductEditor/></RouteShell>}/>
      <Route path="/admin/products/:id/edit" element={<RouteShell title="Edit product"><ProductEditor/></RouteShell>}/>
      <Route path="/admin/categories" element={<RouteShell title="Categories"><ResourcePage type="categories"/></RouteShell>}/>
      <Route path="/admin/inventory" element={<RouteShell title="Inventory"><InventoryPage/></RouteShell>}/>
      <Route path="/admin/orders" element={<RouteShell title="Orders"><OrdersPage/></RouteShell>}/>
      <Route path="/admin/orders/new" element={<RouteShell title="Create order"><CreateOrder/></RouteShell>}/>
      <Route path="/admin/orders/:id" element={<RouteShell title="Order details"><OrderDetail/></RouteShell>}/>
      <Route path="/admin/purchase-orders" element={<RouteShell title="Supplier purchases"><PurchaseOrdersPage/></RouteShell>}/>
      <Route path="/admin/suppliers" element={<RouteShell title="Suppliers"><ResourcePage type="suppliers"/></RouteShell>}/>
      <Route path="/admin/customers" element={<RouteShell title="Customers"><ResourcePage type="customers"/></RouteShell>}/>
      <Route path="/admin/reports" element={<RouteShell title="Reports"><ReportsPage/></RouteShell>}/>
      <Route path="/admin/feedback" element={<RouteShell title="Feedback"><AdminFeedback/></RouteShell>}/>
      <Route path="/admin/settings" element={<RouteShell title="Settings"><SettingsPage/></RouteShell>}/>
    </Route>
    <Route element={<Guard roles={["customer"]}/>}>
      <Route path="/shop" element={<RouteShell title="Products"><CustomerShop/></RouteShell>}/>
      <Route path="/cart" element={<RouteShell title="Checkout"><CartPage/></RouteShell>}/>
      <Route path="/my-orders" element={<RouteShell title="My orders"><OrdersPage customer/></RouteShell>}/>
      <Route path="/my-orders/:id" element={<RouteShell title="Order tracking"><CustomerOrderDetail/></RouteShell>}/>
    </Route>
    <Route element={<Guard roles={["supplier"]}/>}>
      <Route path="/supplier/products" element={<RouteShell title="My products"><ResourcePage type="products" readOnly/></RouteShell>}/>
      <Route path="/supplier/orders" element={<RouteShell title="Supplier orders"><OrdersPage supplier/></RouteShell>}/>
      <Route path="/supplier/orders/:id" element={<RouteShell title="Order details"><OrderDetail/></RouteShell>}/>
      <Route path="/supplier/purchase-orders" element={<RouteShell title="Purchase requests"><PurchaseOrdersPage supplier/></RouteShell>}/>
      <Route path="/supplier/profile" element={<RouteShell title="Profile"><SupplierProfile/></RouteShell>}/>
    </Route>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes>;
}
