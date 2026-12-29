import { BrainCircuit, Copy, Info, Layers, ShieldCheck } from 'lucide-react'
import { useMemo } from 'react'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { DUPLICATE_DETECTION_CONFIG } from '../config/intelligenceConfig'
import { useReports } from '../context/ReportsContext'
import { findDuplicateMatches } from '../services/duplicateService'

const SCORING_RUBRIC = [
  {
    label: 'Safety & Hazard Severity',
    weight: '35 pts',
    detail: 'Evaluates accident risk, active water loss, darkness, or exposed hazards.',
  },
  {
    label: 'Category Base Risk',
    weight: '20 pts',
    detail: 'Weighted by municipal SLA urgency (e.g., water leaks 12h vs. park amenities 72h).',
  },
  {
    label: 'Cluster Density',
    weight: '20 pts',
    detail: 'Higher weight when multiple open reports occur within the same geographic radius.',
  },
  {
    label: 'Unresolved Age',
    weight: '15 pts',
    detail: 'Escalates automatically as elapsed time approaches or exceeds SLA target.',
  },
  {
    label: 'Critical Proximity',
    weight: '10 pts',
    detail: 'Boosts incidents adjacent to schools, hospitals, transit exits, and arterial roads.',
  },
]

export function IntelligenceEnginePage() {
  const { reports, clusters, geoHotspots, geoEngine, geoError, isLoadingGeo, setSelectedReportId } = useReports()

  const duplicateFlagged = useMemo(() => {
    return reports
      .map((report) => ({
        report,
        matches: findDuplicateMatches(
          {
            excludeId: report.id,
            title: report.title,
            description: report.description,
            category: report.category,
            latitude: report.latitude,
            longitude: report.longitude,
          },
          reports,
          {
            maxDistanceMeters: DUPLICATE_DETECTION_CONFIG.maxDistanceMeters,
            minCombinedScore: DUPLICATE_DETECTION_CONFIG.minCombinedScore,
            limit: DUPLICATE_DETECTION_CONFIG.defaultLimit,
          }
        ),
      }))
      .filter((entry) => entry.matches.length > 0)
  }, [reports])

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Honesty Notice */}
      <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 text-sm text-indigo-900">
        <Info className="mt-0.5 h-5 w-5 shrink-0 text-indigo-600" />
        <div>
          <p className="font-semibold">Phase 1 Transparency Notice</p>
          <p className="mt-0.5 text-xs leading-relaxed text-indigo-800">
            This view demonstrates the Infrastructure Intelligence Engine UX using{' '}
            <strong>sample data and transparent rule-based heuristics</strong> (keyword matching,
            SLA weights, and simple distance checks). Real computer vision classification, image
            embeddings, and PostGIS DBSCAN clustering will be wired in Phases 2 and 3.
          </p>
        </div>
      </div>

      {/* Scoring Rubric */}
      <Card>
        <CardHeader
          title="Explainable Priority Scoring Rubric (0–100)"
          description="Every recommendation exposes the exact contribution of each factor."
        />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
          {SCORING_RUBRIC.map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4"
            >
              <span className="inline-block rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                Max {item.weight}
              </span>
              <h4 className="mt-2.5 text-sm font-semibold text-slate-900">{item.label}</h4>
              <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.detail}</p>
            </div>
          ))}
        </div>
      </Card>

      {/* Geographic Clusters (live database-backed /api/v1/geo/clusters) */}
      <Card>
        <CardHeader
          title="Geographically Grouped Clusters"
          description={
            geoEngine
              ? `Live database clustering (${geoEngine}) — observed proximity only, requires human review.`
              : 'Database-backed incidents grouped along the same corridor to help teams address root causes.'
          }
        />
        <div className="grid gap-4 p-5 md:grid-cols-2">
          {isLoadingGeo && (
            <p className="col-span-full text-sm text-slate-500">
              Loading live geospatial clusters from database...
            </p>
          )}
          {!isLoadingGeo && geoError && (
            <p className="col-span-full rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
              {geoError}
            </p>
          )}
          {!isLoadingGeo && !geoError && clusters.length === 0 && (
            <p className="col-span-full rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600">
              No active geographic clusters found in the database yet. Clusters appear when at least
              2 active reports fall within the clustering radius.
            </p>
          )}
          {!isLoadingGeo &&
            !geoError &&
            clusters.map((cluster) => {
              const members = reports.filter((r) => cluster.reportIds.includes(r.id))
              const hotspot = geoHotspots.find((h) => h.hotspot_id === cluster.id)
              return (
                <div
                  key={cluster.id}
                  className="space-y-3 rounded-2xl border border-violet-200/80 bg-violet-50/30 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-violet-700">
                        <Layers className="h-3.5 w-3.5" />
                        {cluster.id} · {cluster.radiusMeters}m radius
                        {hotspot ? ` · ${hotspot.trend}` : ''}
                      </p>
                      <h4 className="mt-1 text-sm font-semibold text-slate-900">{cluster.label}</h4>
                    </div>
                    <CategoryBadge category={cluster.category} />
                  </div>
                  <p className="text-xs text-slate-600">
                    {hotspot ? hotspot.explanation : cluster.summary}
                  </p>
                  {hotspot && (
                    <p className="text-[11px] font-medium text-amber-700">
                      {hotspot.observed_vs_predicted_note}
                    </p>
                  )}
                  <div className="space-y-1.5">
                    {members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedReportId(m.id)}
                        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-white bg-white px-3 py-2 text-left text-xs shadow-2xs transition-colors hover:border-indigo-200"
                      >
                        <span className="truncate font-medium text-slate-800">
                          <strong className="font-mono text-indigo-600">{m.trackingCode}</strong> ·{' '}
                          {m.title}
                        </span>
                        <PriorityBadge level={m.assessment.level} score={m.assessment.score} />
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
        </div>
      </Card>

      {/* Potential Duplicates Review Queue */}
      <Card>
        <CardHeader
          title="Potential Duplicate / Related Reports"
          description="Flagged for human verification — the engine never merges or closes reports automatically."
        />
        <div className="divide-y divide-slate-100">
          {duplicateFlagged.map(({ report, matches }) => (
            <div
              key={report.id}
              className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Copy className="h-3.5 w-3.5 text-amber-600" />
                  <span className="font-mono text-xs font-semibold text-indigo-600">
                    {report.trackingCode}
                  </span>
                  <StatusBadge status={report.status} />
                  <PriorityBadge level={report.assessment.level} score={report.assessment.score} />
                </div>
                <p className="text-sm font-semibold text-slate-900">{report.title}</p>
                <p className="text-xs text-slate-600">
                  Potential similarity match (requires human review):{' '}
                  {matches
                    .slice(0, 2)
                    .map(
                      (m) =>
                        `${m.trackingCode} (${Math.round(m.combinedScore * 100)}%, ${m.distanceMeters}m)`
                    )
                    .join(' · ')}
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setSelectedReportId(report.id)}>
                Review &amp; Override
              </Button>
            </div>
          ))}
        </div>
      </Card>

      <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
        <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-600" />
        <p>
          <strong className="text-slate-900">Human-in-the-Loop Policy:</strong> AI modules assist
          with triage, clustering, and duplicate discovery. Only authorized municipal
          administrators can verify, override priority, or mark reports as resolved.
        </p>
        <BrainCircuit className="ml-auto hidden h-5 w-5 shrink-0 text-indigo-400 sm:block" />
      </div>
    </div>
  )
}
