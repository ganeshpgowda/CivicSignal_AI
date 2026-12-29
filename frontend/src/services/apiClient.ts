import type {
  DepartmentSlug,
  IssueCategorySlug,
  PriorityLevel,
  ReportStatus,
  VerificationStatus,
} from '../types/domain'

const RAW_BASE =
  (import.meta.env?.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api/v1'

export const API_BASE_URL = RAW_BASE.replace(/\/+$/, '')
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1$/, '')

const TOKEN_STORAGE_KEY = 'civicsignal_access_token'
const DEFAULT_TIMEOUT_MS = 10000

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token)
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY)
    }
  } catch {
    // ignore storage restriction errors
  }
}

export class ApiError extends Error {
  status: number
  isNetworkError: boolean

  constructor(message: string, status: number, isNetworkError = false) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.isNetworkError = isNetworkError
  }
}

// Optional callback registered by AuthContext to handle 401 expired/invalid sessions
let unauthorizedHandler: (() => void) | null = null
export function registerUnauthorizedHandler(fn: (() => void) | null): void {
  unauthorizedHandler = fn
}

function parseErrorMessage(status: number, body: unknown): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0] as { msg?: string }
      if (first?.msg) return first.msg
    }
  }
  if (status === 401) return 'Authentication required or session expired. Please sign in.'
  if (status === 403) return 'You do not have permission to perform this action.'
  if (status === 404) return 'Requested resource was not found.'
  if (status === 409) return 'This action conflicts with existing data.'
  if (status === 422) return 'Please check the submitted fields and try again.'
  if (status >= 500) return 'Server error occurred. Please try again shortly.'
  return `Request failed (${status}).`
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  body?: unknown
  formData?: FormData
  auth?: boolean
  timeoutMs?: number
  skipUnauthorizedHook?: boolean
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    auth = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    skipUnauthorizedHook = false,
  } = options

  const headers: Record<string, string> = {}
  if (!formData && body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }
  if (auth) {
    const token = getStoredToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)

  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method,
      headers,
      body: formData ? formData : body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
  } catch (err) {
    clearTimeout(timer)
    const isAbort = err instanceof Error && err.name === 'AbortError'
    throw new ApiError(
      isAbort
        ? 'Request timed out. Please verify the backend is running.'
        : 'Backend Offline – reports cannot currently be loaded or saved.',
      0,
      true
    )
  } finally {
    clearTimeout(timer)
  }

  let parsedBody: unknown = null
  const contentType = response.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    try {
      parsedBody = await response.json()
    } catch {
      parsedBody = null
    }
  }

  if (!response.ok) {
    if (response.status === 401 && auth && !skipUnauthorizedHook && unauthorizedHandler) {
      unauthorizedHandler()
    }
    throw new ApiError(parseErrorMessage(response.status, parsedBody), response.status, false)
  }

  return parsedBody as T
}

// ---------------------------------------------------------------------------
// Typed DTOs matching backend Pydantic schemas (app/api_schemas.py)
// ---------------------------------------------------------------------------
export interface UserPublicDTO {
  id: string
  login_id: string
  email: string
  full_name: string
  role: 'citizen' | 'admin'
  department_slug?: string | null
}

export interface TokenResponseDTO {
  access_token: string
  token_type: string
  expires_in: number
  user: UserPublicDTO
}

export interface DepartmentDTO {
  slug: DepartmentSlug
  name: string
  short_name: string
  sla_hours: number
  is_active: boolean
}

export interface PriorityFactorDTO {
  label: string
  score: number
  max_score: number
  explanation: string
}

export interface ReportDTO {
  id: string
  tracking_code: string
  title: string
  description: string
  category: IssueCategorySlug
  status: ReportStatus
  assigned_department_slug: DepartmentSlug | null
  verification_status: VerificationStatus
  verified_at: string | null
  latitude: number
  longitude: number
  coordinates_generalized: boolean
  address: string
  ward: string
  reporter_name: string
  reporter_email: string
  cluster_id: string | null
  confirmations_count: number
  is_sample_data: boolean
  is_archived: boolean
  created_at: string
  updated_at: string
  assessment: {
    score: number
    level: PriorityLevel
    suggested_category: IssueCategorySlug
    source: string
    factors: PriorityFactorDTO[]
    duplicate_candidate_ids: string[]
    similarity_note: string | null
    admin_override_score: number | null
    admin_override_reason: string | null
    reviewed_at: string | null
  }
  status_history: {
    id: string
    previous_status: ReportStatus | null
    new_status: ReportStatus
    changed_by_name: string
    role: 'citizen' | 'admin' | 'system'
    note: string
    created_at: string
  }[]
  resolution_evidence: {
    id: string
    url: string
    mime_type: string
    caption: string
    uploaded_at: string
  }[]
}

export interface ConfirmResponseDTO {
  report_id: string
  tracking_code: string
  confirmations_count: number
  priority_score: number
  priority_level: PriorityLevel
  message: string
}

export interface EvidenceDTO {
  id: string
  url: string
  mime_type: string
  caption: string
  uploaded_at: string
}

