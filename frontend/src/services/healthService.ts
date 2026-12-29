import { HEALTH_SCORE_CONFIG } from '../config/intelligenceConfig'
import { CATEGORY_MAP } from '../data/sampleData'
import type {
  InfrastructureReport,
  IssueCategorySlug,
  PredictiveInsight,
  WardHealthScore,
} from '../types/domain'

export function getReportElapsedHours(report: InfrastructureReport): number {
  const endMs =
    report.status === 'resolved'
      ? new Date(report.updatedAt).getTime()
      : Date.now()
  return Math.max(0, (endMs - new Date(report.createdAt).getTime()) / 3600000)
}

export function getReportSlaHours(report: InfrastructureReport): number {
  return CATEGORY_MAP[report.category].defaultSlaHours
}

export function isReportOverdue(report: InfrastructureReport): boolean {
  if (report.status === 'resolved' || report.status === 'dismissed') return false
  return getReportElapsedHours(report) > getReportSlaHours(report)
}

export function getSlaRemainingLabel(report: InfrastructureReport): string {
  if (report.status === 'resolved') return 'Completed'
  if (report.status === 'dismissed') return 'Closed'
  const remaining = getReportSlaHours(report) - getReportElapsedHours(report)
  if (remaining < 0) {
    return `Overdue by ${Math.ceil(Math.abs(remaining))}h`
  }
  if (remaining < 1) {
    return `${Math.max(1, Math.round(remaining * 60))}m left`
  }
  return `${Math.round(remaining)}h left`
}

/**
 * Computes transparent ward-level Infrastructure Health Scores (0–100)
 * using deterministic statistical deductions over real report state.
 */
