import {
  DUPLICATE_DETECTION_CONFIG,
  PRIORITY_SCORING_CONFIG,
  scoreToPriorityLevel,
} from '../config/intelligenceConfig'
import type {
  InfrastructureReport,
  IssueCategorySlug,
  PriorityAssessment,
} from '../types/domain'
import { findDuplicateMatches } from './duplicateService'

export interface PriorityCalculationInput {
  excludeId?: string
  title: string
  description: string
  category: IssueCategorySlug
  latitude: number
  longitude: number
  elapsedHours?: number
  confirmationsCount?: number
  existingOverride?: {
    adminOverrideScore: number
    adminOverrideReason?: string
    reviewedBy?: string
    reviewedAt?: string
  }
}

/**
 * Single centralized explainable priority scoring engine (0–100).
 * Used identically for seeded reports, live form previews, new submissions,
 * elapsed-age recalculation, and community confirmation updates.
 */
export function computePriorityAssessment(
  input: PriorityCalculationInput,
  existingReports: InfrastructureReport[]
): PriorityAssessment {
  const {
    maxPoints,
    baseRiskByCategory,
    slaHoursByCategory,
    urgentKeywords,
    criticalFacilityTerms,
    confirmationBoostPerVote,
    maxConfirmationBoost,
  } = PRIORITY_SCORING_CONFIG

  const combined = `${input.title} ${input.description}`.toLowerCase()
  const matchedKeywords = urgentKeywords.filter((kw) => combined.includes(kw))

  // 1. Safety & Hazard Severity (0–35)
  const safetyScore = Math.min(maxPoints.safety, 12 + matchedKeywords.length * 6)

  // 2. Category Base Risk (0–20)
  const categoryScore = baseRiskByCategory[input.category]

  // 3. Similarity / Cluster Density + Community Confirmations (0–20)
  const dupMatches = findDuplicateMatches(
    {
      excludeId: input.excludeId,
      title: input.title,
      description: input.description,
      category: input.category,
      latitude: input.latitude,
      longitude: input.longitude,
    },
    existingReports,
    {
      maxDistanceMeters: DUPLICATE_DETECTION_CONFIG.maxDistanceMeters,
      minCombinedScore: DUPLICATE_DETECTION_CONFIG.minCombinedScore,
      limit: DUPLICATE_DETECTION_CONFIG.defaultLimit,
    }
  )

  const confirmations = Math.max(0, input.confirmationsCount ?? 0)
  const confirmationBoost = Math.min(
    maxConfirmationBoost,
    confirmations * confirmationBoostPerVote
  )
  const clusterBase = Math.min(14, 4 + dupMatches.length * 5)
  const clusterScore = Math.min(maxPoints.clusterAndConfirmations, clusterBase + confirmationBoost)

  // 4. Unresolved Age / SLA Burn (0–15)
  const slaHours = slaHoursByCategory[input.category]
  const elapsedHours = Math.max(0, input.elapsedHours ?? 0)
  const ageRatio = slaHours > 0 ? elapsedHours / slaHours : 0
  const ageScore = Math.min(maxPoints.ageSlaBurn, Math.round(ageRatio * maxPoints.ageSlaBurn))

  // 5. Critical Facility Proximity (0–10)
  const mentionsCritical = criticalFacilityTerms.some((term) => combined.includes(term))
  const proximityScore = mentionsCritical ? maxPoints.criticalProximity : 5

  const computedTotal = Math.min(
    100,
    safetyScore + categoryScore + clusterScore + ageScore + proximityScore
  )

  const finalScore = input.existingOverride
    ? Math.max(0, Math.min(100, Math.round(input.existingOverride.adminOverrideScore)))
    : computedTotal

  const similarityNote =
    dupMatches.length > 0
      ? `Potential similarity match (requires human review): ${dupMatches.length} nearby report(s) via Haversine + TF-IDF. Closest: ${dupMatches[0].trackingCode} (${Math.round(dupMatches[0].combinedScore * 100)}% similarity, ${dupMatches[0].distanceMeters}m away).`
      : undefined

  return {
    score: finalScore,
    level: scoreToPriorityLevel(finalScore),
    suggestedCategory: input.category,
    source: 'sample_heuristic',
    isDemoData: true,
    duplicateCandidateIds: dupMatches.map((m) => m.reportId),
    similarityNote,
    adminOverrideScore: input.existingOverride?.adminOverrideScore,
    adminOverrideReason: input.existingOverride?.adminOverrideReason,
    reviewedBy: input.existingOverride?.reviewedBy,
    reviewedAt: input.existingOverride?.reviewedAt,
    factors: [
      {
        label: 'Safety & Hazard Severity',
        score: safetyScore,
        maxScore: maxPoints.safety,
        explanation:
          matchedKeywords.length > 0
            ? `Matched hazard terms: ${matchedKeywords.slice(0, 4).join(', ')}.`
            : 'No acute hazard keywords detected in description.',
      },
      {
        label: 'Category Base Risk',
        score: categoryScore,
        maxScore: maxPoints.categoryBase,
        explanation: `Base SLA urgency weight (${slaHours}h SLA target).`,
      },
      {
        label: 'Cluster Density & Confirmations',
        score: clusterScore,
        maxScore: maxPoints.clusterAndConfirmations,
        explanation: `${dupMatches.length} similar active report(s) + ${confirmations} community confirmation(s) (+${confirmationBoost} pts).`,
      },
      {
        label: 'Unresolved Age (SLA Burn)',
        score: ageScore,
        maxScore: maxPoints.ageSlaBurn,
        explanation: `${elapsedHours.toFixed(1)}h elapsed against a ${slaHours}h SLA target.`,
      },
      {
        label: 'Critical Facility Proximity',
        score: proximityScore,
        maxScore: maxPoints.criticalProximity,
        explanation: mentionsCritical
          ? 'Description references a school, hospital, transit hub, crossing, or market.'
          : 'Standard urban zone proximity weight.',
      },
    ],
  }
}

/**
 * Recomputes priority & similarity assessments consistently across a full report list.
 * Preserves any explicit admin override score and reason.
 */
export function recalculateAllAssessments(
  reports: InfrastructureReport[],
  referenceTimeMs: number = Date.now()
): InfrastructureReport[] {
  return reports.map((report) => {
    const endMs =
      report.status === 'resolved'
        ? new Date(report.updatedAt).getTime()
        : referenceTimeMs
    const elapsedHours = Math.max(0, (endMs - new Date(report.createdAt).getTime()) / 3600000)

    const existingOverride =
      typeof report.assessment.adminOverrideScore === 'number'
        ? {
            adminOverrideScore: report.assessment.adminOverrideScore,
            adminOverrideReason: report.assessment.adminOverrideReason,
            reviewedBy: report.assessment.reviewedBy,
            reviewedAt: report.assessment.reviewedAt,
          }
        : undefined

    const nextAssessment = computePriorityAssessment(
      {
        excludeId: report.id,
        title: report.title,
        description: report.description,
        category: report.category,
        latitude: report.latitude,
        longitude: report.longitude,
        elapsedHours,
        confirmationsCount: report.confirmationsCount ?? 0,
        existingOverride,
      },
      reports
    )

    return {
      ...report,
      assessment: nextAssessment,
    }
  })
}