export interface ReportImageDTO {
  id: string
  report_id: string
  url: string
  mime_type: string
  size_bytes: number
  perceptual_hash: string
  uploaded_at: string
  priority_score: number
  priority_level: PriorityLevel
  duplicate_candidate_ids: string[]
  similarity_note: string | null
  requires_human_review: boolean
}

export interface AuditEventDTO {
  id: string
  actor_id: string | null
  actor_name: string
  actor_role: string
  action: string
  entity_type: string
  entity_id: string
  details: Record<string, unknown>
  created_at: string
}

export interface AuditTrailPageDTO {
  items: AuditEventDTO[]
  total: number
  limit: number
  offset: number
}

export interface ImagePredictionDTO {
  label: string
  confidence: number
}

export interface ImageIntelligenceDTO {
  status: 'success' | 'uncertain' | 'unavailable' | 'error'
  model: string
  predictions: ImagePredictionDTO[]
  quality: {
    width: number
    height: number
    format: string
    sharpness_score: number
    is_blurry: boolean
    brightness: number
    exposure_label: 'dark' | 'balanced' | 'overexposed'
    edge_density: number
    perceptual_hash: string
    visual_notes: string[]
  }
  explanation: string
  requires_human_review: boolean
}

export const imagesApi = {
  analyze: (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return apiRequest<ImageIntelligenceDTO>('/images/analyze', {
      method: 'POST',
      formData,
      auth: true,
      timeoutMs: 20000,
    })
  },
}

// ---------------------------------------------------------------------------
// Endpoint helpers
// ---------------------------------------------------------------------------
export const authApi = {
  register: (full_name: string, email: string, password: string) =>
    apiRequest<TokenResponseDTO>('/auth/register', {
      method: 'POST',
      body: { full_name, email, password },
    }),
  login: (identifier: string, password: string) =>
    apiRequest<TokenResponseDTO>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
    }),
  me: () =>
    apiRequest<UserPublicDTO>('/auth/me', {
      auth: true,
      skipUnauthorizedHook: true,
    }),
}

export const reportsApi = {
  list: (filters?: {
    category?: string
    status?: string
    department?: string
    ward?: string
  }) => {
    const params = new URLSearchParams()
    if (filters?.category) params.set('category', filters.category)
    if (filters?.status) params.set('status', filters.status)
    if (filters?.department) params.set('department', filters.department)
    if (filters?.ward) params.set('ward', filters.ward)
    const qs = params.toString()
    return apiRequest<ReportDTO[]>(`/reports${qs ? `?${qs}` : ''}`, { auth: true })
  },
  get: (idOrTracking: string) =>
    apiRequest<ReportDTO>(`/reports/${encodeURIComponent(idOrTracking)}`, { auth: true }),
  create: (payload: {
    title: string
    description: string
    category: IssueCategorySlug
    latitude: number
    longitude: number
    address: string
    ward: string
  }) =>
    apiRequest<ReportDTO>('/reports', {
      method: 'POST',
      body: payload,
      auth: true,
    }),
  confirm: (reportId: string) =>
    apiRequest<ConfirmResponseDTO>(`/reports/${encodeURIComponent(reportId)}/confirm`, {
      method: 'POST',
      auth: true,
    }),
  updateStatus: (reportId: string, status: ReportStatus, note: string) =>
    apiRequest<ReportDTO>(`/reports/${encodeURIComponent(reportId)}/status`, {
      method: 'PATCH',
      body: { status, note },
      auth: true,
    }),
  assignDepartment: (reportId: string, department_slug: DepartmentSlug, note = '') =>
    apiRequest<ReportDTO>(`/reports/${encodeURIComponent(reportId)}/department`, {
      method: 'PATCH',
      body: { department_slug, note },
      auth: true,
    }),
  overridePriority: (reportId: string, score: number, reason: string) =>
    apiRequest<ReportDTO>(`/reports/${encodeURIComponent(reportId)}/priority-override`, {
      method: 'PATCH',
      body: { score, reason },
      auth: true,
    }),
  verify: (reportId: string, verification_status: 'verified' | 'reopened', note: string) =>
    apiRequest<ReportDTO>(`/reports/${encodeURIComponent(reportId)}/verify`, {
      method: 'PATCH',
      body: { verification_status, note },
      auth: true,
    }),
  uploadImage: (reportId: string, file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return apiRequest<ReportImageDTO>(`/reports/${encodeURIComponent(reportId)}/images`, {
      method: 'POST',
      formData,
      auth: true,
      timeoutMs: 20000,
    })
  },
  uploadEvidence: (reportId: string, file: File, caption: string) => {
    const formData = new FormData()
    formData.append('file', file)
    formData.append('caption', caption)
    return apiRequest<EvidenceDTO>(`/reports/${encodeURIComponent(reportId)}/evidence`, {
      method: 'POST',
      formData,
      auth: true,
      timeoutMs: 20000,
    })
  },
  departments: () => apiRequest<DepartmentDTO[]>('/departments'),
  auditTrail: (limit = 25, offset = 0) =>
    apiRequest<AuditTrailPageDTO>(`/audit-trail?limit=${limit}&offset=${offset}`, { auth: true }),
}

