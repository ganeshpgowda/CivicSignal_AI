import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import {
  ApiError,
  authApi,
  getStoredToken,
  registerUnauthorizedHandler,
  setStoredToken,
  type UserPublicDTO,
} from '../services/apiClient'

export type UserRole = 'citizen' | 'admin'

export interface AuthUser {
  id: string
  email: string
  fullName: string
  role: UserRole
  loginId: string
  department?: string | null
}

function mapUserDto(dto: UserPublicDTO): AuthUser {
  return {
    id: dto.id,
    email: dto.email,
    fullName: dto.full_name,
    role: dto.role,
    loginId: dto.login_id,
    department: dto.department_slug,
  }
}

interface AuthResult {
  ok: boolean
  error?: string
  user?: AuthUser
}

interface AuthContextValue {
  user: AuthUser | null
  isAuthenticated: boolean
  isAuthLoading: boolean
  sessionNotice: string | null
  clearSessionNotice: () => void
  login: (identifier: string, password: string, expectedRole: UserRole) => Promise<AuthResult>
  registerCitizen: (fullName: string, email: string, password: string) => Promise<AuthResult>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(() => Boolean(getStoredToken()))
  const [sessionNotice, setSessionNotice] = useState<string | null>(null)

  const clearSession = useCallback((notice?: string) => {
    setStoredToken(null)
    setUser(null)
    if (notice) setSessionNotice(notice)
  }, [])

  // Register global 401 handler so expired/invalid tokens always force clean logout
  useEffect(() => {
    registerUnauthorizedHandler(() => {
      clearSession('Your session expired or is no longer valid. Please sign in again.')
    })
    return () => registerUnauthorizedHandler(null)
  }, [clearSession])

  // Validate stored JWT against backend /auth/me on initial mount
  useEffect(() => {
    const token = getStoredToken()
    if (!token) return

    let cancelled = false
    authApi
      .me()
      .then((dto) => {
        if (!cancelled) {
          setUser(mapUserDto(dto))
        }
      })
      .catch((err) => {
        if (cancelled) return
        if (err instanceof ApiError && err.status === 401) {
          clearSession('Your session expired. Please sign in again.')
        } else {
          // Backend unreachable: do NOT trust local state or fabricate a role
          setUser(null)
          setSessionNotice('Backend Offline – could not verify your session.')
        }
      })
      .finally(() => {
        if (!cancelled) setIsAuthLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [clearSession])

  const login = useCallback(
    async (identifier: string, password: string, expectedRole: UserRole): Promise<AuthResult> => {
      setSessionNotice(null)
      try {
        const res = await authApi.login(identifier.trim(), password)
        if (res.user.role !== expectedRole) {
          return {
            ok: false,
            error: `This account is a ${res.user.role} account. Please switch to the ${
              res.user.role === 'admin' ? 'Admin' : 'Citizen'
            } login tab.`,
          }
        }
        setStoredToken(res.access_token)
        const mapped = mapUserDto(res.user)
        setUser(mapped)
        return { ok: true, user: mapped }
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Unable to sign in. Please try again.'
        return { ok: false, error: msg }
      }
    },
    []
  )

  const registerCitizen = useCallback(
    async (fullName: string, email: string, password: string): Promise<AuthResult> => {
      setSessionNotice(null)
      try {
        const res = await authApi.register(fullName.trim(), email.trim().toLowerCase(), password)
        setStoredToken(res.access_token)
        const mapped = mapUserDto(res.user)
        setUser(mapped)
        return { ok: true, user: mapped }
      } catch (err) {
        const msg =
          err instanceof ApiError ? err.message : 'Unable to create account. Please try again.'
        return { ok: false, error: msg }
      }
    },
    []
  )

  const logout = useCallback(() => {
    clearSession()
  }, [clearSession])

  const clearSessionNotice = useCallback(() => setSessionNotice(null), [])

  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isAuthLoading,
      sessionNotice,
      clearSessionNotice,
      login,
      registerCitizen,
      logout,
    }),
    [user, isAuthLoading, sessionNotice, clearSessionNotice, login, registerCitizen, logout]
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return ctx
}
