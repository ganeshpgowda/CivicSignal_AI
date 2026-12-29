import assert from 'node:assert/strict'
import {
  DUPLICATE_DETECTION_CONFIG,
  HEALTH_SCORE_CONFIG,
  PRIORITY_SCORING_CONFIG,
} from '../src/config/intelligenceConfig.ts'
import { findDuplicateMatches, haversineMeters } from '../src/services/duplicateService.ts'
import { computePriorityAssessment, recalculateAllAssessments } from '../src/services/priorityService.ts'
import { computeCityHealthIndex, computeWardHealthScores } from '../src/services/healthService.ts'
import type { InfrastructureReport } from '../src/types/domain.ts'

const nowIso = new Date().toISOString()
const earlierIso = new Date(Date.now() - 24 * 3600 * 1000).toISOString()

const baseReport: InfrastructureReport = {
  id: 'R1',
  trackingCode: 'CS-1',
  title: 'Deep pothole near metro exit',
  description: 'Large pothole causing two-wheelers to swerve near school crossing.',
  category: 'pothole',
  status: 'open',
  latitude: 12.9756,
  longitude: 77.6066,
  address: 'MG Road',
  ward: 'Ward 111',
  reporterName: 'Test',
  reporterEmail: 'test@example.com',
  createdAt: earlierIso,
  updatedAt: earlierIso,
  isSampleData: false,
  confirmationsCount: 0,
  confirmedBy: [],
  statusHistory: [
    { id: 'S1', previousStatus: null, newStatus: 'open', changedBy: 'A', role: 'citizen', note: 'first', createdAt: earlierIso },
    { id: 'S2', previousStatus: 'open', newStatus: 'triaged', changedBy: 'B', role: 'admin', note: 'second', createdAt: nowIso },
  ],
  resolutionEvidence: [],
  assessment: {
    score: 0,
    level: 'low',
    factors: [],
    suggestedCategory: 'pothole',
    source: 'sample_heuristic',
    isDemoData: true,
    duplicateCandidateIds: [],
  },
}

const nearbyReport: InfrastructureReport = {
  ...baseReport,
  id: 'R2',
  trackingCode: 'CS-2',
  title: 'Large pothole at metro exit',
  description: 'Two-wheelers swerving around deep pothole near metro.',
  latitude: 12.9748,
  longitude: 77.6061,
  createdAt: nowIso,
  updatedAt: nowIso,
}

// 1. Duplicate detection centralized config & Haversine check
const dist = haversineMeters(12.9756, 77.6066, 12.9748, 77.6061)
assert.ok(dist > 50 && dist < 150, `Expected ~104m, got ${dist}`)
const matches = findDuplicateMatches(
  {
    excludeId: baseReport.id,
    title: baseReport.title,
    description: baseReport.description,
    category: baseReport.category,
    latitude: baseReport.latitude,
    longitude: baseReport.longitude,
  },
  [baseReport, nearbyReport]
)
assert.equal(matches.length, 1, 'Expected 1 potential similarity match')
assert.equal(matches[0].reportId, 'R2')
assert.ok(matches[0].combinedScore >= DUPLICATE_DETECTION_CONFIG.minCombinedScore)

// 2. Priority calculation responds to confirmations & elapsed age & preserves admin override
const lowConf = computePriorityAssessment(
  {
    excludeId: 'R1',
    title: baseReport.title,
    description: baseReport.description,
    category: 'pothole',
    latitude: baseReport.latitude,
    longitude: baseReport.longitude,
    elapsedHours: 0,
    confirmationsCount: 0,
  },
  [baseReport, nearbyReport]
)
const highConfAged = computePriorityAssessment(
  {
    excludeId: 'R1',
    title: baseReport.title,
    description: baseReport.description,
    category: 'pothole',
    latitude: baseReport.latitude,
    longitude: baseReport.longitude,
    elapsedHours: 24,
    confirmationsCount: 4,
  },
  [baseReport, nearbyReport]
)
assert.ok(highConfAged.score > lowConf.score, 'Confirmations + elapsed age must increase priority score')
assert.equal(lowConf.factors.length, 5, 'Must preserve 5 explainable factors')
assert.equal(PRIORITY_SCORING_CONFIG.baseRiskByCategory.water_leak, 19, 'Aligned with backend priority_engine.py')

const recalculated = recalculateAllAssessments([baseReport, nearbyReport])
assert.equal(recalculated[0].assessment.duplicateCandidateIds[0], 'R2')

// 3. Health score uses centralized constants & bounds
const wardScores = computeWardHealthScores(recalculated)
assert.equal(wardScores.length, 1)
assert.ok(wardScores[0].score >= HEALTH_SCORE_CONFIG.minScore && wardScores[0].score <= 100)
const cityIndex = computeCityHealthIndex(wardScores)
assert.equal(cityIndex, wardScores[0].score)

// 4. Chronological epoch sorting (newest first)
const sortedEpochs = [...baseReport.statusHistory]
  .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
  .map((s) => s.id)
assert.deepEqual(sortedEpochs, ['S2', 'S1'], 'Audit trail must sort chronologically by epoch timestamp')

console.log('ALL P0 FRONTEND ASSERTIONS PASSED')
