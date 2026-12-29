export type IssueCategorySlug =
  | 'pothole'
  | 'garbage'
  | 'streetlight'
  | 'water_leak'
  | 'public_infra'

export type DepartmentSlug = 'roads' | 'water' | 'electrical' | 'sanitation' | 'parks_assets'

export type ReportStatus = 'open' | 'triaged' | 'in_progress' | 'resolved' | 'dismissed'

export type VerificationStatus = 'not_required' | 'pending_verification' | 'verified' | 'reopened'

export type PriorityLevel = 'low' | 'medium' | 'high' | 'critical'

export interface Department {
  slug: DepartmentSlug
  name: string
  shortName: string
  defaultCategories: IssueCategorySlug[]
  slaHours: number
}

export interface IssueCategory {
  id: string
  slug: IssueCategorySlug
  name: string
  shortName: string
  description: string
  defaultSlaHours: number
  defaultDepartment: DepartmentSlug
  color: string
  bgClass: string
  textClass: string
  borderClass: string
}

export interface PriorityFactor {
  label: string
  score: number
  maxScore: number
  explanation: string
}

export interface PriorityAssessment {
  score: number
  level: PriorityLevel
  factors: PriorityFactor[]
  suggestedCategory: IssueCategorySlug
  /** Explicitly documents that assessments use transparent local heuristics/formulas */
  source: 'sample_heuristic' | 'model_v1'
  isDemoData: boolean
  duplicateCandidateIds: string[]
  similarityNote?: string
  adminOverrideScore?: number
  adminOverrideReason?: string
  reviewedBy?: string
  reviewedAt?: string
}

export interface StatusHistoryEntry {
  id: string
  previousStatus: ReportStatus | null
  newStatus: ReportStatus
  changedBy: string
  role: 'citizen' | 'admin'
  note: string
  createdAt: string
}

export interface ResolutionEvidence {
  id: string
  url: string
  caption: string
  uploadedBy: string
  uploadedAt: string
}

export interface IssueCluster {
  id: string
  label: string
  category: IssueCategorySlug
  latitude: number
  longitude: number
  radiusMeters: number
  reportIds: string[]
  summary: string
}

export interface NotificationItem {
  id: string
  reportId: string
  trackingCode: string
  title: string
  message: string
  createdAt: string
  read: boolean
  kind: 'created' | 'status' | 'assignment' | 'verification' | 'override'
}

export interface DuplicateMatch {
  reportId: string
  trackingCode: string
  title: string
  distanceMeters: number
  textSimilarity: number
  combinedScore: number
  sameCategory: boolean
  reasons: string[]
}

export interface WardHealthScore {
  ward: string
  score: number
  grade: 'A' | 'B' | 'C' | 'D'
  totalReports: number
  openReports: number
  criticalOpen: number
  overdueCount: number
  resolvedCount: number
  avgResolutionHours: number | null
  topCategory: IssueCategorySlug
  riskLevel: 'Low' | 'Moderate' | 'Elevated' | 'Critical'
}

export interface PredictiveInsight {
  id: string
  title: string
  ward: string
  category: IssueCategorySlug
  riskLevel: 'High' | 'Moderate' | 'Watch'
  metric: string
  explanation: string
  recommendation: string
}

export interface InfrastructureReport {
  id: string
  trackingCode: string
  title: string
  description: string
  category: IssueCategorySlug
  status: ReportStatus
  assignedDepartment?: DepartmentSlug
  verificationStatus?: VerificationStatus
  verifiedBy?: string
  verifiedAt?: string
  latitude: number
  longitude: number
  address: string
  ward: string
  reporterName: string
  reporterEmail: string
  imageUrl?: string
  clusterId?: string
  createdAt: string
  updatedAt: string
  assessment: PriorityAssessment
  statusHistory: StatusHistoryEntry[]
  resolutionEvidence: ResolutionEvidence[]
  /** Community confirmation count & deduplicated voter IDs */
  confirmationsCount?: number
  confirmedBy?: string[]
  /** Flags reports pre-seeded for UI demonstration */
  isSampleData: boolean
}

export interface NewReportInput {
  title: string
  description: string
  category: IssueCategorySlug
  latitude: number
  longitude: number
  address: string
  ward: string
  reporterName: string
  reporterEmail: string
  imageUrl?: string
}
