import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Layers,
} from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { IssueMap } from '../components/map/IssueMap'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { useReports } from '../context/ReportsContext'
import { ISSUE_CATEGORIES } from '../data/sampleData'
import { formatRelativeDate } from '../utils/cn'

const PRIORITY_COLORS = {
  critical: '#e11d48',
  high: '#f97316',
  medium: '#eab308',
  low: '#94a3b8',
}

export function AdminDashboard() {
  const { reports, clusters, setSelectedReportId } = useReports()

  const stats = useMemo(() => {
    const total = reports.length
    const open = reports.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed').length
    const resolved = reports.filter((r) => r.status === 'resolved').length
    const critical = reports.filter((r) => r.assessment.level === 'critical').length
    return { total, open, resolved, critical }
  }, [reports])

  const categoryChartData = useMemo(
    () =>
      ISSUE_CATEGORIES.map((cat) => ({
        name: cat.shortName,
        count: reports.filter((r) => r.category === cat.slug).length,
        color: cat.color,
      })),
    [reports]
  )

  const priorityChartData = useMemo(
    () =>
      (['critical', 'high', 'medium', 'low'] as const).map((level) => ({
        name: level.charAt(0).toUpperCase() + level.slice(1),
        value: reports.filter((r) => r.assessment.level === level).length,
        color: PRIORITY_COLORS[level],
      })),
    [reports]
  )

  const recentPriorityReports = useMemo(
    () => [...reports].sort((a, b) => b.assessment.score - a.assessment.score).slice(0, 6),
    [reports]
  )

  return (
    <div className="space-y-6 animate-fade-in">
      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Reports"
          value={stats.total}
          subtitle={`${stats.open} open + ${stats.resolved} resolved`}
          icon={ClipboardList}
          iconBg="bg-indigo-50"
          iconColor="text-indigo-600"
        />
        <StatCard
          title="Open & Active"
          value={stats.open}
          subtitle="Excludes resolved & dismissed"
          icon={Layers}
          iconBg="bg-violet-50"
          iconColor="text-violet-600"
        />
        <StatCard
          title="Critical Priority"
          value={stats.critical}
          subtitle="Score ≥ 80/100"
          icon={AlertTriangle}
          iconBg="bg-rose-50"
          iconColor="text-rose-600"
        />
        <StatCard
          title="Resolved Issues"
          value={stats.resolved}
          subtitle={`${stats.total ? Math.round((stats.resolved / stats.total) * 100) : 0}% completion`}
          icon={CheckCircle2}
          iconBg="bg-emerald-50"
          iconColor="text-emerald-600"
          trendPositive
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Issue Category Distribution"
            description="Volume of complaints across municipal infrastructure categories"
          />
          <div className="h-64 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={categoryChartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: '#f8fafc' }}
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    boxShadow: '0 8px 20px -6px rgba(15,23,42,0.12)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={48}>
                  {categoryChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Priority Distribution"
            description="Explainable score tiers (Phase 1 heuristic)"
          />
          <div className="flex h-64 flex-col items-center justify-center p-4">
            <ResponsiveContainer width="100%" height="78%">
              <PieChart>
                <Pie
                  data={priorityChartData}
                  dataKey="value"
                  nameKey="name"
                  innerRadius={52}
                  outerRadius={78}
                  paddingAngle={3}
                >
                  {priorityChartData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    fontSize: 12,
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
              {priorityChartData.map((entry) => (
                <span key={entry.name} className="inline-flex items-center gap-1.5 text-slate-600">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: entry.color }}
                  />
                  {entry.name}: <strong className="text-slate-900">{entry.value}</strong>
                </span>
              ))}
            </div>
          </div>
        </Card>
      </div>

      {/* Map Snapshot */}
      <Card>
        <CardHeader
          title="Geographic Issue Distribution"
          description="Live OpenStreetMap layer showing database-backed reports and live Haversine clusters"
          action={
            <Link to="/map">
              <Button variant="outline" size="sm">
                Full Map Explorer
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
        <div className="p-4">
          <IssueMap
            reports={reports}
            clusters={clusters}
            heightClass="h-[360px]"
            onSelectReport={(id) => setSelectedReportId(id)}
          />
        </div>
      </Card>

      {/* Highest Priority Reports Table */}
      <Card>
        <CardHeader
          title="Highest Priority Queue"
          description="Sorted by explainable priority score. Click any report to review factors, override score, or update status."
          action={
            <Link to="/reports">
              <Button variant="ghost" size="sm">
                View All Reports
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          }
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/60 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-5 py-3">Report</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Priority</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Reported</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recentPriorityReports.map((report) => (
                <tr key={report.id} className="transition-colors hover:bg-slate-50/80">
                  <td className="px-5 py-3.5">
                    <p className="font-medium text-slate-900">{report.title}</p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {report.trackingCode} · {report.ward}
                    </p>
                  </td>
                  <td className="px-4 py-3.5">
                    <CategoryBadge category={report.category} />
                  </td>
                  <td className="px-4 py-3.5">
                    <PriorityBadge level={report.assessment.level} score={report.assessment.score} />
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={report.status} />
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-500">
                    {formatRelativeDate(report.createdAt)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setSelectedReportId(report.id)}
                    >
                      Manage
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
