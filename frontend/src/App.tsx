import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { ProtectedRoute } from './components/auth/ProtectedRoute'
import { AppShell } from './components/layout/AppShell'
import { NewReportModal } from './components/reports/NewReportModal'
import { ReportDetailModal } from './components/reports/ReportDetailModal'
import { DemoTourOverlay } from './components/ui/DemoTourOverlay'
import { ErrorBoundary } from './components/ui/ErrorBoundary'
import { GlassShatterFX } from './components/ui/GlassShatterFX'
import { AuthProvider } from './context/AuthContext'
import { I18nProvider } from './context/I18nContext'
import { ReportsProvider } from './context/ReportsContext'
import { ThemeProvider } from './context/ThemeContext'
import { AdminDashboard } from './pages/AdminDashboard'
import { AnalyticsPage } from './pages/AnalyticsPage'
import { CitizenDashboard } from './pages/CitizenDashboard'
import { DigitalTwinPage } from './pages/DigitalTwinPage'
import { GuidePage } from './pages/GuidePage'
import { IntelligenceEnginePage } from './pages/IntelligenceEnginePage'
import { LandingPage } from './pages/LandingPage'
import { LoginPage } from './pages/LoginPage'
import { MapExplorerPage } from './pages/MapExplorerPage'
import { ReportsManagementPage } from './pages/ReportsManagementPage'
import { lazy, Suspense } from 'react'

const TerraGlobePage = lazy(() => import('./pages/TerraGlobePage'))

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <I18nProvider>
          <AuthProvider>
            <ReportsProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route
                path="/citizen"
                element={
                  <ProtectedRoute allowedRoles={['citizen', 'admin']}>
                    <AppShell>
                      <CitizenDashboard />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppShell>
                      <AdminDashboard />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/map"
                element={
                  <ProtectedRoute allowedRoles={['citizen', 'admin']}>
                    <AppShell>
                      <MapExplorerPage />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/globe"
                element={
                  <ProtectedRoute allowedRoles={['citizen', 'admin']}>
                    <AppShell>
                      <Suspense
                        fallback={
                          <div className="p-8 text-center text-xs text-slate-500">
                            Loading Terra 3D Globe…
                          </div>
                        }
                      >
                        <TerraGlobePage />
                      </Suspense>
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/digital-twin"
                element={
                  <ProtectedRoute allowedRoles={['citizen', 'admin']}>
                    <AppShell>
                      <DigitalTwinPage />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/reports"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppShell>
                      <ReportsManagementPage />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/analytics"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppShell>
                      <AnalyticsPage />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/intelligence"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AppShell>
                      <IntelligenceEnginePage />
                    </AppShell>
                  </ProtectedRoute>
                }
              />
              <Route
                path="/guide"
                element={
                  <AppShell>
                    <GuidePage />
                  </AppShell>
                }
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>

            {/* Global Interactive Modals, Demo Tour & Effects */}
            <ReportDetailModal />
            <NewReportModal />
            <DemoTourOverlay />
            <GlassShatterFX />
          </BrowserRouter>
            </ReportsProvider>
          </AuthProvider>
        </I18nProvider>
      </ThemeProvider>
    </ErrorBoundary>
  )
}