export function resolveEvidenceUrl(relativeOrFullUrl: string): string {
  if (relativeOrFullUrl.startsWith('http://') || relativeOrFullUrl.startsWith('https://')) {
    return relativeOrFullUrl
  }
  return `${API_ORIGIN}${relativeOrFullUrl}`
}

// ---------------------------------------------------------------------------
// P2c Geospatial Intelligence API
// ---------------------------------------------------------------------------
export interface GeoQueryFilters {
  category?: string
  status?: string
  ward?: string
  department?: string
  date_from?: string
  date_to?: string
  min_lat?: number
  max_lat?: number
  min_lng?: number
  max_lng?: number
}

export interface GeoClusterDTO {
  id: string
  label: string
  category: IssueCategorySlug
  latitude: number
  longitude: number
  radius_meters: number
  report_count: number
  report_ids: string[]
  tracking_codes: string[]
  wards: string[]
  category_distribution: Record<string, number>
  avg_priority_score: number
  max_priority_score: number
  recurrence_risk: 'High' | 'Moderate' | 'Watch'
  summary: string
  requires_human_review: boolean
}

export interface GeoClustersResponseDTO {
  engine: string
  coordinates_generalized: boolean
  total_reports_analyzed: number
  total_clustered_reports: number
  clusters: GeoClusterDTO[]
  disclaimer: string
}

export interface GeoHotspotDTO {
  hotspot_id: string
  label: string
  ward: string
  wards: string[]
  center_lat: number
  center_lng: number
  radius_meters: number
  total_reports: number
  recurring_count: number
  category_distribution: Record<string, number>
  severity_summary: {
    avg_priority_score: number
    max_priority_score: number
    critical_count: number
  }
  time_window_days: number
  current_window_count: number
  previous_window_count: number
  trend: 'increasing' | 'stable' | 'decreasing' | 'new'
  recurrence_risk: 'High' | 'Moderate' | 'Watch'
  observed_vs_predicted_note: string
  explanation: string
  requires_human_review: boolean
}

export interface GeoHotspotsResponseDTO {
  engine: string
  coordinates_generalized: boolean
  window_days: number
  total_reports_analyzed: number
  hotspots: GeoHotspotDTO[]
  disclaimer: string
}

export interface GeoHeatmapCellDTO {
  cell_id: string
  lat: number
  lng: number
  report_count: number
  avg_priority_score: number
  severity_weight: number
  intensity: number
  category_distribution: Record<string, number>
}

export interface GeoHeatmapResponseDTO {
  engine: string
  cell_size_deg: number
  coordinates_generalized: boolean
  total_reports: number
  cells: GeoHeatmapCellDTO[]
  disclaimer: string
}

export interface GeoWardSummaryResponseDTO {
  total_reports: number
  wards: {
    ward: string
    total_reports: number
    open_reports: number
    resolved_reports: number
    critical_open: number
    avg_priority_score: number
    top_category: IssueCategorySlug
    category_distribution: Record<string, number>
  }[]
  departments: {
    department_slug: string
    total_reports: number
    open_reports: number
    resolved_reports: number
    critical_open: number
    avg_priority_score: number
    top_category: IssueCategorySlug
    category_distribution: Record<string, number>
  }[]
  disclaimer: string
}

export interface GeoTrendsResponseDTO {
  window_days: number
  bucket_days: number
  total_reports_in_window: number
  buckets: {
    bucket_start: string
    bucket_end: string
    total_reports: number
    open_reports: number
    resolved_reports: number
    avg_priority_score: number
    category_distribution: Record<string, number>
  }[]
  disclaimer: string
}

function buildGeoQuery(filters?: object) {
  const params = new URLSearchParams()
  if (filters) {
    for (const [k, v] of Object.entries(filters)) {
      if (v !== undefined && v !== '') params.set(k, String(v))
    }
  }
  const qs = params.toString()
  return qs ? `?${qs}` : ''
}

export const geoApi = {
  heatmap: (filters?: GeoQueryFilters & { cell_size_deg?: number; limit?: number }) =>
    apiRequest<GeoHeatmapResponseDTO>(`/geo/heatmap${buildGeoQuery(filters)}`, { auth: true }),
  clusters: (filters?: GeoQueryFilters & { radius_meters?: number; min_samples?: number; limit?: number }) =>
    apiRequest<GeoClustersResponseDTO>(`/geo/clusters${buildGeoQuery(filters)}`, { auth: true }),
  hotspots: (filters?: GeoQueryFilters & { radius_meters?: number; min_samples?: number; window_days?: number; limit?: number }) =>
    apiRequest<GeoHotspotsResponseDTO>(`/geo/hotspots${buildGeoQuery(filters)}`, { auth: true }),
  wardSummary: (filters?: GeoQueryFilters) =>
    apiRequest<GeoWardSummaryResponseDTO>(`/geo/ward-summary${buildGeoQuery(filters)}`, { auth: true }),
  trends: (filters?: GeoQueryFilters & { window_days?: number; bucket_days?: number }) =>
    apiRequest<GeoTrendsResponseDTO>(`/geo/trends${buildGeoQuery(filters)}`, { auth: true }),
}
