import {
  Activity,
  AlertTriangle,
  Clock,
  Info,
  ShieldCheck,
  TrendingUp,
} from 'lucide-react'
import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CategoryBadge } from '../components/ui/Badge'
import { Card, CardHeader } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { useReports } from '../context/ReportsContext'
import {
  computeCityHealthIndex,
  computeWardHealthScores,
  generatePredictiveInsights,
  isReportOverdue,
} from '../services/healthService'
import { cn } from '../utils/cn'

const GRADE_STYLES = {
  A: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  B: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  C: 'bg-amber-50 text-amber-700 border-amber-200',
  D: 'bg-rose-50 text-rose-700 border-rose-200',
}

function healthBarColor(score: number) {
  if (score >= 80) return '#10b981'
  if (score >= 62) return '#6366f1'
  if (score >= 45) return '#f59e0b'
  return '#e11d48'
}

export function AnalyticsPage() {
  const { reports } = useReports()

  const wardScores = useMemo(() => computeWardHealthScores(reports), [reports])
  const cityHealth = useMemo(() => computeCityHealthIndex(wardScores), [wardScores])
  const insights = useMemo(
    () => generatePredictiveInsights(reports, wardScores),
    [reports, wardScores]
  )
  const overdueCount = useMemo(() => reports.filter(isReportOverdue).length, [reports])
  const criticalWards = wardScores.filter((w) => w.riskLevel === 'Critical').length

  const chartData = wardScores.map((w) => ({
    name: w.ward.replace(/^Ward \d+\s*[—-]\s*/, ''),
    score: w.score,
    open: w.openReports,
  }))

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Honesty Notice */}
      <div className="liquid-glass-tint flex items-start gap-3 rounded-2xl p-4 text-xs text-indigo-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
        <p className="leading-relaxed">
          <strong>100% Free Statistical Analytics:</strong> Health scores and risk alerts are
          computed deterministically in real time from active report counts, SLA elapsed ratios,
          and geospatial clusters — with no external API calls or fabricated ML forecasts.
        </p>
      </div>

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="City Health Index"
          value={`${cityHealth}/100`}
          subtitle="Weighted across all wards"
          icon={Activity}
          iconBg="bg-indigo-500/12"
          iconColor="text-indigo-600"
        />
        <StatCard
          title="Overdue SLA Reports"
          value={overdueCount}
          subtitle="Exceeded category SLA target"
          icon={Clock}
          iconBg="bg-rose-500/12"
          iconColor="text-rose-600"
        />
        <StatCard
          title="High-Risk Wards"
          value={criticalWards}
          subtitle="Health score below 45"
          icon={AlertTriangle}
          iconBg="bg-amber-500/12"
          iconColor="text-amber-600"
        />
        <StatCard
          title="Active Risk Signals"
          value={insights.length}
          subtitle="Statistically derived alerts"
          icon={TrendingUp}
          iconBg="bg-violet-500/12"
          iconColor="text-violet-600"
        />
      </div>

      {/* Ward Health Chart + Predictive Alerts */}
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Ward Infrastructure Health Scores"
            description="Higher score = fewer open, critical, and overdue reports."
          />
          <div className="h-72 p-4">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#475569' }}
                  axisLine={false}
                  tickLine={false}
                  angle={-15}
                  textAnchor="end"
                />
                <YAxis
                  domain={[0, 100]}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(255,255,255,0.4)' }}
                  contentStyle={{
                    borderRadius: 12,
                    border: '1px solid rgba(255,255,255,0.9)',
                    background: 'rgba(255,255,255,0.88)',
                    fontSize: 12,
                  }}
                />
                <Bar dataKey="score" radius={[8, 8, 0, 0]} maxBarSize={48}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={healthBarColor(entry.score)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader
            title="Predictive Risk Alerts"
            description="Statistical SLA burn & corridor velocity warnings."
          />
          <div className="max-h-72 space-y-3 overflow-y-auto p-4">
            {insights.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center text-xs text-slate-500">
                <ShieldCheck className="h-8 w-8 text-emerald-500" />
                <p className="mt-2 font-medium text-slate-700">All wards within safe thresholds</p>
              </div>
            ) : (
              insights.map((insight) => (
                <div key={insight.id} className="liquid-glass-subtle rounded-2xl p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">{insight.title}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[10px] font-bold',
                        insight.riskLevel === 'High'
                          ? 'bg-rose-100 text-rose-700'
                          : insight.riskLevel === 'Moderate'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-indigo-100 text-indigo-700'
                      )}
                    >
                      {insight.metric}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">{insight.explanation}</p>
                  <p className="mt-1.5 font-medium text-indigo-700">
                    Suggested action: {insight.recommendation}
                  </p>
                </div>
              ))
            )}
          </div>
        </Card>
      </div>

      {/* Ward Breakdown Table */}
      <Card>
        <CardHeader
          title="Ward-by-Ward Health Breakdown"
          description="Sorted from lowest health score (highest urgency) to healthiest."
        />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-left text-sm">
            <thead>
              <tr className="border-b border-white/60 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                <th className="px-6 py-3">Ward</th>
                <th className="px-4 py-3">Health Score</th>
                <th className="px-4 py-3">Grade</th>
                <th className="px-4 py-3">Open / Critical</th>
                <th className="px-4 py-3">Overdue SLA</th>
                <th className="px-6 py-3">Top Issue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/50">
              {wardScores.map((w) => (
                <tr key={w.ward} className="transition-colors hover:bg-white/40">
                  <td className="px-6 py-3.5 font-medium text-slate-900">{w.ward}</td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2.5">
                      <div className="h-2 w-24 overflow-hidden rounded-full bg-white/70">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${w.score}%`,
                            backgroundColor: healthBarColor(w.score),
                          }}
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-900">{w.score}</span>
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={cn(
                        'inline-flex h-6 w-6 items-center justify-center rounded-full border text-xs font-bold',
                        GRADE_STYLES[w.grade]
                      )}
                    >
                      {w.grade}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-slate-700">
                    {w.openReports} open ·{' '}
                    <span className="font-semibold text-rose-600">{w.criticalOpen} critical</span>
                  </td>
                  <td className="px-4 py-3.5 text-xs">
                    {w.overdueCount > 0 ? (
                      <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold text-rose-700">
                        {w.overdueCount} overdue
                      </span>
                    ) : (
                      <span className="text-emerald-700">On track</span>
                    )}
                  </td>
                  <td className="px-6 py-3.5">
                    <CategoryBadge category={w.topCategory} />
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
