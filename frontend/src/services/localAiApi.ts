const API_BASE =
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:8000/api/v1'

export interface BackendHealth {
  status: string
  service: string
  libraries: {
    opencv: boolean
    imagehash: boolean
    spacy_model: boolean
    scikit_learn: boolean
  }
}

export interface ImageAnalysisResult {
  engine: string
  width: number
  height: number
  format: string
  sharpness_score: number
  is_blurry: boolean
  brightness: number
  exposure_label: 'dark' | 'balanced' | 'overexposed'
  edge_density: number
  dark_region_ratio: number
  dominant_rgb: number[]
  perceptual_hash: string
  visual_notes: string[]
  disclaimer: string
}

export interface TextAnalysisResult {
  engine: string
  keywords: string[]
  suggested_category: string
  category_scores: Record<string, number>
  summary: string
  urgency_signals: string[]
  disclaimer: string
}

export async function checkBackendHealth(): Promise<BackendHealth | null> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(2500) })
    if (!res.ok) return null
    return (await res.json()) as BackendHealth
  } catch {
    return null
  }
}

export async function analyzeImageViaBackend(file: File): Promise<ImageAnalysisResult> {
  const form = new FormData()
  form.append('file', file)
  const res = await fetch(`${API_BASE}/analyze/image`, { method: 'POST', body: form })
  if (!res.ok) {
    throw new Error(`Image analysis failed (${res.status})`)
  }
  return (await res.json()) as ImageAnalysisResult
}

export async function analyzeTextViaBackend(
  title: string,
  description: string
): Promise<TextAnalysisResult> {
  const res = await fetch(`${API_BASE}/analyze/text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title, description }),
  })
  if (!res.ok) {
    throw new Error(`Text analysis failed (${res.status})`)
  }
  return (await res.json()) as TextAnalysisResult
}
