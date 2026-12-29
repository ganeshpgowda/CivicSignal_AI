import type { IssueCategorySlug } from '../types/domain'

export interface ReportDraft {
  id: string
  title: string
  description: string
  category: IssueCategorySlug
  address: string
  ward: string
  reporterName: string
  reporterEmail: string
  latitude: number
  longitude: number
  imageUrl?: string
  savedAt: string
}

export interface SaveDraftResult {
  ok: boolean
  error?: string
}

const DRAFTS_KEY = 'civicsignal_offline_drafts'

export function loadReportDrafts(): ReportDraft[] {
  try {
    const raw = localStorage.getItem(DRAFTS_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as ReportDraft[]) : []
  } catch {
    return []
  }
}

/**
 * Persists offline drafts to localStorage. Never stores credentials/tokens.
 * Reports storage quota or serialization errors visibly instead of failing silently.
 */
export function saveReportDrafts(drafts: ReportDraft[]): SaveDraftResult {
  try {
    localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts))
    return { ok: true }
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    return {
      ok: false,
      error: isQuota
        ? 'Local storage quota exceeded. Remove large draft photos or delete old drafts.'
        : 'Could not save draft in browser storage.',
    }
  }
}
