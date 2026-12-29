import type { InfrastructureReport } from '../types/domain'

export interface AchievementBadge {
  id: string
  title: string
  description: string
  unlocked: boolean
  progress: string
  icon: 'flag' | 'thumbs' | 'draft' | 'shield' | 'award'
}

/**
 * Computes constructive participation badges strictly from real actions
 * performed in the workspace.
 */
export function computeAchievements(
  reports: InfrastructureReport[],
  confirmedByMeCount: number,
  draftsSavedCount: number,
  usedVoice: boolean
): AchievementBadge[] {
  const userSubmitted = reports.filter((r) => !r.isSampleData).length

  return [
    {
      id: 'first-signal',
      title: 'First Signal',
      description: 'Submit your first infrastructure report.',
      unlocked: userSubmitted >= 1,
      progress: `${Math.min(1, userSubmitted)}/1`,
      icon: 'flag',
    },
    {
      id: 'civic-verifier',
      title: 'Community Verifier',
      description: 'Confirm 1 or more existing community reports.',
      unlocked: confirmedByMeCount >= 1,
      progress: `${Math.min(1, confirmedByMeCount)}/1`,
      icon: 'thumbs',
    },
    {
      id: 'offline-ready',
      title: 'Offline Prepared',
      description: 'Save a report draft locally for offline use.',
      unlocked: draftsSavedCount >= 1,
      progress: `${Math.min(1, draftsSavedCount)}/1`,
      icon: 'draft',
    },
    {
      id: 'voice-reporter',
      title: 'Voice Reporter',
      description: 'Use voice-to-text dictation in English, Kannada, or Hindi.',
      unlocked: usedVoice,
      progress: usedVoice ? '1/1' : '0/1',
      icon: 'award',
    },
    {
      id: 'guardian',
      title: 'Civic Guardian',
      description: 'Confirm 3 reports or submit 2 reports to strengthen triage.',
      unlocked: confirmedByMeCount >= 3 || userSubmitted >= 2,
      progress: `${Math.min(3, confirmedByMeCount + userSubmitted)}/3`,
      icon: 'shield',
    },
  ]
}
