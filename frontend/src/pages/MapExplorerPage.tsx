import { Globe2, Layers, MapPin } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { IssueMap } from '../components/map/IssueMap'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/ui/Badge'
import { Card } from '../components/ui/Card'
import { useReports } from '../context/ReportsContext'
import { ISSUE_CATEGORIES } from '../data/sampleData'
import type { IssueCategorySlug, ReportStatus } from '../types/domain'
import { cn } from '../utils/cn'

export function MapExplorerPage() {
  const { reports, clusters, setSelectedReportId } = useReports()
  const [selectedCategory, setSelectedCategory] = useState<'all' | IssueCategorySlug>('all')
  const [selectedStatus, setSelectedStatus] = useState<'all' | ReportStatus>('all')
  const [showClusters, setShowClusters] = useState(true)

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => {
        if (selectedCategory !== 'all' && r.category !== selectedCategory) return false
        if (selectedStatus !== 'all' && r.status !== selectedStatus) return false
        return true
      }),
    [reports, selectedCategory, selectedStatus]
  )

  return (
    <div className="space-y-4 animate-fade-in">
      {/* Filter Toolbar */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={cn(
                'cursor-pointer rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                selectedCategory === 'all'
                  ? 'border-indigo-600 bg-indigo-600 text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              )}
            >
              All ({reports.length})
            </button>
            {ISSUE_CATEGORIES.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setSelectedCategory(cat.slug)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  selectedCategory === cat.slug
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: cat.color }} />
                {cat.shortName}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2.5">
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value as 'all' | ReportStatus)}
              className="h-8.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="triaged">Triaged</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>

            <button
              type="button"
              onClick={() => setShowClusters((v) => !v)}
              className={cn(
                'inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors',
                showClusters
                  ? 'border-violet-300 bg-violet-50 text-violet-700'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              )}
            >
              <Layers className="h-3.5 w-3.5" />
              Clusters {showClusters ? 'On' : 'Off'}
            </button>

            <Link
              to="/globe"
              className="inline-flex h-8.5 items-center gap-1.5 rounded-lg border border-cyan-300/60 bg-indigo-600 px-3 text-xs font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              <Globe2 className="h-3.5 w-3.5" />
              3D Globe (POC)
            </Link>
          </div>
        </div>
      </Card>

      {/* Map + Side List */}
      <div className="grid gap-4 lg:grid-cols-4">
        <div className="lg:col-span-3">
          <IssueMap
            reports={filteredReports}
            clusters={clusters}
            showClusters={showClusters}
            heightClass="h-[580px]"
            onSelectReport={(id) => setSelectedReportId(id)}
          />
        </div>

        <Card className="flex max-h-[580px] flex-col overflow-hidden">
          <div className="border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Visible Incidents ({filteredReports.length})
            </h3>
            <p className="text-[11px] text-slate-500">Click an item to open full details</p>
          </div>
          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {filteredReports.map((report) => (
              <button
                key={report.id}
                type="button"
                onClick={() => setSelectedReportId(report.id)}
                className="w-full cursor-pointer space-y-1.5 px-4 py-3 text-left transition-colors hover:bg-slate-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-indigo-600">
                    {report.trackingCode}
                  </span>
                  <PriorityBadge level={report.assessment.level} score={report.assessment.score} />
                </div>
                <p className="line-clamp-2 text-xs font-semibold text-slate-900">{report.title}</p>
                <div className="flex items-center gap-1 text-[11px] text-slate-500">
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate">{report.ward}</span>
                </div>
                <div className="flex flex-wrap gap-1 pt-0.5">
                  <CategoryBadge category={report.category} />
                  <StatusBadge status={report.status} />
                </div>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  )
}