export function computeWardHealthScores(reports: InfrastructureReport[]): WardHealthScore[] {
  const grouped = new Map<string, InfrastructureReport[]>()
  for (const r of reports) {
    const ward = r.ward || 'Unassigned Ward'
    const list = grouped.get(ward) ?? []
    list.push(r)
    grouped.set(ward, list)
  }

  const results: WardHealthScore[] = []

  for (const [ward, wardReports] of grouped.entries()) {
    const open = wardReports.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed')
    const resolved = wardReports.filter((r) => r.status === 'resolved')
    const criticalOpen = open.filter((r) => r.assessment.level === 'critical').length
    const overdueCount = open.filter(isReportOverdue).length

    const avgResolutionHours =
      resolved.length > 0
        ? Math.round(
            resolved.reduce((acc, r) => acc + getReportElapsedHours(r), 0) / resolved.length
          )
        : null

    // Transparent deduction formula driven by HEALTH_SCORE_CONFIG
    const openPenalty = Math.min(
      HEALTH_SCORE_CONFIG.maxOpenPenalty,
      open.length * HEALTH_SCORE_CONFIG.openPenaltyPerReport
    )
    const criticalPenalty = Math.min(
      HEALTH_SCORE_CONFIG.maxCriticalPenalty,
      criticalOpen * HEALTH_SCORE_CONFIG.criticalPenaltyPerReport
    )
    const overduePenalty = Math.min(
      HEALTH_SCORE_CONFIG.maxOverduePenalty,
      overdueCount * HEALTH_SCORE_CONFIG.overduePenaltyPerReport
    )
    const resolutionBonus =
      resolved.length > 0
        ? Math.min(
            HEALTH_SCORE_CONFIG.maxResolvedBonus,
            resolved.length * HEALTH_SCORE_CONFIG.resolvedBonusPerReport
          )
        : 0

    const score = Math.max(
      HEALTH_SCORE_CONFIG.minScore,
      Math.min(
        100,
        Math.round(
          HEALTH_SCORE_CONFIG.baseScore -
            openPenalty -
            criticalPenalty -
            overduePenalty +
            resolutionBonus
        )
      )
    )

    const grade: WardHealthScore['grade'] =
      score >= 82 ? 'A' : score >= 65 ? 'B' : score >= 45 ? 'C' : 'D'
    const riskLevel: WardHealthScore['riskLevel'] =
      score >= 80 ? 'Low' : score >= 62 ? 'Moderate' : score >= 45 ? 'Elevated' : 'Critical'

    const catCounts = new Map<IssueCategorySlug, number>()
    for (const r of wardReports) {
      catCounts.set(r.category, (catCounts.get(r.category) ?? 0) + 1)
    }
    const topCategory = ([...catCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ??
      'pothole') as IssueCategorySlug

    results.push({
      ward,
      score,
      grade,
      totalReports: wardReports.length,
      openReports: open.length,
      criticalOpen,
      overdueCount,
      resolvedCount: resolved.length,
      avgResolutionHours,
      topCategory,
      riskLevel,
    })
  }

  return results.sort((a, b) => a.score - b.score)
}

export function computeCityHealthIndex(wardScores: WardHealthScore[]): number {
  if (wardScores.length === 0) return 100
  const totalWeight = wardScores.reduce((acc, w) => acc + Math.max(1, w.totalReports), 0)
  const weightedSum = wardScores.reduce(
    (acc, w) => acc + w.score * Math.max(1, w.totalReports),
    0
  )
  return Math.round(weightedSum / totalWeight)
}

/**
 * Generates deterministic, statistically derived predictive risk insights
 * from report density, SLA burn rate, and clustered incidents.
 * Explicitly NOT presented as deep-learning forecasts.
 */
export function generatePredictiveInsights(
  reports: InfrastructureReport[],
  wardScores: WardHealthScore[]
): PredictiveInsight[] {
  const insights: PredictiveInsight[] = []

  // 1. Overdue SLA escalation risks
  const overdueReports = reports.filter(isReportOverdue)
  if (overdueReports.length > 0) {
    const worst = [...overdueReports].sort((a, b) => b.assessment.score - a.assessment.score)[0]
    insights.push({
      id: 'pred-sla-breach',
      title: 'SLA Breach Escalation Risk',
      ward: worst.ward,
      category: worst.category,
      riskLevel: 'High',
      metric: `${overdueReports.length} overdue`,
      explanation: `${overdueReports.length} active report(s) have exceeded their category SLA target, led by ${worst.trackingCode}.`,
      recommendation: `Prioritize dispatch to ${CATEGORY_MAP[worst.category].shortName} crew in ${worst.ward}.`,
    })
  }

  // 2. Near-term SLA burn warning (>= 65% elapsed)
  const approaching = reports.filter((r) => {
    if (r.status === 'resolved' || r.status === 'dismissed' || isReportOverdue(r)) return false
    const ratio = getReportElapsedHours(r) / getReportSlaHours(r)
    return ratio >= 0.65
  })
  if (approaching.length > 0) {
    const top = approaching[0]
    const pct = Math.round((getReportElapsedHours(top) / getReportSlaHours(top)) * 100)
    insights.push({
      id: 'pred-sla-burn',
      title: 'Upcoming SLA Window Alert',
      ward: top.ward,
      category: top.category,
      riskLevel: 'Moderate',
      metric: `${pct}% SLA elapsed`,
      explanation: `${approaching.length} open report(s) have consumed over 65% of their resolution window without completion.`,
      recommendation: `Confirm crew ETA for ${top.trackingCode} before SLA breach occurs.`,
    })
  }

  // 3. Repeat corridor / hotspot velocity
  const clustered = reports.filter(
    (r) => r.clusterId && r.status !== 'resolved' && r.status !== 'dismissed'
  )
  const clusterMap = new Map<string, InfrastructureReport[]>()
  for (const r of clustered) {
    const list = clusterMap.get(r.clusterId!) ?? []
    list.push(r)
    clusterMap.set(r.clusterId!, list)
  }
  for (const [clusterId, items] of clusterMap.entries()) {
    if (items.length >= 2) {
      const sample = items[0]
      insights.push({
        id: `pred-cluster-${clusterId}`,
        title: `Compound Corridor Risk (${clusterId})`,
        ward: sample.ward,
        category: sample.category,
        riskLevel: items.some((i) => i.assessment.level === 'critical') ? 'High' : 'Moderate',
        metric: `${items.length} active signals`,
        explanation: `Multiple open ${CATEGORY_MAP[sample.category].shortName.toLowerCase()} complaints clustered in the same corridor suggest an underlying structural or utility fault.`,
        recommendation: `Schedule a single root-cause inspection covering ${items.map((i) => i.trackingCode).join(', ')}.`,
      })
    }
  }

  // 4. Lowest health ward watch
  const lowestWard = wardScores[0]
  if (lowestWard && lowestWard.score < 65) {
    insights.push({
      id: 'pred-ward-health',
      title: 'Ward Health Deterioration Watch',
      ward: lowestWard.ward,
      category: lowestWard.topCategory,
      riskLevel: lowestWard.score < 45 ? 'High' : 'Watch',
      metric: `Health ${lowestWard.score}/100`,
      explanation: `${lowestWard.ward} currently has the lowest infrastructure health index (${lowestWard.openReports} open, ${lowestWard.criticalOpen} critical).`,
      recommendation: `Allocate additional preventive inspection capacity to ${lowestWard.ward}.`,
    })
  }

  return insights
}
