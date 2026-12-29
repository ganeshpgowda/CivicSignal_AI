import assert from 'node:assert/strict'
import { imagesApi, setStoredToken } from '../src/services/apiClient.ts'

const memStore = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => memStore.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memStore.set(k, v)
  },
  removeItem: (k: string) => {
    memStore.delete(k)
  },
  clear: () => memStore.clear(),
  key: () => null,
  get length() {
    return memStore.size
  },
} as Storage

const originalFetch = globalThis.fetch

async function run() {
  setStoredToken('jwt-vision-test')
  let capturedUrl = ''
  let capturedAuth = ''
  let isFormData = false

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url)
    const headers = (init?.headers ?? {}) as Record<string, string>
    capturedAuth = headers.Authorization ?? ''
    isFormData = init?.body instanceof FormData
    return new Response(
      JSON.stringify({
        status: 'unavailable',
        model: 'openai/clip-vit-base-patch32',
        predictions: [],
        quality: {
          width: 48,
          height: 48,
          format: 'PNG',
          sharpness_score: 120.5,
          is_blurry: false,
          brightness: 110,
          exposure_label: 'balanced',
          edge_density: 0.08,
          perceptual_hash: '0000000000000000',
          visual_notes: ['Image sharpness is adequate for visual inspection.'],
        },
        explanation: 'CLIP runtime not installed.',
        requires_human_review: true,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )
  }) as typeof fetch

  const fakeFile = new File([new Uint8Array([1, 2, 3])], 'road.png', { type: 'image/png' })
  const res = await imagesApi.analyze(fakeFile)

  assert.ok(capturedUrl.endsWith('/images/analyze'))
  assert.equal(capturedAuth, 'Bearer jwt-vision-test')
  assert.equal(isFormData, true)
  assert.equal(res.status, 'unavailable')
  assert.equal(res.requires_human_review, true)
  assert.deepEqual(res.predictions, [])

  globalThis.fetch = originalFetch
  console.log('ALL P2a FRONTEND ASSERTIONS PASSED')
}

await run()
