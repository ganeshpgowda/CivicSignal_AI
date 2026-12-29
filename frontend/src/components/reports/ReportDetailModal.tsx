import {
  AlertTriangle,
  BrainCircuit,
  Building,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  QrCode,
  RotateCcw,
  ShieldAlert,
  ThumbsUp,
  User,
} from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../context/I18nContext'
import { DUPLICATE_DETECTION_CONFIG } from '../../config/intelligenceConfig'
import { useReports } from '../../context/ReportsContext'
import { DEPARTMENT_MAP, DEPARTMENTS } from '../../data/sampleData'
import { findDuplicateMatches } from '../../services/duplicateService'
import { getSlaRemainingLabel, isReportOverdue } from '../../services/healthService'
import type { DepartmentSlug, ReportStatus } from '../../types/domain'
import { formatDateTime } from '../../utils/cn'
import { formatCoordinates, maskEmail } from '../../utils/privacy'
import { CategoryBadge, PriorityBadge, StatusBadge } from '../ui/Badge'
import { BeforeAfterSlider } from '../ui/BeforeAfterSlider'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

const STATUS_OPTIONS: { value: ReportStatus; label: string }[] = [
  { value: 'open', label: 'Open' },
  { value: 'triaged', label: 'Triaged' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
  { value: 'dismissed', label: 'Dismissed' },
]

export function ReportDetailModal() {
  const {
    reports,
    activeRole,
    selectedReportId,
    setSelectedReportId,
    updateReportStatus,
    assignDepartment,
    verifyResolution,
    overridePriority,
    addResolutionEvidence,
    confirmReport,
    confirmedByMeIds,
  } = useReports()
  const { user } = useAuth()
  const { t } = useI18n()

  const report = reports.find((r) => r.id === selectedReportId) ?? null

  const [newStatus, setNewStatus] = useState<ReportStatus>('triaged')
  const [statusNote, setStatusNote] = useState('')
  const [overrideScore, setOverrideScore] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [evidenceCaption, setEvidenceCaption] = useState('')
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null)
  const [evidencePreview, setEvidencePreview] = useState<string | null>(null)
  const [verificationNote, setVerificationNote] = useState('')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  // Real local Haversine + TF-IDF duplicate matches computed dynamically
  const liveDuplicates = useMemo(() => {
    if (!report) return []
    return findDuplicateMatches(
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
        limit: 3,
      }
    )
  }, [report, reports])

  if (!report) return null

  const isAdmin = activeRole === 'admin'
  const overdue = isReportOverdue(report)
  const slaLabel = getSlaRemainingLabel(report)
  const dept = report.assignedDepartment ? DEPARTMENT_MAP[report.assignedDepartment] : null
  const hasConfirmed = confirmedByMeIds.includes(report.id)
  const confirmations = report.confirmationsCount ?? 0
  const qrPayload = `${window.location.origin}/citizen?track=${encodeURIComponent(report.trackingCode)}`

  const showToast = (msg: string) => {
    setActionError(null)
    setFeedback(msg)
    setTimeout(() => setFeedback(null), 3500)
  }

  const handleStatusSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isBusy) return
    setIsBusy(true)
    setActionError(null)
    try {
      const res = await updateReportStatus(report.id, newStatus, statusNote)
      if (!res.ok) {
        setActionError(res.error ?? 'Failed to update status.')
        return
      }
      setStatusNote('')
      showToast(`Status updated to ${newStatus.replace('_', ' ')}.`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleOverrideSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isBusy) return
    const num = Number(overrideScore)
    if (Number.isNaN(num) || !overrideReason.trim()) return
    setIsBusy(true)
    setActionError(null)
    try {
      const res = await overridePriority(report.id, num, overrideReason)
      if (!res.ok) {
        setActionError(res.error ?? 'Failed to override priority.')
        return
      }
      setOverrideScore('')
      setOverrideReason('')
      showToast(`Priority overridden to ${Math.max(0, Math.min(100, Math.round(num)))}/100.`)
    } finally {
      setIsBusy(false)
    }
  }

  const handleEvidenceFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setEvidenceFile(file)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') setEvidencePreview(reader.result)
    }
    reader.readAsDataURL(file)
  }

  const handleEvidenceSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (!evidenceFile || isBusy) return
    setIsBusy(true)
    setActionError(null)
    try {
      const res = await addResolutionEvidence(report.id, evidenceFile, evidenceCaption)
      if (!res.ok) {
        setActionError(res.error ?? 'Failed to upload resolution evidence.')
        return
      }
      setEvidenceFile(null)
      setEvidencePreview(null)
      setEvidenceCaption('')
      showToast('Resolution evidence uploaded to server.')
    } finally {
      setIsBusy(false)
    }
  }

  return (
    <Modal
      open={Boolean(report)}
      onClose={() => setSelectedReportId(null)}
      title={report.title}
      subtitle={`${report.trackingCode} · Reported by ${report.reporterName} (${isAdmin ? report.reporterEmail : maskEmail(report.reporterEmail)})`}
      size="xl"
    >
      <div className="space-y-6">
        {feedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-800">
            {feedback}
          </div>
        )}
        {actionError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm font-medium text-rose-700">
            {actionError}
          </div>
        )}

        {/* Badges & Meta */}
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={report.category} />
          <StatusBadge status={report.status} />
          <PriorityBadge level={report.assessment.level} score={report.assessment.score} />
          {dept && (
            <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50/80 px-2.5 py-0.5 text-xs font-medium text-sky-700">
              <Building className="h-3 w-3" />
              {dept.shortName}
            </span>
          )}
          <span
            className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
              overdue
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-slate-200 bg-white/70 text-slate-600'
            }`}
          >
            SLA: {slaLabel}
          </span>
          {report.verificationStatus === 'verified' && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              Verified
            </span>
          )}
          {report.isSampleData && (
            <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
              Sample Record
            </span>
          )}
          <button
            type="button"
            disabled={hasConfirmed || isBusy}
            onClick={async () => {
              if (!user) {
                setActionError('Please sign in to confirm a community report.')
                return
              }
              setIsBusy(true)
              setActionError(null)
              try {
                const res = await confirmReport(report.id)
                if (!res.ok) {
                  setActionError(res.error ?? 'Could not confirm report.')
                  return
                }
                showToast('Thank you! Community confirmation saved to database.')
              } finally {
                setIsBusy(false)
              }
            }}
            className={`ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all disabled:cursor-default ${
              hasConfirmed
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'liquid-btn-primary text-white'
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" />
            {hasConfirmed ? t('btn.confirmed') : t('btn.confirm')} · {confirmations}
          </button>
        </div>

        {/* Summary & Priority */}
        <div className="grid gap-5 md:grid-cols-5">
          <div className="space-y-4 md:col-span-3">
            <div className="liquid-glass-subtle rounded-2xl p-4">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                Description
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{report.description}</p>
            </div>

            {/* Interactive Before/After Comparison Slider when both exist */}
            {report.imageUrl && report.resolutionEvidence.length > 0 ? (
              <BeforeAfterSlider
                beforeUrl={report.imageUrl}
                afterUrl={report.resolutionEvidence[report.resolutionEvidence.length - 1].url}
              />
            ) : (
              report.imageUrl && (
                <div className="overflow-hidden rounded-2xl border border-white/80">
                  <img
                    src={report.imageUrl}
                    alt={report.title}
                    className="max-h-64 w-full object-cover"
                  />
                </div>
              )
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="liquid-glass-subtle flex items-start gap-2.5 rounded-2xl p-3">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">{report.ward}</p>
                  <p className="mt-0.5 text-slate-600">{report.address}</p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500">
                    {formatCoordinates(report.latitude, report.longitude, isAdmin)}
                  </p>
                </div>
              </div>
              <div className="liquid-glass-subtle flex items-start gap-2.5 rounded-2xl p-3">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">Reported</p>
                  <p className="mt-0.5 text-slate-600">{formatDateTime(report.createdAt)}</p>
                  <p className="mt-1 text-slate-500">
                    Updated {formatDateTime(report.updatedAt)}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Explainable Priority Breakdown */}
          <div className="md:col-span-2">
            <div className="liquid-glass-tint rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BrainCircuit className="h-4 w-4 text-indigo-600" />
                  <h4 className="text-sm font-semibold text-slate-900">Priority Breakdown</h4>
                </div>
                <span className="font-display text-xl font-bold text-indigo-700">
                  {report.assessment.score}
                  <span className="text-xs font-medium text-slate-500">/100</span>
                </span>
              </div>
              <p className="mt-1 text-[11px] text-indigo-700">
                Transparent rule-based formula — human override always enabled.
              </p>

              <div className="mt-3 space-y-2.5">
                {report.assessment.factors.map((factor) => {
                  const pct = Math.round((factor.score / factor.maxScore) * 100)
                  return (
                    <div key={factor.label}>
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{factor.label}</span>
                        <span className="font-semibold text-slate-900">
                          {factor.score}/{factor.maxScore}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/70">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600">{factor.explanation}</p>
                    </div>
                  )
                })}
              </div>

              {report.assessment.adminOverrideReason && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                  <p className="font-semibold">Admin Override Applied</p>
                  <p className="mt-0.5">{report.assessment.adminOverrideReason}</p>
                </div>
              )}

              <div className="mt-3 flex items-start gap-1.5 rounded-lg bg-white/70 p-2 text-[11px] text-slate-600">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span>AI suggestions never automatically verify or resolve a report.</span>
              </div>
            </div>
          </div>
        </div>

        {/* Real Haversine + TF-IDF Duplicate Candidates */}
        {liveDuplicates.length > 0 && (
          <div className="rounded-2xl border border-amber-200/85 bg-amber-50/70 p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
              <Copy className="h-4 w-4 text-amber-600" />
              Similar Reports (Haversine + TF-IDF Cosine Similarity)
            </div>
            <div className="mt-3 space-y-2">
              {liveDuplicates.map((match) => (
                <button
                  key={match.reportId}
                  type="button"
                  onClick={() => setSelectedReportId(match.reportId)}
                  className="flex w-full cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white/90 px-3 py-2.5 text-left text-xs transition-colors hover:bg-white"
                >
                  <div>
                    <span className="font-mono font-semibold text-indigo-600">
                      {match.trackingCode}
                    </span>
                    <span className="ml-2 font-medium text-slate-900">{match.title}</span>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {match.reasons.join(' · ')}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
                    {Math.round(match.combinedScore * 100)}% match
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Admin Actions */}
        {isAdmin && (
          <div className="grid gap-4 border-t border-white/60 pt-5 md:grid-cols-2">
            <div className="space-y-4">
              {/* Department Assignment */}
              <div className="liquid-glass-subtle space-y-2.5 rounded-2xl p-4">
                <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                  <Building className="h-4 w-4 text-indigo-600" />
                  Assign Department
                </h4>
                <select
                  value={report.assignedDepartment ?? 'roads'}
                  disabled={isBusy}
                  onChange={async (e) => {
                    const slug = e.target.value as DepartmentSlug
                    setIsBusy(true)
                    setActionError(null)
                    try {
                      const res = await assignDepartment(report.id, slug)
                      if (!res.ok) {
                        setActionError(res.error ?? 'Failed to assign department.')
                        return
                      }
                      showToast(`Assigned to ${DEPARTMENT_MAP[slug].shortName}.`)
                    } finally {
                      setIsBusy(false)
                    }
                  }}
                  className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d.slug} value={d.slug}>
                      {d.name} (SLA {d.slaHours}h)
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Update */}
              <form
                onSubmit={handleStatusSubmit}
                className="liquid-glass-subtle space-y-3 rounded-2xl p-4"
              >
                <h4 className="text-sm font-semibold text-slate-900">Update Issue Status</h4>
                <select
                  value={newStatus}
                  onChange={(e) => setNewStatus(e.target.value as ReportStatus)}
                  className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Inspection notes, crew ETA, or resolution summary..."
                  className="liquid-input w-full rounded-xl p-2.5 text-sm focus:outline-none"
                />
                <Button type="submit" size="sm" className="w-full">
                  Save Status Update
                </Button>
              </form>
            </div>

            <div className="space-y-4">
              {/* Override Priority */}
              <form
                onSubmit={handleOverrideSubmit}
                className="liquid-glass-subtle space-y-2.5 rounded-2xl p-4"
              >
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600" />
                  <h4 className="text-sm font-semibold text-slate-900">Override Priority Score</h4>
                </div>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={overrideScore}
                    onChange={(e) => setOverrideScore(e.target.value)}
                    placeholder="0–100"
                    className="liquid-input h-9 w-24 rounded-xl px-3 text-sm focus:outline-none"
                    required
                  />
                  <input
                    type="text"
                    value={overrideReason}
                    onChange={(e) => setOverrideReason(e.target.value)}
                    placeholder="Reason for manual override"
                    className="liquid-input h-9 flex-1 rounded-xl px-3 text-sm focus:outline-none"
                    required
                  />
                </div>
                <Button type="submit" variant="outline" size="sm" className="w-full">
                  Apply Override
                </Button>
              </form>

              {/* Upload Resolution Evidence */}
              <form
                onSubmit={handleEvidenceSubmit}
                className="liquid-glass-subtle space-y-2.5 rounded-2xl p-4"
              >
                <div className="flex items-center gap-1.5">
                  <Camera className="h-4 w-4 text-indigo-600" />
                  <h4 className="text-sm font-semibold text-slate-900">Upload Resolution Evidence</h4>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleEvidenceFile}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:cursor-pointer file:rounded-full file:border-0 file:bg-indigo-50 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100"
                />
                {evidencePreview && (
                  <img
                    src={evidencePreview}
                    alt="Preview"
                    className="h-24 w-full rounded-xl object-cover"
                  />
                )}
                <input
                  type="text"
                  value={evidenceCaption}
                  onChange={(e) => setEvidenceCaption(e.target.value)}
                  placeholder="Optional caption for completed repair"
                  className="liquid-input h-9 w-full rounded-xl px-3 text-sm focus:outline-none"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="sm"
                  className="w-full"
                  disabled={!evidencePreview}
                >
                  Attach Evidence
                </Button>
              </form>

              {/* Human Verification Sign-off */}
              {(report.status === 'resolved' || report.resolutionEvidence.length > 0) && (
                <div className="liquid-glass-tint space-y-2.5 rounded-2xl p-4">
                  <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    Human Verification Sign-Off
                  </h4>
                  <input
                    type="text"
                    value={verificationNote}
                    onChange={(e) => setVerificationNote(e.target.value)}
                    placeholder="Verification or reopen note..."
                    className="liquid-input h-9 w-full rounded-xl px-3 text-xs focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={async () => {
                        setIsBusy(true)
                        setActionError(null)
                        try {
                          const res = await verifyResolution(report.id, 'verified', verificationNote)
                          if (!res.ok) {
                            setActionError(res.error ?? 'Verification failed.')
                            return
                          }
                          setVerificationNote('')
                          showToast('Resolution verified.')
                        } finally {
                          setIsBusy(false)
                        }
                      }}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verify Fix
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={async () => {
                        setIsBusy(true)
                        setActionError(null)
                        try {
                          const res = await verifyResolution(report.id, 'reopened', verificationNote)
                          if (!res.ok) {
                            setActionError(res.error ?? 'Could not reopen report.')
                            return
                          }
                          setVerificationNote('')
                          showToast('Issue reopened.')
                        } finally {
                          setIsBusy(false)
                        }
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reopen
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Resolution Evidence Gallery */}
        {report.resolutionEvidence.length > 0 && (
          <div className="border-t border-white/60 pt-5">
            <h4 className="text-sm font-semibold text-slate-900">Resolution Evidence</h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {report.resolutionEvidence.map((ev) => (
                <div
                  key={ev.id}
                  className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-emerald-50/40"
                >
                  <img src={ev.url} alt={ev.caption} className="h-36 w-full object-cover" />
                  <div className="p-3 text-xs">
                    <p className="font-medium text-slate-800">{ev.caption}</p>
                    <p className="mt-1 text-slate-500">
                      Uploaded by {ev.uploadedBy} · {formatDateTime(ev.uploadedAt)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* QR Code Issue Tracking + Visual Report Timeline */}
        <div className="grid gap-5 border-t border-white/60 pt-5 md:grid-cols-5">
          <div className="liquid-glass-subtle flex flex-col items-center justify-center rounded-2xl p-4 text-center md:col-span-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <QrCode className="h-4 w-4 text-indigo-600" />
              QR Code Issue Tracking
            </p>
            <div className="mt-3 rounded-2xl border border-white bg-white p-3 shadow-sm">
              <QRCodeSVG value={qrPayload} size={136} level="M" fgColor="#1e1b4b" />
            </div>
            <p className="mt-2.5 font-mono text-xs font-bold text-indigo-700">
              {report.trackingCode}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Scan to jump directly to this issue status &amp; timeline.
            </p>
          </div>

          <div className="md:col-span-3">
            <h4 className="text-sm font-semibold text-slate-900">Report Timeline &amp; Audit Trail</h4>
            <ol className="relative mt-3 ml-3 space-y-3 border-l-2 border-indigo-200/80 pl-5">
              {[...report.statusHistory].reverse().map((entry, idx) => (
                <li key={entry.id} className="relative text-xs">
                  <span
                    className={`absolute top-2.5 -left-[27px] flex h-3.5 w-3.5 items-center justify-center rounded-full border-2 border-white shadow-sm ${
                      idx === 0 ? 'bg-indigo-600' : 'bg-indigo-300'
                    }`}
                  />
                  <div className="liquid-glass-subtle rounded-2xl p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <User className="h-3.5 w-3.5 text-slate-400" />
                        <span className="font-semibold text-slate-900">{entry.changedBy}</span>
                        <StatusBadge status={entry.newStatus} />
                      </div>
                      <span className="text-slate-400">{formatDateTime(entry.createdAt)}</span>
                    </div>
                    <p className="mt-1 text-slate-600">{entry.note}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </Modal>
  )
}
