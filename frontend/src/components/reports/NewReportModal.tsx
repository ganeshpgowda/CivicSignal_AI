import {
  Camera,
  Copy,
  Loader2,
  LocateFixed,
  Mic,
  MicOff,
  Save,
  Sparkles,
  WifiOff,
} from 'lucide-react'
import { useCallback, useMemo, useState, type ChangeEvent, type FormEvent } from 'react'
import { DUPLICATE_DETECTION_CONFIG } from '../../config/intelligenceConfig'
import { useI18n } from '../../context/I18nContext'
import { useReports } from '../../context/ReportsContext'
import { buildPhase1HeuristicAssessment, ISSUE_CATEGORIES } from '../../data/sampleData'
import { useVoiceInput } from '../../hooks/useVoiceInput'
import { ApiError, imagesApi, type ImageIntelligenceDTO } from '../../services/apiClient'
import { findDuplicateMatches } from '../../services/duplicateService'
import type { IssueCategorySlug } from '../../types/domain'
import { IssueMap } from '../map/IssueMap'
import { PriorityBadge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

export function NewReportModal() {
  const {
    isNewReportOpen,
    setIsNewReportOpen,
    createReport,
    reports,
    setSelectedReportId,
    saveDraft,
    draftError,
    clearDraftError,
    activeDraft,
    setActiveDraft,
    isOnline,
    isBackendOffline,
    markVoiceUsed,
  } = useReports()
  const { t } = useI18n()

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [imageAnalysis, setImageAnalysis] = useState<ImageIntelligenceDTO | null>(null)
  const [isAnalyzingImage, setIsAnalyzingImage] = useState(false)
  const [imageAnalysisError, setImageAnalysisError] = useState<string | null>(null)

  const [draftId, setDraftId] = useState<string | undefined>()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState<IssueCategorySlug>('pothole')
  const [address, setAddress] = useState('')
  const [ward, setWard] = useState('')
  const [reporterName, setReporterName] = useState('')
  const [reporterEmail, setReporterEmail] = useState('')
  const [latitude, setLatitude] = useState(12.9716)
  const [longitude, setLongitude] = useState(77.5946)
  const [imageUrl, setImageUrl] = useState<string | undefined>()
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [geoStatus, setGeoStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savedBanner, setSavedBanner] = useState<string | null>(null)
  const [hydratedDraftKey, setHydratedDraftKey] = useState<string | null>(null)

  // Synchronize draft fields during render without triggering effect-based cascading renders
  const incomingDraftKey = isNewReportOpen && activeDraft ? activeDraft.id : null
  if (incomingDraftKey !== hydratedDraftKey) {
    setHydratedDraftKey(incomingDraftKey)
    if (isNewReportOpen && activeDraft) {
      setDraftId(activeDraft.id)
      setTitle(activeDraft.title)
      setDescription(activeDraft.description)
      setCategory(activeDraft.category)
      setAddress(activeDraft.address)
      setWard(activeDraft.ward)
      setReporterName(activeDraft.reporterName)
      setReporterEmail(activeDraft.reporterEmail)
      setLatitude(activeDraft.latitude)
      setLongitude(activeDraft.longitude)
      setImageUrl(activeDraft.imageUrl)
      setSavedBanner('Resumed saved offline draft.')
    }
  }

  const handleVoiceText = useCallback(
    (chunk: string) => {
      markVoiceUsed()
      setDescription((prev) => (prev ? `${prev} ${chunk}` : chunk))
    },
    [markVoiceUsed]
  )

  const voice = useVoiceInput(handleVoiceText)

  const liveDuplicates = useMemo(() => {
    if (!title.trim() && description.trim().length < 8) return []
    return findDuplicateMatches(
      { title, description, category, latitude, longitude },
      reports,
      {
        maxDistanceMeters: DUPLICATE_DETECTION_CONFIG.maxDistanceMeters,
        minCombinedScore: DUPLICATE_DETECTION_CONFIG.minCombinedScore,
        limit: 3,
      }
    )
  }, [title, description, category, latitude, longitude, reports])

  const livePreview = useMemo(() => {
    if (!title.trim() && !description.trim()) return null
    return buildPhase1HeuristicAssessment(title, description, category, latitude, longitude, reports)
  }, [title, description, category, latitude, longitude, reports])

  const resetForm = () => {
    voice.stop()
    setDraftId(undefined)
    setActiveDraft(null)
    setTitle('')
    setDescription('')
    setCategory('pothole')
    setAddress('')
    setWard('')
    setReporterName('')
    setReporterEmail('')
    setLatitude(12.9716)
    setLongitude(77.5946)
    setImageUrl(undefined)
    setImageFile(null)
    setImageAnalysis(null)
    setImageAnalysisError(null)
    setIsAnalyzingImage(false)
    setGeoStatus(null)
    setError(null)
    setSavedBanner(null)
  }

  const handleSaveDraft = () => {
    if (!title.trim() && !description.trim()) {
      setError('Add at least a title or description before saving a draft.')
      return
    }
    const result = saveDraft({
      id: draftId,
      title,
      description,
      category,
      address,
      ward,
      reporterName,
      reporterEmail,
      latitude,
      longitude,
      imageUrl,
    })
    if (!result.ok || !result.data) {
      setError(result.error ?? 'Could not save draft locally.')
      return
    }
    setDraftId(result.data.id)
    setError(null)
    clearDraftError()
    setSavedBanner('Draft saved locally on this device (works offline).')
    setTimeout(() => setSavedBanner(null), 3500)
  }

  const handleImageChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      setError('Please choose an image smaller than 5 MB.')
      return
    }
    setImageFile(file)
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageUrl(reader.result)
        setError(null)
      }
    }
    reader.readAsDataURL(file)

    // Non-blocking AI image analysis (never rejects report or alters category/priority)
    setImageAnalysis(null)
    setImageAnalysisError(null)
    setIsAnalyzingImage(true)
    imagesApi
      .analyze(file)
      .then((res) => {
        setImageAnalysis(res)
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          setImageAnalysisError(
            'Your session expired (60-min timeout). Click "Save Draft" below, sign in again, then submit.'
          )
          return
        }
        setImageAnalysisError(
          err instanceof ApiError
            ? err.message
            : 'AI image analysis is currently unavailable. You can still submit your report.'
        )
      })
      .finally(() => {
        setIsAnalyzingImage(false)
      })
  }

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported in this browser.')
      return
    }
    setGeoStatus('Requesting location...')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(Number(pos.coords.latitude.toFixed(5)))
        setLongitude(Number(pos.coords.longitude.toFixed(5)))
        setGeoStatus('Captured your current GPS coordinates.')
      },
      () => {
        setGeoStatus('Could not access GPS. Click on the map below to pick a location.')
      }
    )
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    voice.stop()
    if (title.trim().length < 5) {
      setError('Please enter a short, descriptive title (at least 5 characters).')
      return
    }
    if (description.trim().length < 10) {
      setError('Please describe the issue in at least 10 characters.')
      return
    }
    if (!address.trim()) {
      setError('Please provide a street address or nearby landmark.')
      return
    }

    setIsSubmitting(true)
    setError(null)
    try {
      const result = await createReport(
        {
          title,
          description,
          category,
          latitude,
          longitude,
          address,
          ward,
          reporterName,
          reporterEmail,
          imageUrl,
        },
        draftId,
        imageFile ?? undefined
      )
      if (!result.ok || !result.data) {
        // Never claim success or delete the draft if backend request failed
        setError(
          result.error ??
            'Backend Offline – reports cannot currently be loaded or saved. Your draft was preserved.'
        )
        return
      }

      if (result.warning) {
        // Preserve the saved report and keep the modal warning visible before closing
        setError(null)
        setSavedBanner(result.warning)
        setSelectedReportId(result.data.id)
        return
      }

      resetForm()
      setIsNewReportOpen(false)
      setSelectedReportId(result.data.id)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Modal
      open={isNewReportOpen}
      onClose={() => {
        voice.stop()
        setIsNewReportOpen(false)
      }}
      title={t('btn.report')}
      subtitle="Supports offline drafts, English / ಕನ್ನಡ / हिन्दी voice dictation & live duplicate detection."
      size="xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        {(!isOnline || isBackendOffline) && (
          <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
            <WifiOff className="h-4 w-4 shrink-0" />
            Backend Offline – reports cannot currently be loaded or saved. Click &ldquo;Save
            Draft&rdquo; to store this report locally.
          </div>
        )}

        {savedBanner && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
            {savedBanner}
          </div>
        )}

        {(error || draftError) && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {error ?? draftError}
          </div>
        )}

        <div className="grid gap-5 md:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Issue Title *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Deep pothole near bus stop entrance"
                className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Category *
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategorySlug)}
                className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm focus:outline-none"
              >
                {ISSUE_CATEGORIES.map((cat) => (
                  <option key={cat.slug} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">Description *</label>
                {/* English, Kannada & Hindi Voice Dictation */}
                <div className="flex items-center gap-1.5">
                  <div className="liquid-glass-subtle inline-flex rounded-full p-0.5 text-[10px] font-semibold">
                    {[
                      { code: 'en-IN' as const, label: 'EN' },
                      { code: 'kn-IN' as const, label: 'ಕನ್ನಡ' },
                      { code: 'hi-IN' as const, label: 'हिन्दी' },
                    ].map((opt) => (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => voice.setLang(opt.code)}
                        className={`cursor-pointer rounded-full px-2 py-0.5 transition-colors ${voice.lang === opt.code
                            ? 'bg-indigo-600 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                          }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={voice.toggle}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all ${voice.isListening
                        ? 'animate-pulse bg-rose-600 text-white shadow-sm'
                        : 'liquid-glass-tint text-indigo-700 hover:bg-indigo-100/80'
                      }`}
                    title={voice.isSupported ? 'Dictate issue description' : 'Browser unsupported'}
                  >
                    {voice.isListening ? (
                      <>
                        <MicOff className="h-3 w-3" />
                        Stop
                      </>
                    ) : (
                      <>
                        <Mic className="h-3 w-3" />
                        Voice
                      </>
                    )}
                  </button>
                </div>
              </div>

              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe severity, landmark, or click Voice to dictate..."
                className="liquid-input w-full rounded-xl p-3 text-sm focus:outline-none"
                required
              />
              {voice.isListening && (
                <p className="mt-1 text-[11px] font-medium text-indigo-600">
                  Listening...{' '}
                  {voice.interimText && (
                    <span className="italic text-slate-600">{voice.interimText}</span>
                  )}
                </p>
              )}
              {voice.error && <p className="mt-1 text-[11px] text-rose-600">{voice.error}</p>}
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Photo Evidence (Optional)
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300/80 bg-white/45 px-4 py-5 text-center transition-colors hover:border-indigo-400 hover:bg-indigo-50/35">
                {imageUrl ? (
                  <img
                    src={imageUrl}
                    alt="Uploaded preview"
                    className="h-28 w-full rounded-lg object-cover"
                  />
                ) : (
                  <>
                    <Camera className="h-6 w-6 text-slate-400" />
                    <span className="mt-2 text-xs font-medium text-slate-600">
                      Click to attach a photograph (JPG, PNG, up to 5 MB)
                    </span>
                  </>
                )}
                <input type="file" accept="image/*" onChange={handleImageChange} className="hidden" />
              </label>

              {/* P2a AI Image Intelligence Findings (advisory only — never blocks submit) */}
              {isAnalyzingImage && (
                <div className="liquid-glass-subtle mt-2.5 flex items-center gap-2 rounded-xl px-3 py-2 text-[11px] text-indigo-700">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Analyzing image quality &amp; visual features...
                </div>
              )}

              {imageAnalysisError && !isAnalyzingImage && (
                <div className="mt-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[11px] text-amber-800">
                  {imageAnalysisError}
                </div>
              )}

              {imageAnalysis && !isAnalyzingImage && (
                <div className="liquid-glass-subtle mt-2.5 space-y-2 rounded-xl p-3 text-[11px]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      AI Image Check ·{' '}
                      <span className="font-mono text-[10px] text-indigo-600">
                        {imageAnalysis.model}
                      </span>
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                        imageAnalysis.status === 'success'
                          ? 'bg-emerald-50 text-emerald-700'
                          : imageAnalysis.status === 'uncertain'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {imageAnalysis.status}
                    </span>
                  </div>

                  <p className="leading-relaxed text-slate-600">{imageAnalysis.explanation}</p>

                  {imageAnalysis.predictions.length > 0 && (
                    <div className="space-y-1.5">
                      {imageAnalysis.predictions.map((p) => (
                        <div key={p.label}>
                          <div className="flex justify-between text-[10px] font-medium text-slate-700">
                            <span>{p.label.replace('_', ' ')}</span>
                            <span>{Math.round(p.confidence * 100)}%</span>
                          </div>
                          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-white/70">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500"
                              style={{ width: `${Math.round(p.confidence * 100)}%` }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <p className="text-[10px] text-slate-500">
                    Quality: {imageAnalysis.quality.width}×{imageAnalysis.quality.height}px ·{' '}
                    {imageAnalysis.quality.exposure_label}
                    {imageAnalysis.quality.is_blurry ? ' · Blurry photo detected' : ' · Sharp'} ·
                    Human review required.
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700">
                  Location Pin (Click map to select) *
                </label>
                <button
                  type="button"
                  onClick={handleUseGps}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                  Use GPS
                </button>
              </div>
              <IssueMap
                reports={reports}
                showClusters={false}
                showGoogleControls={false}
                heightClass="h-52"
                center={[latitude, longitude]}
                zoom={13}
                pickerLocation={[latitude, longitude]}
                onPickLocation={(lat, lng) => {
                  setLatitude(lat)
                  setLongitude(lng)
                  setGeoStatus(`Selected ${lat}, ${lng}`)
                }}
              />
              <p className="mt-1.5 font-mono text-[11px] text-slate-500">
                Lat: {latitude} · Lng: {longitude}
                {geoStatus ? ` · ${geoStatus}` : ''}
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Street Address / Landmark *
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g., 100ft Rd near 12th Main signal"
                  className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Ward / Area
                </label>
                <input
                  type="text"
                  value={ward}
                  onChange={(e) => setWard(e.target.value)}
                  placeholder="e.g., Ward 80"
                  className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Your Name</label>
                <input
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Optional"
                  className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700">
                Email (masked in public views)
              </label>
              <input
                type="email"
                value={reporterEmail}
                onChange={(e) => setReporterEmail(e.target.value)}
                placeholder="you@example.com"
                className="liquid-input h-9.5 w-full rounded-xl px-3 text-sm focus:outline-none"
              />
            </div>

            {liveDuplicates.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-900">
                  <Copy className="h-3.5 w-3.5 text-amber-600" />
                  Potential Similarity Match (Requires Review)
                </p>
                <ul className="mt-1.5 space-y-1 text-[11px] text-amber-800">
                  {liveDuplicates.map((m) => (
                    <li key={m.reportId}>
                      <strong>{m.trackingCode}</strong> ({Math.round(m.combinedScore * 100)}% match,{' '}
                      {m.distanceMeters}m) — {m.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {livePreview && (
              <div className="liquid-glass-tint rounded-xl p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-indigo-900">
                    <Sparkles className="h-3.5 w-3.5 text-indigo-600" />
                    Heuristic Priority Preview
                  </span>
                  <PriorityBadge level={livePreview.level} score={livePreview.score} />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/60 pt-4">
          <Button type="button" variant="outline" onClick={handleSaveDraft}>
            <Save className="h-4 w-4" />
            {t('btn.saveDraft')}
          </Button>
          <div className="flex items-center gap-2.5">
            <Button
              variant="ghost"
              onClick={() => {
                voice.stop()
                setIsNewReportOpen(false)
              }}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving...' : 'Submit Infrastructure Report'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
