import { DUPLICATE_DETECTION_CONFIG } from '../config/intelligenceConfig'
import type { DuplicateMatch, InfrastructureReport, IssueCategorySlug } from '../types/domain'

const STOP_WORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'near',
  'from',
  'that',
  'this',
  'have',
  'has',
  'been',
  'are',
  'was',
  'were',
  'very',
  'into',
  'onto',
  'over',
  'after',
  'not',
  'but',
  'its',
  'all',
  'out',
])

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(R * c)
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\u0C80-\u0CFF\s]/g, ' ') // preserves English + Kannada Unicode script
    .split(/\s+/)
    .filter((token) => token.length > 2 && !STOP_WORDS.has(token))
}

/**
 * Computes TF-IDF weighted cosine similarity between a target text and each corpus document.
 * Runs 100% locally in the browser with zero external API calls.
 */
export function computeTfIdfSimilarities(queryText: string, documents: string[]): number[] {
  const queryTokens = tokenize(queryText)
  if (queryTokens.length === 0 || documents.length === 0) {
    return documents.map(() => 0)
  }

  const docTokensList = documents.map(tokenize)
  const totalDocs = documents.length + 1
  const docFreq = new Map<string, number>()

  for (const tokens of [queryTokens, ...docTokensList]) {
    const unique = new Set(tokens)
    for (const term of unique) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1)
    }
  }

  const toVector = (tokens: string[]): Map<string, number> => {
    const tf = new Map<string, number>()
    for (const t of tokens) {
      tf.set(t, (tf.get(t) ?? 0) + 1)
    }
    const vec = new Map<string, number>()
    for (const [term, count] of tf.entries()) {
      const df = docFreq.get(term) ?? 1
      const idf = Math.log((totalDocs + 1) / (df + 1)) + 1
      vec.set(term, (count / tokens.length) * idf)
    }
    return vec
  }

  const cosine = (a: Map<string, number>, b: Map<string, number>): number => {
    let dot = 0
    let normA = 0
    let normB = 0
    for (const v of a.values()) normA += v * v
    for (const v of b.values()) normB += v * v
    if (normA === 0 || normB === 0) return 0
    for (const [term, v] of a.entries()) {
      const bv = b.get(term)
      if (bv) dot += v * bv
    }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB))
  }

  const qVec = toVector(queryTokens)
  return docTokensList.map((tokens) => Number(cosine(qVec, toVector(tokens)).toFixed(3)))
}

export interface DuplicateCandidateInput {
  excludeId?: string
  title: string
  description: string
  category: IssueCategorySlug
  latitude: number
  longitude: number
}

/**
 * Finds potentially similar reports using centralized thresholds from
 * DUPLICATE_DETECTION_CONFIG. Results always represent potential similarity
 * for human review — never confirmed duplication.
 */
export function findDuplicateMatches(
  input: DuplicateCandidateInput,
  reports: InfrastructureReport[],
  options?: { maxDistanceMeters?: number; minCombinedScore?: number; limit?: number }
): DuplicateMatch[] {
  const maxDist = options?.maxDistanceMeters ?? DUPLICATE_DETECTION_CONFIG.maxDistanceMeters
  const minScore = options?.minCombinedScore ?? DUPLICATE_DETECTION_CONFIG.minCombinedScore
  const limit = options?.limit ?? DUPLICATE_DETECTION_CONFIG.defaultLimit
  const { geo: geoW, text: textW, category: catW } = DUPLICATE_DETECTION_CONFIG.weights

  const active = reports.filter(
    (r) =>
      r.id !== input.excludeId && r.status !== 'dismissed' && r.status !== 'resolved'
  )

  if (active.length === 0) return []

  const queryText = `${input.title} ${input.description}`
  const corpus = active.map((r) => `${r.title} ${r.description}`)
  const textSims = computeTfIdfSimilarities(queryText, corpus)

  const matches: DuplicateMatch[] = []

  active.forEach((report, idx) => {
    const distanceMeters = haversineMeters(
      input.latitude,
      input.longitude,
      report.latitude,
      report.longitude
    )
    const textSimilarity = textSims[idx]
    const sameCategory = report.category === input.category

    const geoScore = distanceMeters <= maxDist ? Math.max(0, 1 - distanceMeters / maxDist) : 0
    const catScore = sameCategory ? 1 : 0
    const combinedScore = Number((geoScore * geoW + textSimilarity * textW + catScore * catW).toFixed(3))

    if (
      (distanceMeters <= maxDist || textSimilarity >= DUPLICATE_DETECTION_CONFIG.textOnlyThreshold) &&
      combinedScore >= minScore
    ) {
      const reasons: string[] = []
      if (distanceMeters <= maxDist) reasons.push(`${distanceMeters}m away (Haversine)`)
      if (textSimilarity >= 0.15) {
        reasons.push(`${Math.round(textSimilarity * 100)}% text match (TF-IDF cosine)`)
      }
      if (sameCategory) reasons.push('Same issue category')

      matches.push({
        reportId: report.id,
        trackingCode: report.trackingCode,
        title: report.title,
        distanceMeters,
        textSimilarity,
        combinedScore,
        sameCategory,
        reasons,
      })
    }
  })

  return matches.sort((a, b) => b.combinedScore - a.combinedScore).slice(0, limit)
}
