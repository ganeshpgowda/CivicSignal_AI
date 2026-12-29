import {
  ArrowLeft,
  ArrowRight,
  Info,
  Loader2,
  Radio,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '../components/ui/Button'
import { ThemeToggle } from '../components/ui/ThemeToggle'
import { useAuth, type UserRole } from '../context/AuthContext'
import { useReports } from '../context/ReportsContext'
import { cn } from '../utils/cn'

export function LoginPage() {
  const [searchParams] = useSearchParams()
  const initialRole: UserRole =
    searchParams.get('role') === 'admin' ? 'admin' : 'citizen'

  const [role, setRole] = useState<UserRole>(initialRole)
  const [mode, setMode] = useState<'signin' | 'register'>('signin')
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)

  const { login, registerCitizen, sessionNotice, clearSessionNotice } = useAuth()
  const { setActiveRole, refreshReports } = useReports()
  const navigate = useNavigate()

  const handleRoleSwitch = (nextRole: UserRole) => {
    setRole(nextRole)
    setMode('signin')
    setError(null)
    clearSessionNotice()
    setIdentifier('')
    setPassword('')
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (isSubmitting) return
    setError(null)
    clearSessionNotice()
    setIsSubmitting(true)

    try {
      if (mode === 'register' && role === 'citizen') {
        const res = await registerCitizen(fullName, identifier, password)
        if (!res.ok) {
          setError(res.error ?? 'Could not create account.')
          return
        }
        setActiveRole('citizen')
        await refreshReports()
        navigate('/citizen')
        return
      }

      const res = await login(identifier, password, role)
      if (!res.ok) {
        setError(res.error ?? 'Sign-in failed.')
        return
      }

      setActiveRole(role)
      await refreshReports()
      navigate(role === 'admin' ? '/admin' : '/citizen')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-x-clip px-4 py-10">
      <div className="fixed top-4 right-4 z-30">
        <ThemeToggle />
      </div>
      {/* Ambient Liquid Orbs */}
      <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="animate-float-slow absolute -top-24 left-1/4 h-96 w-96 rounded-full bg-indigo-400/28 blur-3xl" />
        <div
          className="animate-float-slow absolute right-1/4 bottom-0 h-96 w-96 rounded-full bg-violet-400/26 blur-3xl"
          style={{ animationDelay: '-5s' }}
        />
      </div>

      <div className="w-full max-w-md space-y-5 animate-fade-in">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="liquid-btn-primary flex h-11 w-11 items-center justify-center rounded-2xl text-white">
              <Radio className="h-5 w-5" />
            </div>
            <div className="text-left">
              <span className="block font-display text-lg font-bold text-slate-900">
                CivicSignal AI
              </span>
              <span className="block text-[10px] font-semibold tracking-wider text-indigo-600 uppercase">
                Secure Portal Sign-In
              </span>
            </div>
          </Link>
        </div>

        {/* Main Liquid Glass Card */}
        <div className="liquid-glass-strong rounded-3xl p-6 sm:p-7">
          {/* Role Selector Pill */}
          <div className="liquid-glass-subtle grid grid-cols-2 gap-1 rounded-full p-1">
            <button
              type="button"
              onClick={() => handleRoleSwitch('citizen')}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-2 rounded-full py-2 text-xs font-semibold transition-all',
                role === 'citizen'
                  ? 'liquid-nav-active text-indigo-700'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <User className="h-3.5 w-3.5" />
              Citizen Login
            </button>
            <button
              type="button"
              onClick={() => handleRoleSwitch('admin')}
              className={cn(
                'flex cursor-pointer items-center justify-center gap-2 rounded-full py-2 text-xs font-semibold transition-all',
                role === 'admin'
                  ? 'liquid-nav-active text-violet-700'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Login
            </button>
          </div>

          <div className="mt-5">
            <h1 className="font-display text-xl font-bold text-slate-900">
              {role === 'admin'
                ? 'Administrator Sign-In'
                : mode === 'register'
                  ? 'Create Citizen Login ID'
                  : 'Citizen Sign-In'}
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              {role === 'admin'
                ? 'Authenticated via FastAPI JWT + bcrypt against the database.'
                : 'Sign in or register to submit and track infrastructure reports.'}
            </p>
          </div>

          {sessionNotice && !error && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs font-medium text-amber-800">
              {sessionNotice}
            </div>
          )}

          {error && (
            <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50/90 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            {mode === 'register' && role === 'citizen' && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Full Name
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your full name"
                  className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm focus:outline-none"
                  required
                />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                {mode === 'register'
                  ? 'Email Address'
                  : role === 'admin'
                    ? 'Admin Login ID or Email'
                    : 'Citizen Login ID or Email'}
              </label>
              <input
                type={mode === 'register' ? 'email' : 'text'}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder={
                  mode === 'register'
                    ? 'you@example.com'
                    : role === 'admin'
                      ? 'ADM-0001 or admin@civicsignal.in'
                      : 'CIT-1001 or citizen@civicsignal.in'
                }
                className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm focus:outline-none"
                autoComplete="username"
                required
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="liquid-input h-10 w-full rounded-xl px-3.5 text-sm focus:outline-none"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                required
              />
            </div>

            <Button type="submit" size="lg" className="w-full" disabled={isSubmitting}>
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Authenticating...
                </>
              ) : mode === 'register' ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  Create Citizen ID &amp; Enter
                </>
              ) : (
                <>
                  Sign In as {role === 'admin' ? 'Admin' : 'Citizen'}
                  <ArrowRight className="h-4 w-4" />
                </>
              )}
            </Button>
          </form>

          {role === 'citizen' && (
            <div className="mt-4 text-center text-xs text-slate-600">
              {mode === 'signin' ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode('register')
                    setError(null)
                    setIdentifier('')
                    setPassword('')
                  }}
                  className="cursor-pointer font-semibold text-indigo-600 hover:underline"
                >
                  New here? Create a Citizen Login ID
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('signin')
                    setError(null)
                  }}
                  className="cursor-pointer font-semibold text-indigo-600 hover:underline"
                >
                  Already have an ID? Sign in
                </button>
              )}
            </div>
          )}

          <div className="liquid-glass-tint mt-5 rounded-2xl p-3.5 text-[11px] text-indigo-900">
            <p className="flex items-start gap-1.5 leading-relaxed">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-600" />
              <span>
                Demo credentials are no longer embedded in the frontend bundle. In local
                development, seed accounts via{' '}
                <code>python -m app.db.seed</code> in <code>backend/</code> and sign in with your
                configured <code>.env</code> credentials.
              </span>
            </p>
          </div>
        </div>

        <div className="text-center">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Landing Page
          </Link>
        </div>
      </div>
    </div>
  )
}
