import { CATEGORY_MAP, DEPARTMENT_MAP } from '../data/sampleData'
import {
  computeCityHealthIndex,
  computeWardHealthScores,
  getSlaRemainingLabel,
  isReportOverdue,
} from './healthService'
import type { InfrastructureReport } from '../types/domain'

export interface AgentReply {
  text: string
  metrics?: { label: string; value: string }[]
  matchedReports?: { id: string; trackingCode: string; title: string; badge: string }[]
}

/**
 * 100% free, local, deterministic Civic AI Agent backed directly by your live
 * report state (no hallucinated stats, zero external API calls required).
 */
export function answerCivicQuery(
  rawQuery: string,
  reports: InfrastructureReport[],
  role: 'citizen' | 'admin'
): AgentReply {
  const q = rawQuery.trim().toLowerCase()
  const wardScores = computeWardHealthScores(reports)
  const cityHealth = computeCityHealthIndex(wardScores)

  const openReports = reports.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed')
  const criticalReports = openReports.filter((r) => r.assessment.level === 'critical')
  const overdueReports = openReports.filter(isReportOverdue)
  const resolvedReports = reports.filter((r) => r.status === 'resolved')
  const duplicateFlagged = reports.filter((r) => r.assessment.duplicateCandidateIds.length > 0)

  // 1. Overdue / SLA queries
  if (q.includes('overdue') || q.includes('sla') || q.includes('late') || q.includes('delay')) {
    return {
      text:
        overdueReports.length > 0
          ? `There ${overdueReports.length === 1 ? 'is' : 'are'} currently ${overdueReports.length} overdue SLA report(s) requiring immediate attention.`
          : 'Great news — no active reports have exceeded their SLA deadline right now.',
      metrics: [
        { label: 'Overdue', value: String(overdueReports.length) },
        { label: 'Total Open', value: String(openReports.length) },
      ],
      matchedReports: overdueReports.slice(0, 4).map((r) => ({
        id: r.id,
        trackingCode: r.trackingCode,
        title: r.title,
        badge: getSlaRemainingLabel(r),
      })),
    }
  }

  // 2. Ward health / worst area queries
  if (q.includes('ward') || q.includes('health') || q.includes('worst') || q.includes('risk')) {
    const worst = wardScores[0]
    const best = wardScores[wardScores.length - 1]
    return {
      text: worst
        ? `City Health Index is ${cityHealth}/100. The most stressed ward is ${worst.ward} (Score ${worst.score}/100, Grade ${worst.grade}, ${worst.openReports} open, ${worst.criticalOpen} critical).`
        : 'No ward records found yet.',
      metrics: [
        { label: 'City Health', value: `${cityHealth}/100` },
        { label: 'Lowest Ward', value: worst ? `${worst.score} (${worst.grade})` : '—' },
        { label: 'Healthiest', value: best ? `${best.score} (${best.grade})` : '—' },
      ],
      matchedReports: worst
        ? openReports
            .filter((r) => r.ward === worst.ward)
            .slice(0, 3)
            .map((r) => ({
              id: r.id,
              trackingCode: r.trackingCode,
              title: r.title,
              badge: `Score ${r.assessment.score}`,
            }))
        : [],
    }
  }

  // 3. Duplicate queries
  if (q.includes('duplicate') || q.includes('similar') || q.includes('cluster')) {
    return {
      text: `${duplicateFlagged.length} report(s) are currently flagged as potentially similar/duplicate based on Haversine proximity and TF-IDF cosine similarity.`,
      metrics: [{ label: 'Flagged Reports', value: String(duplicateFlagged.length) }],
      matchedReports: duplicateFlagged.slice(0, 4).map((r) => ({
        id: r.id,
        trackingCode: r.trackingCode,
        title: r.title,
        badge: `${r.assessment.duplicateCandidateIds.length} link(s)`,
      })),
    }
  }

  // 4. Category specific queries
  const categoryMatches: { slug: InfrastructureReport['category']; terms: string[] }[] = [
    { slug: 'water_leak', terms: ['water', 'leak', 'pipe', 'flood'] },
    { slug: 'pothole', terms: ['pothole', 'road', 'asphalt', 'crater'] },
    { slug: 'streetlight', terms: ['light', 'streetlight', 'lamp', 'dark'] },
    { slug: 'garbage', terms: ['garbage', 'waste', 'trash', 'sanitation'] },
    { slug: 'public_infra', terms: ['footpath', 'park', 'bench', 'infra'] },
  ]
  const matchedCat = categoryMatches.find((c) => c.terms.some((t) => q.includes(t)))
  if (matchedCat) {
    const items = reports.filter((r) => r.category === matchedCat.slug)
    const catName = CATEGORY_MAP[matchedCat.slug].shortName
    return {
      text: `Found ${items.length} report(s) in ${catName} (${items.filter((r) => r.status !== 'resolved').length} active).`,
      metrics: [
        { label: catName, value: String(items.length) },
        {
          label: 'Active',
          value: String(items.filter((r) => r.status !== 'resolved' && r.status !== 'dismissed').length),
        },
      ],
      matchedReports: items.slice(0, 4).map((r) => ({
        id: r.id,
        trackingCode: r.trackingCode,
        title: r.title,
        badge: `${r.assessment.level.toUpperCase()} · ${r.assessment.score}`,
      })),
    }
  }

  // 5. Critical / urgent priority queries
  if (q.includes('critical') || q.includes('urgent') || q.includes('high') || q.includes('priority')) {
    const sorted = [...openReports].sort((a, b) => b.assessment.score - a.assessment.score)
    return {
      text: `There are ${criticalReports.length} critical-priority open report(s) (score ≥ 80). Top urgent issues from your database:`,
      metrics: [
        { label: 'Critical Open', value: String(criticalReports.length) },
        {
          label: 'Avg Score',
          value: openReports.length
            ? String(
                Math.round(
                  openReports.reduce((a, r) => a + r.assessment.score, 0) / openReports.length
                )
              )
            : '0',
        },
      ],
      matchedReports: sorted.slice(0, 4).map((r) => ({
        id: r.id,
        trackingCode: r.trackingCode,
        title: r.title,
        badge: `Priority ${r.assessment.score}`,
      })),
    }
  }

  // 6. Department queries
  if (q.includes('department') || q.includes('team') || q.includes('assign')) {
    const counts = new Map<string, number>()
    for (const r of openReports) {
      const name = r.assignedDepartment ? DEPARTMENT_MAP[r.assignedDepartment].shortName : 'Unassigned'
      counts.set(name, (counts.get(name) ?? 0) + 1)
    }
    const summary = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([name, c]) => `${name}: ${c}`)
      .join(', ')
    return {
      text: `Active workload across municipal departments — ${summary || 'no active reports'}.`,
      metrics: [...counts.entries()].slice(0, 3).map(([label, value]) => ({
        label,
        value: String(value),
      })),
    }
  }

  // 7. How to report / help
  if (q.includes('how') || q.includes('help') || q.includes('report') && q.includes('submit')) {
    return {
      text: 'Click "Report Issue" in the top bar to submit a complaint with a photo, English/Kannada/Hindi voice dictation, and an OpenStreetMap location pin. You can also save drafts offline and track any report by its QR code.',
    }
  }

  // 8. Default live database summary
  const avgScore = reports.length
    ? Math.round(reports.reduce((a, r) => a + r.assessment.score, 0) / reports.length)
    : 0
  return {
    text: `Live database summary (${role === 'admin' ? 'Admin' : 'Citizen'} view): ${reports.length} total reports (${openReports.length} active, ${resolvedReports.length} resolved). City Health Index is ${cityHealth}/100. Ask me about overdue SLAs, worst ward, critical issues, duplicates, water leaks, potholes, or department workload.`,
    metrics: [
      { label: 'Total', value: String(reports.length) },
      { label: 'Active', value: String(openReports.length) },
      { label: 'Avg Priority', value: `${avgScore}/100` },
      { label: 'City Health', value: `${cityHealth}/100` },
    ],
  }
}
