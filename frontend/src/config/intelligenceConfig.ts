import type { IssueCategorySlug, PriorityLevel } from '../types/domain'

/**
 * Single source of truth for duplicate similarity detection.
 * Used identically by NewReportModal, ReportDetailModal, IntelligenceEnginePage,
 * CitizenDashboard, and priority recalculation.
 *
 * NOTE: Threshold matches represent potential similarity for human review only —
 * never confirmed duplication.
 *
 * Formula note (matches backend `P0_DUPLICATE_CONFIG`):
 * - Browser live preview (no image hash): 0.45 * geo + 0.35 * text + 0.20 * category
 * - Backend with persisted image hashes:  0.35 * geo + 0.25 * text + 0.25 * image + 0.15 * category
 * `minCombinedScore` (0.30) is a hard gate evaluated alongside `maxDistanceMeters` (750m),
 * `textOnlyThreshold` (0.42), and (backend only) `imageOnlyThreshold` (0.78).
 */
export const DUPLICATE_DETECTION_CONFIG = {
  maxDistanceMeters: 750,
  minCombinedScore: 0.3,
  textOnlyThreshold: 0.42,
  imageOnlyThreshold: 0.78,
  defaultLimit: 5,
  weights: {
    geo: 0.45,
    text: 0.35,
    category: 0.2,
  },
  weightsWithImage: {
    geo: 0.35,
    text: 0.25,
    image: 0.25,
    category: 0.15,
  },
} as const

/**
 * Single source of truth for explainable priority scoring (0–100).
 * Weights are aligned with backend/app/intelligence/priority_engine.py.
 */
export const PRIORITY_SCORING_CONFIG = {
  maxPoints: {
    safety: 35,
    categoryBase: 20,
    clusterAndConfirmations: 20,
    ageSlaBurn: 15,
    criticalProximity: 10,
  },
  baseRiskByCategory: {
    water_leak: 19,
    pothole: 17,
    streetlight: 14,
    garbage: 13,
    public_infra: 11,
  } as Record<IssueCategorySlug, number>,
  slaHoursByCategory: {
    water_leak: 12,
    pothole: 48,
    streetlight: 36,
    garbage: 24,
    public_infra: 72,
  } as Record<IssueCategorySlug, number>,
  urgentKeywords: [
    'burst',
    'flood',
    'accident',
    'deep',
    'swerv',
    'dark',
    'school',
    'hospital',
    'rebar',
    'spark',
    'crash',
    'urgent',
    'overflow',
  ] as const,
  criticalFacilityTerms: [
    'school',
    'hospital',
    'metro',
    'bus bay',
    'crossing',
    'market',
  ] as const,
  confirmationBoostPerVote: 1,
  maxConfirmationBoost: 6,
  thresholds: {
    critical: 80,
    high: 60,
    medium: 38,
  },
} as const

export function scoreToPriorityLevel(score: number): PriorityLevel {
  if (score >= PRIORITY_SCORING_CONFIG.thresholds.critical) return 'critical'
  if (score >= PRIORITY_SCORING_CONFIG.thresholds.high) return 'high'
  if (score >= PRIORITY_SCORING_CONFIG.thresholds.medium) return 'medium'
  return 'low'
}

/**
 * Transparent constants for Ward & City Infrastructure Health Index (0–100).
 */
export const HEALTH_SCORE_CONFIG = {
  baseScore: 100,
  minScore: 12,
  openPenaltyPerReport: 10,
  maxOpenPenalty: 35,
  criticalPenaltyPerReport: 18,
  maxCriticalPenalty: 30,
  overduePenaltyPerReport: 14,
  maxOverduePenalty: 25,
  resolvedBonusPerReport: 5,
  maxResolvedBonus: 10,
} as const
