import { Loader2, ShieldAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth, type UserRole } from '../../context/AuthContext'
import { Button } from '../ui/Button'

interface ProtectedRouteProps {
  children: ReactNode
  allowedRoles?: UserRole[]
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, isAuthenticated, isAuthLoading } = useAuth()

  if (isAuthLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <div className="liquid-glass-strong flex items-center gap-3 rounded-full px-6 py-3 text-sm font-medium text-slate-700">
          <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
          Verifying session...
        </div>
      </div>
    )
  }

  if (!isAuthenticated || !user) {
    const targetRole =
      allowedRoles?.includes('admin') && !allowedRoles?.includes('citizen')
        ? 'admin'
        : 'citizen'
    return <Navigate to={`/login?role=${targetRole}`} replace />
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <div className="liquid-glass-strong max-w-md rounded-3xl p-8 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
            Admin Access Required
          </h2>
          <p className="mt-2 text-sm text-slate-600">
            You are signed in as a <strong>Citizen</strong> (<code>{user.loginId}</code>). Sign in
            with an Admin Login ID to access this operations view.
          </p>
          <div className="mt-5 flex justify-center gap-2.5">
            <Link to="/citizen">
              <Button variant="outline">Back to Citizen Portal</Button>
            </Link>
            <Link to="/login?role=admin">
              <Button>Admin Login</Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
