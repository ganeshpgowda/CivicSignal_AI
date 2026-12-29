import assert from 'node:assert/strict'
import {
  ApiError,
  apiRequest,
  registerUnauthorizedHandler,
  setStoredToken,
} from '../src/services/apiClient.ts'
import { saveReportDrafts } from '../src/utils/drafts.ts'

// Provide lightweight in-memory localStorage mock for Node runtime
const memStore = new Map<string, string>()
let throwQuotaOnSet = false
globalThis.localStorage = {
  getItem: (k: string) => memStore.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (throwQuotaOnSet) {
      const err = new DOMException('Quota exceeded', 'QuotaExceededError')
      throw err
    }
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
  // 1. Successful authenticated GET attaches Bearer token
  setStoredToken('test-jwt-token')
  let capturedAuth = ''
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>
    capturedAuth = headers.Authorization ?? ''
    return new Response(JSON.stringify({ ok: true, id: 'REP-1' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }) as typeof fetch

  const okRes = await apiRequest<{ ok: boolean; id: string }>('/reports/REP-1', { auth: true })
  assert.equal(okRes.ok, true)
  assert.equal(capturedAuth, 'Bearer test-jwt-token')

  // 2. 401 triggers unauthorized session-expiry hook and throws ApiError(401)
  let unauthorizedCalled = false
  registerUnauthorizedHandler(() => {
    unauthorizedCalled = true
  })
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ detail: 'Token expired' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch

  await assert.rejects(
    () => apiRequest('/reports', { auth: true }),
    (err: unknown) => err instanceof ApiError && err.status === 401
  )
  assert.equal(unauthorizedCalled, true, '401 must invoke unauthorized handler')

  // 3. 403 admin authorization error surfaces cleanly (no false success)
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ detail: 'Administrator privileges required.' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    })) as typeof fetch

  await assert.rejects(
    () => apiRequest('/reports/1/status', { method: 'PATCH', auth: true, body: { status: 'resolved' } }),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 403 &&
      err.message.includes('Administrator privileges required')
  )

  // 4. Network error / Backend offline produces clear offline ApiError
  globalThis.fetch = (async () => {
    throw new TypeError('Failed to fetch')
  }) as typeof fetch

  await assert.rejects(
    () => apiRequest('/reports'),
    (err: unknown) =>
      err instanceof ApiError &&
      err.isNetworkError === true &&
      err.message.includes('Backend Offline')
  )

  // 5. Offline draft storage reports quota errors visibly instead of silent failure
  const draft = {
    id: 'DRAFT-1',
    title: 'Offline pothole',
    description: 'Saved offline',
    category: 'pothole' as const,
    address: 'MG Road',
    ward: 'Ward 111',
    reporterName: 'A',
    reporterEmail: '',
    latitude: 12.97,
    longitude: 77.6,
    savedAt: new Date().toISOString(),
  }
  assert.equal(saveReportDrafts([draft]).ok, true)
  throwQuotaOnSet = true
  const quotaRes = saveReportDrafts([draft])
  assert.equal(quotaRes.ok, false)
  assert.ok(quotaRes.error?.includes('quota'))
  throwQuotaOnSet = false

  globalThis.fetch = originalFetch
  console.log('ALL P1c FRONTEND INTEGRATION ASSERTIONS PASSED')
}

await run()
