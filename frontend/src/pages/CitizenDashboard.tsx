import {
  Award,
  CheckCircle2,
  Clock,
  Copy,
  FileEdit,
  Flag,
  MapPin,
  Plus,
  Search,
  Shield,
  Sparkles,
  ThumbsUp,
  Trash2,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Card, CardHeader } from '../components/ui/Card'
import { StatCard } from '../components/ui/StatCard'
import { useAuth } from '../context/AuthContext'
import { useI18n } from '../context/I18nContext'
import { useReports } from '../context/ReportsContext'
import { ISSUE_CATEGORIES } from '../data/sampleData'
import { findDuplicateMatches } from '../services/duplicateService'
import type { IssueCategorySlug } from '../types/domain'
import { computeAchievements } from '../utils/achievements'
import { formatRelativeDate } from '../utils/cn'

const ACHIEVEMENT_ICONS = {
  flag: Flag,
  thumbs: ThumbsUp,
  draft: FileEdit,
  shield: Shield,
  award: Award,
}

export function CitizenDashboard() {
  const {
    reports,
    drafts,
    draftError,
    setActiveDraft,
    deleteDraft,
    confirmReport,
    confirmedByMeIds,
    usedVoice,
    setIsNewReportOpen,
    setSelectedReportId,
    isLoadingReports,
  } = useReports()
  const { user } = useAuth()
  const { t } = useI18n()
  const [searchParams] = useSearchParams()

  const [query, setQuery] = useState('')
  const [categoryFilter, setCategoryFilter] = useState<'all' | IssueCategorySlug>('all')
  const [actionError, setActionError] = useState<string | null>(null)

  // Auto-open report modal when scanning a QR code (?track=CS-2026-XXXX)
  useEffect(() => {
    const trackCode = searchParams.get('track')
    if (!trackCode) return
    const target = reports.find(
      (r) => r.trackingCode.toLowerCase() === trackCode.toLowerCase()
    )
    if (target) {
      setSelectedReportId(target.id)
    }
  }, [searchParams, reports, setSelectedReportId])

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase()
    return reports.filter((report) => {
      if (categoryFilter !== 'all' && report.category !== categoryFilter) return false
      if (!q) return true
      return (
        report.title.toLowerCase().includes(q) ||
        report.trackingCode.toLowerCase().includes(q) ||
        report.address.toLowerCase().includes(q) ||
        report.ward.toLowerCase().includes(q)
      )
    })
  }, [reports, query, categoryFilter])

  const confirmedByMeCount = confirmedByMeIds.length

  const achievements = useMemo(
    () => computeAchievements(reports, confirmedByMeCount, drafts.length, usedVoice),
    [reports, confirmedByMeCount, drafts.length, usedVoice]
  )

  const openCount = reports.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed').length
  const resolvedCount = reports.filter((r) => r.status === 'resolved').length
  const unlockedCount = achievements.filter((a) => a.unlocked).length

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Hero Banner */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/35 bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white shadow-lg shadow-indigo-300/30 sm:flex-row sm:items-center">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-medium backdrop-blur">
            <Sparkles className="h-3 w-3" />
            {t('nav.citizen')}
          </span>
          <h2 className="mt-2.5 font-display text-2xl font-bold">{t('citizen.heroTitle')}</h2>
          <p className="mt-1 max-w-xl text-sm text-indigo-100">{t('citizen.heroSubtitle')}</p>
        </div>
        <Button
          onClick={() => {
            setActiveDraft(null)
            setIsNewReportOpen(true)
          }}
          className="shrink-0 bg-white text-indigo-700 hover:bg-indigo-50"
          size="lg"
        >
          <Plus className="h-4 w-4" />
          {t('btn.report')}
        </Button>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          title="Active Community Reports"
          value={openCount}
          subtitle="Open, triaged, or in progress"
          icon={Clock}
          iconBg="bg-indigo-500/12"
          iconColor="text-indigo-600"
        />
        <StatCard
          title="Resolved Issues"
          value={resolvedCount}
          subtitle="Verified with admin notes"
          icon={CheckCircle2}
          iconBg="bg-emerald-500/12"
          iconColor="text-emerald-600"
        />
        <StatCard
          title="Achievements Unlocked"
          value={`${unlockedCount}/${achievements.length}`}
          subtitle="Constructive participation"
          icon={Award}
          iconBg="bg-violet-500/12"
          iconColor="text-violet-600"
        />
      </div>

      {/* Action / Draft Errors */}
      {(actionError || draftError) && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
          {actionError ?? draftError}
        </div>
      )}

      {/* Offline Report Drafts (#14) */}
      {drafts.length > 0 && (
        <Card>
          <CardHeader
            title={`${t('citizen.draftsTitle')} (${drafts.length})`}
            description="Saved locally on your device so you can finish and submit when ready."
          />
          <div className="divide-y divide-white/55">
            {drafts.map((draft) => (
              <div
                key={draft.id}
                className="flex flex-wrap items-center justify-between gap-3 px-6 py-3.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {draft.title || 'Untitled Draft'}
                  </p>
                  <p className="text-xs text-slate-500">
                    Saved {formatRelativeDate(draft.savedAt)} · {draft.category}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setActiveDraft(draft)
                      setIsNewReportOpen(true)
                    }}
                  >
                    Resume Draft
                  </Button>
                  <button
                    type="button"
                    onClick={() => deleteDraft(draft.id)}
                    aria-label="Delete draft"
                    className="cursor-pointer rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Achievement System (#19) */}
      <Card>
        <CardHeader
          title={t('citizen.achievementsTitle')}
          description="Earn badges by submitting reports, confirming existing issues, saving offline drafts, or using voice dictation."
        />
        <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-5">
          {achievements.map((badge) => {
            const Icon = ACHIEVEMENT_ICONS[badge.icon]
            return (
              <div
                key={badge.id}
                className={`rounded-2xl border p-4 transition-all ${
                  badge.unlocked
                    ? 'liquid-glass-tint border-indigo-300/80'
                    : 'liquid-glass-subtle opacity-65'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div
                    className={`flex h-9 w-9 items-center justify-center rounded-xl ${
                      badge.unlocked
                        ? 'liquid-btn-primary text-white'
                        : 'bg-slate-200/70 text-slate-500'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </div>
                  <span className="font-mono text-[10px] font-bold text-indigo-700">
                    {badge.progress}
                  </span>
                </div>
                <p className="mt-3 text-xs font-bold text-slate-900">{badge.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
                  {badge.description}
                </p>
              </div>
            )
          })}
        </div>
      </Card>

      {/* Submitted & Community Reports with Confirmation (#17) */}
      <Card>
        <CardHeader
          title={t('citizen.trackTitle')}
          description="Search by tracking ID, landmark, or category. Confirm existing reports to help prioritize them."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search reports..."
                  className="liquid-input h-8.5 w-48 rounded-full pr-3 pl-8 text-xs focus:outline-none sm:w-56"
                />
              </div>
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
            </div>
          }
        />

        <div className="divide-y divide-white/55">
          {isLoadingReports ? (
            <div className="p-10 text-center text-sm text-slate-500">Loading reports...</div>
          ) : filteredReports.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              No reports found. Connect the backend or submit a new report.
            </div>
          ) : (
            filteredReports.map((report) => {
              const hasConfirmed = confirmedByMeIds.includes(report.id)
              const count = report.confirmationsCount ?? 0
              const similarCount = findDuplicateMatches(
                {
                  excludeId: report.id,
                  title: report.title,
                  description: report.description,
                  category: report.category,
                  latitude: report.latitude,
                  longitude: report.longitude,
                },
                reports
              ).length

              return (
                <div
                  key={report.id}
                  className="flex flex-col justify-between gap-3 px-6 py-4 transition-colors hover:bg-white/40 sm:flex-row sm:items-center"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedReportId(report.id)}
                    className="min-w-0 flex-1 cursor-pointer space-y-1.5 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-600">
                        {report.trackingCode}
                      </span>
                      <CategoryBadge category={report.category} />
                      <StatusBadge status={report.status} />
                      {similarCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700">
                          <Copy className="h-3 w-3" />
                          {similarCount} similar
                        </span>
                      )}
                    </div>
                    <p className="truncate text-sm font-semibold text-slate-900">{report.title}</p>
                    <p className="flex items-center gap-1.5 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      <span className="truncate">{report.address}</span>
                    </p>
                  </button>

                  <div className="flex shrink-0 items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={hasConfirmed}
                        onClick={async () => {
                          if (!user) {
                            setActionError('Please sign in to confirm a report.')
                            return
                          }
                          setActionError(null)
                          const res = await confirmReport(report.id)
                          if (!res.ok) {
                            setActionError(res.error ?? 'Could not confirm report.')
                          }
                        }}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-all disabled:cursor-default ${
                          hasConfirmed
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-indigo-200 bg-white/80 text-indigo-700 hover:bg-indigo-50'
                        }`}
                      >
                        <ThumbsUp className="h-3 w-3" />
                        {count}
                      </button>
                      <PriorityBadge
                        level={report.assessment.level}
                        score={report.assessment.score}
                      />
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {formatRelativeDate(report.createdAt)}
                    </span>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </Card>
    </div>
  )
}
