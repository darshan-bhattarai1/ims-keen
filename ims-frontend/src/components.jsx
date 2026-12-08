import { useEffect, useRef, useState } from "react";
import { AlertCircle, LoaderCircle, Search, X } from "lucide-react";

export function Button({ children, variant = "primary", className = "", ...props }) {
  return <button className={`btn btn-${variant} ${className}`} {...props}>{children}</button>;
}
export function Spinner({ label = "Loading..." }) {
  return <div className="loading"><LoaderCircle className="spin" size={22} />{label}</div>;
}
export function EmptyState({ title = "Nothing here yet", text = "Records will appear here when available." }) {
  return <div className="empty"><div className="empty-icon"><AlertCircle size={20} /></div><strong>{title}</strong><span>{text}</span></div>;
}
export function StatusBadge({ value }) {
  const state = String(value || "pending").toLowerCase().replaceAll("_", " ");
  const cls = /paid|delivered|active|published|in stock/.test(state) ? "good" : /cancel|reject|failed|out of stock|inactive/.test(state) ? "bad" : /low|pending|processing|shipped|draft/.test(state) ? "warn" : "neutral";
  return <span className={`badge ${cls}`}>{state}</span>;
}
export function StatCard({ label, value, note, icon: Icon }) {
  return <article className="stat-card"><div className="stat-top"><span>{label}</span>{Icon && <span className="stat-icon"><Icon size={18} /></span>}</div><strong>{value ?? "—"}</strong>{note && <small>{note}</small>}</article>;
}
export function Modal({ title, onClose, children }) {
  return <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}><section className="modal"><header><h2>{title}</h2><button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button></header>{children}</section></div>;
}
export function DataTable({ columns, rows = [], loading, emptyTitle, onRowClick }) {
  if (loading) return <Spinner />;
  if (!rows.length) return <EmptyState title={emptyTitle || "No records found"} />;
  return <div className="table-wrap"><table><thead><tr>{columns.map((col) => <th key={col.key}>{col.label}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={row._id || row.id || i} onClick={() => onRowClick?.(row)}>{columns.map((col) => <td key={col.key}>{col.render ? col.render(row[col.key], row) : (row[col.key] ?? "—")}</td>)}</tr>)}</tbody></table></div>;
}
export function SearchBox({ value, onChange, placeholder = "Search...", onKeyDown }) {
  return <label className="searchbox"><Search size={16} /><input value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={onKeyDown} placeholder={placeholder} /></label>;
}
export function Toast({ toast, dismiss }) {
  if (!toast) return null;
  return <button className={`toast ${toast.type}`} onClick={dismiss}>{toast.message}<X size={15} /></button>;
}
export function useToast() {
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const notify = (message, type = "success", duration = 3600) => {
    window.clearTimeout(timer.current);
    setToast({ message, type });
    timer.current = window.setTimeout(() => setToast(null), duration);
  };
  const dismiss = () => {
    window.clearTimeout(timer.current);
    setToast(null);
  };
  return { toast, notify, dismiss };
}
export const money = (value) => `NPR ${Number(value || 0).toLocaleString("en-NP")}`;
