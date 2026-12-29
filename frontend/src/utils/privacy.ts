/**
 * Privacy protection helpers to avoid exposing raw citizen emails or
 * overly precise residential coordinates in public-facing views.
 */
export function maskEmail(email: string): string {
  const trimmed = email.trim()
  const atIndex = trimmed.indexOf('@')
  if (atIndex <= 0) return 'hidden'
  const local = trimmed.slice(0, atIndex)
  const domain = trimmed.slice(atIndex + 1)
  const prefix = local.slice(0, Math.min(2, local.length))
  return `${prefix}***@${domain}`
}

/** Rounds coordinates to ~110m precision (3 decimals) for public display */
export function generalizeCoordinate(value: number): number {
  return Math.round(value * 1000) / 1000
}

export function formatCoordinates(lat: number, lng: number, isAdmin: boolean): string {
  if (isAdmin) {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`
  }
  return `~${generalizeCoordinate(lat).toFixed(3)}, ${generalizeCoordinate(lng).toFixed(3)} (approx.)`
}
