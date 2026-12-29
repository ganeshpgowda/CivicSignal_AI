import {
  ArrowUpDown,
  Clock,
  FileDown,
  FileSpreadsheet,
  FileText,
  History,
  Search,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { useReports } from '../context/ReportsContext'
import { DEPARTMENTS, ISSUE_CATEGORIES } from '../data/sampleData'
import { getSlaRemainingLabel, isReportOverdue } from '../services/healthService'
import type { DepartmentSlug, IssueCategorySlug, ReportStatus } from '../types/domain'
import { formatDateTime, formatRelativeDate } from '../utils/cn'
import {
  exportMonthlyPdfReport,
  exportReportsCsv,
  exportReportsExcel,
} from '../utils/exportReports'

export function ReportsManagementPage() {
  const { reports, setSelectedReportId, assignDepartment, fetchAuditTrail, isLoadingReports } =
    useReports()
  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategorySlug>('all')
  const [departmentFilter, setDepartmentFilter] = useState<'all' | DepartmentSlug>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all')
  const [sortBy, setSortBy] = useState<'priority' | 'newest'>('priority')
  const [showAuditFeed, setShowAuditFeed] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [serverAuditItems, setServerAuditItems] = useState<
    { id: string; entity_id: string; actor_name: string; action: string; created_at: string; details: Record<string, unknown> }[]
  >([])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = reports.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false
      if (departmentFilter !== 'all' && r.assignedDepartment !== departmentFilter) return false
      if (statusFilter !== 'all' && r.status !== statusFilter) return false
      if (!q) return true
      return (
        r.title.toLowerCase().includes(q) ||
        r.trackingCode.toLowerCase().includes(q) ||
        r.ward.toLowerCase().includes(q) ||
        r.reporterName.toLowerCase().includes(q)
      )
    })
    return list.sort((a, b) =>
      sortBy === 'priority'
        ? b.assessment.score - a.assessment.score
        : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
  }, [reports, query, categoryFilter, departmentFilter, statusFilter, sortBy])

  const globalAuditTrail = useMemo(() => {
    return reports
      .flatMap((r) =>
        r.statusHistory.map((h) => ({
          ...h,
          reportId: r.id,
          trackingCode: r.trackingCode,
        }))
      )
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 25)
  }, [reports])

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Export & Governance Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => exportReportsCsv(filtered)}>
            <FileDown className="h-3.5 w-3.5" />
            Export CSV
          </Button>
          <Button variant="outline" size="sm" onClick={() => exportReportsExcel(filtered)}>
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel (.xlsx)
          </Button>
          <Button size="sm" onClick={() => exportMonthlyPdfReport(filtered)}>
            <FileText className="h-3.5 w-3.5" />
            Download Monthly PDF
          </Button>
        </div>

        <Button
          variant={showAuditFeed ? 'secondary' : 'outline'}
          size="sm"
          onClick={async () => {
            const next = !showAuditFeed
            setShowAuditFeed(next)
            if (next) {
              setActionError(null)
              const res = await fetchAuditTrail(25, 0)
              if (res.ok && res.data) {
                setServerAuditItems(res.data)
              } else {
                setActionError(res.error ?? 'Could not load server audit trail.')
              }
            }
          }}
        >
          <History className="h-3.5 w-3.5" />
          {showAuditFeed ? 'Hide Audit Trail' : `Global Audit Trail (${serverAuditItems.length || globalAuditTrail.length})`}
        </Button>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {actionError}
        </div>
      )}

      {/* Collapsible Global Audit Trail (#23) */}
      {showAuditFeed && (
        <Card>
          <CardHeader
            title="Global Administrative Audit Trail"
            description="Every submission, status transition, department assignment, priority override, and human verification."
          />
          <div className="max-h-72 divide-y divide-white/55 overflow-y-auto">
            {serverAuditItems.length > 0
              ? serverAuditItems.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-6 py-3 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-indigo-600">
                          {entry.action}
                        </span>
                        <span className="font-semibold text-slate-900">{entry.actor_name}</span>
                      </div>
                      <p className="text-slate-600">
                        {entry.entity_id} · {JSON.stringify(entry.details)}
                      </p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDateTime(entry.created_at)}
                    </span>
                  </div>
                ))
              : globalAuditTrail.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedReportId(entry.reportId)}
                    className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 px-6 py-3 text-left text-xs transition-colors hover:bg-white/45"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-indigo-600">
                          {entry.trackingCode}
                        </span>
                        <span className="font-semibold text-slate-900">{entry.changedBy}</span>
                        <StatusBadge status={entry.newStatus} />
                      </div>
                      <p className="text-slate-600">{entry.note}</p>
                    </div>
                    <span className="shrink-0 text-[11px] text-slate-400">
                      {formatDateTime(entry.createdAt)}
                    </span>
                  </button>
                ))}
          </div>
        </Card>
      )}

      {/* Main Reports Table with Department Management (#21) & SLA Countdown (#22) */}
      <Card>
        <CardHeader
          title="Infrastructure Reports Queue"
          description="Assign departments inline, monitor live SLA countdowns, and export filtered views."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search ID, title, ward..."
                  className="liquid-input h-8.5 w-44 rounded-full pr-3 pl-8 text-xs focus:outline-none sm:w-52"
                />
              </div>

              <select
                value={departmentFilter}
                onChange={(e) => setDepartmentFilter(e.target.value as 'all' | DepartmentSlug)}
                className="liquid-input h-8.5 rounded-full px-3 text-xs text-slate-700 focus:outline-none"
              >
                <option value="all">All Departments</option>
                {DEPARTMENTS.map((d) => (
                  <option key={d.slug} value={d.slug}>
                    {d.shortName}
                  </option>
                ))}
              </select>

              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | IssueCategorySlug)}
                className="liquid-input h-8.5 rounded-full px-3 text-xs text-slate-700 focus:outline-none"
              >
                <option value="all">All Categories</option>
                {ISSUE_CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.shortName}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ReportStatus)}
                className="liquid-input h-8.5 rounded-full px-3 text-xs text-slate-700 focus:outline-none"
              >
                <option value="all">All Statuses</option>
                <option value="open">Open</option>
                <option value="triaged">Triaged</option>
                <option value="in_progress">In Progress</option>
                <option value="resolved">Resolved</option>
                <option value="dismissed">Dismissed</option>
              </select>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setSortBy((s) => (s === 'priority' ? 'newest' : 'priority'))}
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                {sortBy === 'priority' ? 'Priority' : 'Newest'}
              </Button>
            </div>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/60 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-5 py-3">Tracking / Issue</th>
                <th className="px-3 py-3">Category</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">SLA Target</th>
                <th className="px-3 py-3">Priority</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Created</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/50">
              {isLoadingReports ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    Loading reports from server...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No reports match the active filters.
                  </td>
                </tr>
              ) : (
                filtered.map((report) => {
                  const overdue = isReportOverdue(report)
                  const slaText = getSlaRemainingLabel(report)

                  return (
                    <tr key={report.id} className="transition-colors hover:bg-white/40">
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-slate-900">{report.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          <span className="font-mono font-medium text-indigo-600">
                            {report.trackingCode}
                          </span>{' '}
                          · {report.ward}
                        </p>
                      </td>
                      <td className="px-3 py-3.5">
                        <CategoryBadge category={report.category} />
                      </td>
                      <td className="px-3 py-3.5">
                        <select
                          value={report.assignedDepartment ?? 'roads'}
                          onChange={async (e) => {
                            setActionError(null)
                            const res = await assignDepartment(
                              report.id,
                              e.target.value as DepartmentSlug
                            )
                            if (!res.ok) {
                              setActionError(res.error ?? 'Failed to assign department.')
                            }
                          }}
                          aria-label={`Assign department for ${report.trackingCode}`}
                          className="liquid-input h-8 rounded-lg px-2 text-xs font-medium text-slate-700 focus:outline-none"
                        >
                          {DEPARTMENTS.map((d) => (
                            <option key={d.slug} value={d.slug}>
                              {d.shortName}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                            overdue
                              ? 'bg-rose-50 text-rose-700'
                              : report.status === 'resolved'
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-white/70 text-slate-600'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {slaText}
                        </span>
                      </td>
                      <td className="px-3 py-3.5">
                        <PriorityBadge
                          level={report.assessment.level}
                          score={report.assessment.score}
                        />
                      </td>
                      <td className="px-3 py-3.5">
                        <StatusBadge status={report.status} />
                      </td>
                      <td className="px-3 py-3.5 text-xs text-slate-500">
                        {formatRelativeDate(report.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedReportId(report.id)}
                        >
                          Inspect
                        </Button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  )
}
