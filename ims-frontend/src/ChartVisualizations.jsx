import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { EmptyState, money } from "./components";

const BRAND_COLORS = ["var(--store-red)", "var(--store-gold)", "#405579", "#55a478", "#8b70c3"];

function LegendCustom({ data }) {
  return <div className="admin-chart-legend">{data.slice(0, 5).map((item, index) => <span key={`${item.name || "stock"}-${index}`}><i style={{ background: BRAND_COLORS[index] }}/>{item.name}</span>)}</div>;
}

function DashboardCharts({ sales, stock }) {
  return <div className="grid-2">
    <section className="card panel">
      <div className="panel-title"><h3>Monthly sales</h3><small>NK Gold & Action Flame</small></div>
      <div className="chart">{sales.length ? <ResponsiveContainer width="100%" height="100%"><AreaChart data={sales}><defs><linearGradient id="redFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#b91c1c" stopOpacity={.18}/><stop offset="100%" stopColor="#b91c1c" stopOpacity={0}/></linearGradient><linearGradient id="blueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#405579" stopOpacity={.14}/><stop offset="100%" stopColor="#405579" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="month" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(value) => money(value)}/><Area type="monotone" dataKey="nkGold" name="NK Gold" stroke="#b91c1c" fill="url(#redFill)" strokeWidth={2}/><Area type="monotone" dataKey="actionFlame" name="Action Flame" stroke="#405579" fill="url(#blueFill)" strokeWidth={2}/></AreaChart></ResponsiveContainer> : <EmptyState title="Sales data will appear here" text="Sales reports populate as orders are completed."/>}</div>
    </section>
    <section className="card panel">
      <div className="panel-title"><h3>Stock by category</h3><small>Current inventory units</small></div>
      <div className="chart">{stock.length ? <ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stock} dataKey="stock" nameKey="name" cx="50%" cy="48%" innerRadius={58} outerRadius={90} paddingAngle={3}>{stock.map((_, index) => <Cell key={index} fill={BRAND_COLORS[index % BRAND_COLORS.length]}/>)}</Pie><Tooltip/><LegendCustom data={stock}/></PieChart></ResponsiveContainer> : <EmptyState title="No stock summary yet" />}</div>
    </section>
  </div>;
}

function ReportChart({ mode, rows }) {
  if (!rows.length) {
    return <EmptyState title={mode === "sales" ? "No sales in this date range" : "No sales or purchases in this date range"}/>;
  }
  return <ResponsiveContainer width="100%" height="100%"><AreaChart data={rows}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#eff0f3"/><XAxis dataKey="date" tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><YAxis tick={{ fontSize: 10 }} axisLine={false} tickLine={false}/><Tooltip formatter={(value) => money(value)}/>{mode === "sales"
    ? <Area type="monotone" dataKey="revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/>
    : <><Area type="monotone" dataKey="salesRevenue" name="Sales revenue" stroke="#b91c1c" fill="#fbe8e8" strokeWidth={2}/><Area type="monotone" dataKey="purchaseCost" name="Purchase cost" stroke="#405579" fill="#e7ebf3" strokeWidth={2}/></>}
  </AreaChart></ResponsiveContainer>;
}

export default function ChartVisualizations({ mode, sales = [], stock = [], rows = [] }) {
  if (mode === "dashboard") return <DashboardCharts sales={sales} stock={stock}/>;
  return <ReportChart mode={mode} rows={rows}/>;
}
