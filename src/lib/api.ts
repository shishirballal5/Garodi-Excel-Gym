/**
 * Minimal client for the Garodi Gym API.
 * - The access token lives in memory only (never localStorage), so a page reload restores the session
 *   through the HttpOnly refresh cookie instead.
 * - On a 401 it refreshes once (one shared request, never two at a time) and retries.
 */
export const API_URL: string = import.meta.env.VITE_API_URL ?? 'http://localhost:3200/api/v1'

export interface AuthUser {
  id: string
  type: 'STAFF' | 'MEMBER'
  loginId: string
  displayName: string
  roles: string[]
  permissions: string[]
  mustChangePassword: boolean
}

interface TokenResponse {
  accessToken: string
  expiresIn: number
  user: AuthUser
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message)
  }
}

let accessToken: string | null = null
let currentUser: AuthUser | null = null
let refreshing: Promise<AuthUser | null> | null = null

export const getUser = () => currentUser

function csrfToken(): string {
  return document.cookie.split('; ').find(c => c.startsWith('gx_csrf='))?.slice('gx_csrf='.length) ?? ''
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json')
  if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`)
  try {
    return await fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' })
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Is the backend running?')
  }
}

async function toError(res: Response): Promise<ApiError> {
  const body = await res.json().catch(() => ({}))
  const message =
    res.status === 429 ? 'Too many attempts. Please wait a minute and try again.' : (body.message as string) || `Request failed (${res.status})`
  return new ApiError(res.status, message, body.details)
}

function adopt(data: TokenResponse): AuthUser {
  accessToken = data.accessToken
  currentUser = data.user
  return data.user
}

export async function staffLogin(username: string, password: string): Promise<AuthUser> {
  const res = await send('/auth/staff/login', { method: 'POST', body: JSON.stringify({ username, password }) })
  if (!res.ok) throw await toError(res)
  return adopt(await res.json())
}

/** Restores the session from the refresh cookie. Resolves to null when there is no valid session. */
export function restoreSession(): Promise<AuthUser | null> {
  refreshing ??= (async () => {
    try {
      const res = await send('/auth/refresh', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() } })
      if (!res.ok) {
        accessToken = null
        currentUser = null
        return null
      }
      return adopt(await res.json())
    } catch {
      return null
    } finally {
      refreshing = null
    }
  })()
  return refreshing
}

/** Authenticated request; refreshes once on 401 and retries. */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await send(path, init)
  if (res.status === 401 && (await restoreSession())) res = await send(path, init)
  if (!res.ok) throw await toError(res)
  return (res.status === 204 ? undefined : await res.json()) as T
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  await api('/auth/password/change', { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) })
  if (currentUser) currentUser = { ...currentUser, mustChangePassword: false }
}

export async function logout(): Promise<void> {
  try {
    await send('/auth/logout', { method: 'POST', headers: { 'X-CSRF-Token': csrfToken() } })
  } finally {
    accessToken = null
    currentUser = null
  }
}

export const hasPermission = (user: AuthUser | null, permission: string) => !!user?.permissions.includes(permission)

export interface PublicPlan {
  name: string
  duration: string
  price: number
  popular?: boolean
  features: string[]
}

const durationLabel = (days: number) =>
  ({ 30: '1 Month', 90: '3 Months', 180: '6 Months', 365: '12 Months' } as Record<number, string>)[days] ?? `${days} Days`

/** Active plans from the API, in the shape the public pages use. Resolves to null if the API is unreachable. */
export async function fetchPublicPlans(): Promise<PublicPlan[] | null> {
  try {
    const res = await fetch(`${API_URL}/public/plans`)
    if (!res.ok) return null
    const plans: { name: string; durationDays: number; price: string; isPopular: boolean; features: string[] }[] = await res.json()
    return plans.map(p => ({ name: p.name, duration: durationLabel(p.durationDays), price: Number(p.price), popular: p.isPopular, features: p.features }))
  } catch {
    return null
  }
}
