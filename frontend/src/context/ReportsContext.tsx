import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  ApiError,
  geoApi,
  reportsApi,
  resolveEvidenceUrl,
  type AuditEventDTO,
  type DepartmentDTO,
  type GeoClusterDTO,
  type GeoHotspotDTO,
  type ReportDTO,
} from '../services/apiClient'
import type {
  DepartmentSlug,
  InfrastructureReport,
  IssueCluster,
  NewReportInput,
  NotificationItem,
  ReportStatus,
} from '../types/domain'
import { loadReportDrafts, saveReportDrafts, type ReportDraft } from '../utils/drafts'

export interface ActionResult<T = void> {
  ok: boolean
  error?: string
  warning?: string
  data?: T
}

function mapReportDto(dto: ReportDTO): InfrastructureReport {
  return {
    id: dto.id,
    trackingCode: dto.tracking_code,
    title: dto.title,
    description: dto.description,
    category: dto.category,
    status: dto.status,
    assignedDepartment: dto.assigned_department_slug ?? undefined,
    verificationStatus: dto.verification_status,
    verifiedAt: dto.verified_at ?? undefined,
    latitude: dto.latitude,
    longitude: dto.longitude,
    address: dto.address,
    ward: dto.ward,
    reporterName: dto.reporter_name,
    reporterEmail: dto.reporter_email,
    clusterId: dto.cluster_id ?? undefined,
    confirmationsCount: dto.confirmations_count,
    confirmedBy: [],
    isSampleData: dto.is_sample_data,
    createdAt: dto.created_at,
    updatedAt: dto.updated_at,
    assessment: {
      score: dto.assessment.score,
      level: dto.assessment.level,
      suggestedCategory: dto.assessment.suggested_category,
      source: 'model_v1',
      isDemoData: dto.is_sample_data,
      duplicateCandidateIds: dto.assessment.duplicate_candidate_ids,
      similarityNote: dto.assessment.similarity_note ?? undefined,
      adminOverrideScore: dto.assessment.admin_override_score ?? undefined,
      adminOverrideReason: dto.assessment.admin_override_reason ?? undefined,
      reviewedAt: dto.assessment.reviewed_at ?? undefined,
      factors: dto.assessment.factors.map((f) => ({
        label: f.label,
        score: f.score,
        maxScore: f.max_score,
        explanation: f.explanation,
      })),
    },
    statusHistory: dto.status_history.map((h) => ({
      id: h.id,
      previousStatus: h.previous_status,
      newStatus: h.new_status,
      changedBy: h.changed_by_name,
      role: h.role === 'admin' ? 'admin' : 'citizen',
      note: h.note,
      createdAt: h.created_at,
    })),
    resolutionEvidence: dto.resolution_evidence.map((ev) => ({
      id: ev.id,
      url: resolveEvidenceUrl(ev.url),
      caption: ev.caption,
      uploadedBy: 'Administrator',
      uploadedAt: ev.uploaded_at,
    })),
  }
}

function mapGeoClusterDto(dto: GeoClusterDTO): IssueCluster {
  return {
    id: dto.id,
    label: dto.label,
    category: dto.category,
    latitude: dto.latitude,
    longitude: dto.longitude,
    radiusMeters: dto.radius_meters,
    reportIds: dto.report_ids,
    summary: dto.summary,
  }
}

interface ReportsContextValue {
  reports: InfrastructureReport[]
  departments: DepartmentDTO[]
  clusters: IssueCluster[]
  geoHotspots: GeoHotspotDTO[]
  geoEngine: string | null
  geoError: string | null
  isLoadingGeo: boolean
  notifications: NotificationItem[]
  unreadCount: number
  drafts: ReportDraft[]
  draftError: string | null
  clearDraftError: () => void
  activeDraft: ReportDraft | null
  setActiveDraft: (draft: ReportDraft | null) => void
  isLoadingReports: boolean
  isBackendOffline: boolean
  backendError: string | null
  isOnline: boolean
  usedVoice: boolean
  markVoiceUsed: () => void
  activeRole: 'citizen' | 'admin'
  setActiveRole: (role: 'citizen' | 'admin') => void
  selectedReportId: string | null
  setSelectedReportId: (id: string | null) => void
  isNewReportOpen: boolean
  setIsNewReportOpen: (open: boolean) => void
  refreshReports: () => Promise<void>
  createReport: (
    input: NewReportInput,
    draftId?: string,
    imageFile?: File
  ) => Promise<ActionResult<InfrastructureReport>>
  saveDraft: (draft: Omit<ReportDraft, 'id' | 'savedAt'> & { id?: string }) => ActionResult<ReportDraft>
  deleteDraft: (draftId: string) => void
  confirmReport: (reportId: string, voterId?: string) => Promise<ActionResult>
  confirmedByMeIds: string[]
  updateReportStatus: (
    reportId: string,
    newStatus: ReportStatus,
    note: string
  ) => Promise<ActionResult<InfrastructureReport>>
  assignDepartment: (
    reportId: string,
    department: DepartmentSlug
  ) => Promise<ActionResult<InfrastructureReport>>
  verifyResolution: (
    reportId: string,
    status: 'verified' | 'reopened',
    note: string
  ) => Promise<ActionResult<InfrastructureReport>>
  overridePriority: (
    reportId: string,
    newScore: number,
    reason: string
  ) => Promise<ActionResult<InfrastructureReport>>
  addResolutionEvidence: (
    reportId: string,
    file: File,
    caption: string
  ) => Promise<ActionResult>
  fetchAuditTrail: (limit?: number, offset?: number) => Promise<ActionResult<AuditEventDTO[]>>
  markAllNotificationsRead: () => void
  markNotificationRead: (id: string) => void
}

const ReportsContext = createContext<ReportsContextValue | null>(null)

export function ReportsProvider({ children }: { children: ReactNode }) {
  const [reports, setReports] = useState<InfrastructureReport[]>([])
  const [departments, setDepartments] = useState<DepartmentDTO[]>([])
  const [clusters, setClusters] = useState<IssueCluster[]>([])
  const [geoHotspots, setGeoHotspots] = useState<GeoHotspotDTO[]>([])
  const [geoEngine, setGeoEngine] = useState<string | null>(null)
  const [geoError, setGeoError] = useState<string | null>(null)
  const [isLoadingGeo, setIsLoadingGeo] = useState(true)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [confirmedByMeIds, setConfirmedByMeIds] = useState<string[]>([])
  const [drafts, setDrafts] = useState<ReportDraft[]>(() => loadReportDrafts())
  const [draftError, setDraftError] = useState<string | null>(null)
  const [activeDraft, setActiveDraft] = useState<ReportDraft | null>(null)
  const [isLoadingReports, setIsLoadingReports] = useState(true)
  const [isBackendOffline, setIsBackendOffline] = useState(false)
  const [backendError, setBackendError] = useState<string | null>(null)
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )
  const [usedVoice, setUsedVoice] = useState(false)
  const [activeRole, setActiveRole] = useState<'citizen' | 'admin'>('citizen')
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null)
  const [isNewReportOpen, setIsNewReportOpen] = useState(false)

  useEffect(() => {
    const goOnline = () => setIsOnline(true)
    const goOffline = () => setIsOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  const pushNotification = useCallback(
    (item: Omit<NotificationItem, 'id' | 'createdAt' | 'read'>) => {
      setNotifications((prev) => [
        {
          ...item,
          id: `NOTIF-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
          read: false,
        },
        ...prev,
      ])
    },
    []
  )

  const upsertReport = useCallback((updated: InfrastructureReport) => {
    setReports((prev) => {
      const exists = prev.some((r) => r.id === updated.id)
      if (!exists) return [updated, ...prev]
      return prev.map((r) => (r.id === updated.id ? updated : r))
    })
  }, [])

  const refreshReports = useCallback(async () => {
    setIsLoadingReports(true)
    setIsLoadingGeo(true)
    setBackendError(null)
    setGeoError(null)
    try {
      const [reportDtos, deptDtos, clusterRes, hotspotRes] = await Promise.all([
        reportsApi.list(),
        reportsApi.departments().catch(() => [] as DepartmentDTO[]),
        geoApi.clusters().catch((err) => {
          setGeoError(err instanceof ApiError ? err.message : 'Unable to load geographic clusters.')
          return null
        }),
        geoApi.hotspots().catch(() => null),
      ])
      setReports(reportDtos.map(mapReportDto))
      if (deptDtos.length > 0) setDepartments(deptDtos)
      setClusters(clusterRes ? clusterRes.clusters.map(mapGeoClusterDto) : [])
      setGeoEngine(clusterRes?.engine ?? null)
      setGeoHotspots(hotspotRes ? hotspotRes.hotspots : [])
      setIsBackendOffline(false)
      setBackendError(null)
    } catch (err) {
      const offline = err instanceof ApiError && err.isNetworkError
      setIsBackendOffline(offline)
      setBackendError(
        err instanceof ApiError
          ? err.message
          : 'Backend Offline – reports cannot currently be loaded or saved.'
      )
      // Do NOT fall back to fake sample reports or static SAMPLE_CLUSTERS when backend is unavailable
      setReports([])
      setClusters([])
      setGeoHotspots([])
      setGeoError('Geospatial analytics unavailable while backend is offline.')
    } finally {
      setIsLoadingReports(false)
      setIsLoadingGeo(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      reportsApi.list(),
      reportsApi.departments().catch(() => [] as DepartmentDTO[]),
      geoApi.clusters().catch(() => null),
      geoApi.hotspots().catch(() => null),
    ])
      .then(([reportDtos, deptDtos, clusterRes, hotspotRes]) => {
        if (cancelled) return
        setReports(reportDtos.map(mapReportDto))
        if (deptDtos.length > 0) setDepartments(deptDtos)
        setClusters(clusterRes ? clusterRes.clusters.map(mapGeoClusterDto) : [])
        setGeoEngine(clusterRes?.engine ?? null)
        setGeoHotspots(hotspotRes ? hotspotRes.hotspots : [])
        if (!clusterRes) {
          setGeoError('Geographic clusters could not be loaded from the backend.')
        } else {
          setGeoError(null)
        }
        setIsBackendOffline(false)
        setBackendError(null)
      })
      .catch((err) => {
        if (cancelled) return
        const offline = err instanceof ApiError && err.isNetworkError
        setIsBackendOffline(offline)
        setBackendError(
          err instanceof ApiError
            ? err.message
            : 'Backend Offline – reports cannot currently be loaded or saved.'
        )
        setReports([])
        setClusters([])
        setGeoHotspots([])
        setGeoError('Geospatial analytics unavailable while backend is offline.')
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingReports(false)
          setIsLoadingGeo(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const saveDraft = useCallback(
    (
      draft: Omit<ReportDraft, 'id' | 'savedAt'> & { id?: string }
    ): ActionResult<ReportDraft> => {
      const saved: ReportDraft = {
        ...draft,
        id: draft.id ?? `DRAFT-${Date.now()}`,
        savedAt: new Date().toISOString(),
      }
      const next = [saved, ...drafts.filter((d) => d.id !== saved.id)]
      const res = saveReportDrafts(next)
      if (!res.ok) {
        setDraftError(res.error ?? 'Could not save draft locally.')
        return { ok: false, error: res.error }
      }
      setDrafts(next)
      setDraftError(null)
      return { ok: true, data: saved }
    },
    [drafts]
  )

  const deleteDraft = useCallback(
    (draftId: string) => {
      const next = drafts.filter((d) => d.id !== draftId)
      const res = saveReportDrafts(next)
      if (!res.ok) {
        setDraftError(res.error ?? 'Could not update local drafts.')
        return
      }
      setDrafts(next)
    },
    [drafts]
  )

  const createReport = useCallback(
    async (
      input: NewReportInput,
      draftId?: string,
      imageFile?: File
    ): Promise<ActionResult<InfrastructureReport>> => {
      try {
        const dto = await reportsApi.create({
          title: input.title.trim(),
          description: input.description.trim(),
          category: input.category,
          latitude: input.latitude,
          longitude: input.longitude,
          address: input.address.trim(),
          ward: input.ward.trim() || 'Ward — Pending Assignment',
        })
        let created = mapReportDto(dto)
        upsertReport(created)
        // Delete local draft ONLY after confirmed backend persistence
        if (draftId) {
          deleteDraft(draftId)
        }
        setActiveDraft(null)
        setIsBackendOffline(false)

        let warning: string | undefined
        if (imageFile) {
          try {
            await reportsApi.uploadImage(created.id, imageFile)
            const refreshed = await reportsApi.get(created.id)
            created = mapReportDto(refreshed)
            upsertReport(created)
          } catch (uploadErr) {
            warning =
              uploadErr instanceof ApiError
                ? `Report ${created.trackingCode} was saved, but the photo could not be attached: ${uploadErr.message}`
                : `Report ${created.trackingCode} was saved, but the photo could not be attached. Image similarity will be unavailable until a photo is uploaded.`
            pushNotification({
              reportId: created.id,
              trackingCode: created.trackingCode,
              title: 'Report Saved (Photo Attachment Failed)',
              message: warning,
              kind: 'created',
            })
            return { ok: true, data: created, warning }
          }
        }

        pushNotification({
          reportId: created.id,
          trackingCode: created.trackingCode,
          title: 'Report Saved to Server',
          message: imageFile
            ? `${created.trackingCode} and photo evidence persisted in the database.`
            : `${created.trackingCode} persisted in the database.`,
          kind: 'created',
        })
        return { ok: true, data: created }
      } catch (err) {
        const msg =
          err instanceof ApiError
            ? err.message
            : 'Backend Offline – reports cannot currently be loaded or saved.'
        if (err instanceof ApiError && err.isNetworkError) setIsBackendOffline(true)
        return { ok: false, error: msg }
      }
    },
    [upsertReport, deleteDraft, pushNotification]
  )

  const confirmReport = useCallback(
    async (reportId: string): Promise<ActionResult> => {
      try {
        const res = await reportsApi.confirm(reportId)
        setConfirmedByMeIds((prev) => (prev.includes(reportId) ? prev : [...prev, reportId]))
        // Reconcile fresh report from backend to reflect recalculated priority & count
        const refreshed = await reportsApi.get(reportId)
        upsertReport(mapReportDto(refreshed))
        pushNotification({
          reportId,
          trackingCode: res.tracking_code,
          title: 'Community Confirmation Recorded',
          message: `${res.tracking_code} now has ${res.confirmations_count} confirmation(s).`,
          kind: 'verification',
        })
        return { ok: true }
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Could not confirm report.'
        return { ok: false, error: msg }
      }
    },
    [upsertReport, pushNotification]
  )

  const updateReportStatus = useCallback(
    async (
      reportId: string,
      newStatus: ReportStatus,
      note: string
    ): Promise<ActionResult<InfrastructureReport>> => {
      try {
        const dto = await reportsApi.updateStatus(reportId, newStatus, note)
        const updated = mapReportDto(dto)
        upsertReport(updated)
        pushNotification({
          reportId,
          trackingCode: updated.trackingCode,
          title: `Status → ${newStatus.replace('_', ' ')}`,
          message: note.trim() || `${updated.trackingCode} updated.`,
          kind: 'status',
        })
        return { ok: true, data: updated }
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.message : 'Status update failed.' }
      }
    },
    [upsertReport, pushNotification]
  )

  const assignDepartment = useCallback(
    async (
      reportId: string,
      department: DepartmentSlug
    ): Promise<ActionResult<InfrastructureReport>> => {
      try {
        const dto = await reportsApi.assignDepartment(reportId, department)
        const updated = mapReportDto(dto)
        upsertReport(updated)
        pushNotification({
          reportId,
          trackingCode: updated.trackingCode,
          title: 'Department Assigned',
          message: `${updated.trackingCode} assigned to ${department}.`,
          kind: 'assignment',
        })
        return { ok: true, data: updated }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof ApiError ? err.message : 'Department assignment failed.',
        }
      }
    },
    [upsertReport, pushNotification]
  )

  const verifyResolution = useCallback(
    async (
      reportId: string,
      status: 'verified' | 'reopened',
      note: string
    ): Promise<ActionResult<InfrastructureReport>> => {
      try {
        const dto = await reportsApi.verify(reportId, status, note)
        const updated = mapReportDto(dto)
        upsertReport(updated)
        pushNotification({
          reportId,
          trackingCode: updated.trackingCode,
          title: status === 'verified' ? 'Resolution Verified' : 'Report Reopened',
          message: `${updated.trackingCode} marked ${status}.`,
          kind: 'verification',
        })
        return { ok: true, data: updated }
      } catch (err) {
        return { ok: false, error: err instanceof ApiError ? err.message : 'Verification failed.' }
      }
    },
    [upsertReport, pushNotification]
  )

  const overridePriority = useCallback(
    async (
      reportId: string,
      newScore: number,
      reason: string
    ): Promise<ActionResult<InfrastructureReport>> => {
      try {
        const dto = await reportsApi.overridePriority(reportId, Math.round(newScore), reason)
        const updated = mapReportDto(dto)
        upsertReport(updated)
        pushNotification({
          reportId,
          trackingCode: updated.trackingCode,
          title: 'Priority Overridden',
          message: `${updated.trackingCode} set to ${updated.assessment.score}/100.`,
          kind: 'override',
        })
        return { ok: true, data: updated }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof ApiError ? err.message : 'Priority override failed.',
        }
      }
    },
    [upsertReport, pushNotification]
  )

  const addResolutionEvidence = useCallback(
    async (reportId: string, file: File, caption: string): Promise<ActionResult> => {
      try {
        await reportsApi.uploadEvidence(reportId, file, caption)
        const refreshed = await reportsApi.get(reportId)
        upsertReport(mapReportDto(refreshed))
        return { ok: true }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof ApiError ? err.message : 'Evidence upload failed.',
        }
      }
    },
    [upsertReport]
  )

  const fetchAuditTrail = useCallback(
    async (limit = 25, offset = 0): Promise<ActionResult<AuditEventDTO[]>> => {
      try {
        const page = await reportsApi.auditTrail(limit, offset)
        return { ok: true, data: page.items }
      } catch (err) {
        return {
          ok: false,
          error: err instanceof ApiError ? err.message : 'Failed to load audit trail.',
        }
      }
    },
    []
  )

  const markVoiceUsed = useCallback(() => setUsedVoice(true), [])
  const clearDraftError = useCallback(() => setDraftError(null), [])

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
  }, [])

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
  }, [])

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  )

  const value = useMemo(
    () => ({
      reports,
      departments,
      clusters,
      geoHotspots,
      geoEngine,
      geoError,
      isLoadingGeo,
      notifications,
      unreadCount,
      drafts,
      draftError,
      clearDraftError,
      activeDraft,
      setActiveDraft,
      isLoadingReports,
      isBackendOffline,
      backendError,
      isOnline,
      usedVoice,
      markVoiceUsed,
      activeRole,
      setActiveRole,
      selectedReportId,
      setSelectedReportId,
      isNewReportOpen,
      setIsNewReportOpen,
      refreshReports,
      createReport,
      saveDraft,
      deleteDraft,
      confirmReport,
      confirmedByMeIds,
      updateReportStatus,
      assignDepartment,
      verifyResolution,
      overridePriority,
      addResolutionEvidence,
      fetchAuditTrail,
      markAllNotificationsRead,
      markNotificationRead,
    }),
    [
      reports,
      departments,
      clusters,
      geoHotspots,
      geoEngine,
      geoError,
      isLoadingGeo,
      notifications,
      unreadCount,
      drafts,
      draftError,
      clearDraftError,
      activeDraft,
      isLoadingReports,
      isBackendOffline,
      backendError,
      isOnline,
      usedVoice,
      markVoiceUsed,
      activeRole,
      selectedReportId,
      isNewReportOpen,
      refreshReports,
      createReport,
      saveDraft,
      deleteDraft,
      confirmReport,
      confirmedByMeIds,
      updateReportStatus,
      assignDepartment,
      verifyResolution,
      overridePriority,
      addResolutionEvidence,
      fetchAuditTrail,
      markAllNotificationsRead,
      markNotificationRead,
    ]
  )

  return <ReportsContext.Provider value={value}>{children}</ReportsContext.Provider>
}

export function useReports() {
  const ctx = useContext(ReportsContext)
  if (!ctx) {
    throw new Error('useReports must be used within a ReportsProvider')
  }
  return ctx
}
