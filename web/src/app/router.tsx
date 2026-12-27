import { Suspense, lazy, useEffect, type ReactNode } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'

import { LoadingState } from '../components/page-states'
import { SiteFooter } from '../components/site-footer'
import { SiteMetadata } from '../components/site-metadata'
import { useAuth } from '../lib/auth-context'
import { getSiteConfig, type SiteConfig } from '../lib/site-config'
import { SettingsLayout, AdminLayout } from '../pages/layouts/section-layout'
import { PublicLayout } from '../pages/layouts/public-layout'

const ApiTokensPage = lazy(async () => ({ default: (await import('../pages/console/api-tokens-page')).ApiTokensPage }))
const WebhooksPage = lazy(async () => ({ default: (await import('../pages/console/webhooks-page')).WebhooksPage }))
const WebhookDetailPage = lazy(async () => ({ default: (await import('../pages/console/webhook-detail-page')).WebhookDetailPage }))
const AccountPage = lazy(async () => ({ default: (await import('../pages/console/account-page')).AccountPage }))
const IntegrationsPage = lazy(async () => ({ default: (await import('../pages/console/integrations-page')).IntegrationsPage }))
const AdminUsersPage = lazy(async () => ({ default: (await import('../pages/console/admin/users-page')).AdminUsersPage }))
const AdminGroupsPage = lazy(async () => ({ default: (await import('../pages/console/admin/groups-page')).AdminGroupsPage }))
const AdminStrategiesPage = lazy(async () => ({ default: (await import('../pages/console/admin/strategies-page')).AdminStrategiesPage }))
const AdminImagesPage = lazy(async () => ({ default: (await import('../pages/console/admin/images-page')).AdminImagesPage }))
const AdminModerationPage = lazy(async () => ({ default: (await import('../pages/console/admin/moderation-page')).AdminModerationPage }))
const AdminSiteSettingsPage = lazy(async () => ({ default: (await import('../pages/console/admin/settings/site-settings-page')).AdminSiteSettingsPage }))
const AdminAccessSettingsPage = lazy(async () => ({ default: (await import('../pages/console/admin/settings/access-settings-page')).AdminAccessSettingsPage }))
const AdminAppearancePage = lazy(async () => ({ default: (await import('../pages/console/admin/appearance-page')).AdminAppearancePage }))
const AdminDashboardPage = lazy(async () => ({ default: (await import('../pages/console/admin/dashboard-page')).AdminDashboardPage }))
const AdminAuditLogsPage = lazy(async () => ({ default: (await import('../pages/console/admin/audit-logs-page')).AdminAuditLogsPage }))
const AdminMaintenancePage = lazy(async () => ({ default: (await import('../pages/console/admin/maintenance-page')).MaintenancePage }))
const LoginPage = lazy(async () => ({ default: (await import('../pages/public/login-page')).LoginPage }))
const ForgotPasswordPage = lazy(async () => ({ default: (await import('../pages/public/forgot-password-page')).ForgotPasswordPage }))
const RegisterPage = lazy(async () => ({ default: (await import('../pages/public/register-page')).RegisterPage }))
const ResetPasswordPage = lazy(async () => ({ default: (await import('../pages/public/reset-password-page')).ResetPasswordPage }))
const SetupPage = lazy(async () => ({ default: (await import('../pages/public/setup-page')).SetupPage }))
const VerifyEmailPage = lazy(async () => ({ default: (await import('../pages/public/verify-email-page')).VerifyEmailPage }))

function PageLoader() {
  return <LoadingState className="min-h-[40vh]" compact />
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  )
}

function LazyPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>
}

export function FullPageRedirect({ to, replace = true }: { to: string; replace?: boolean }) {
  useEffect(() => {
    if (replace) window.location.replace(to)
    else window.location.assign(to)
  }, [to, replace])
  return <FullScreenLoader />
}

function RequireAuth() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <FullScreenLoader />
  if (!isAuthenticated) {
    const returnTo = location.pathname + location.search
    return <FullPageRedirect to={`/login?next=${encodeURIComponent(returnTo)}`} />
  }
  return <Outlet />
}

function RequireAdmin() {
  const { user, isLoading } = useAuth()
  if (isLoading) return <FullScreenLoader />
  if (user?.role !== 'admin') {
    return <FullPageRedirect to="/gallery" />
  }
  return <Outlet />
}

function safeLoginNextPath(search: string): string {
  const next = new URLSearchParams(search).get('next')
  if (next && next.startsWith('/') && !next.startsWith('//')) return next
  return '/gallery'
}

function RequireGuest() {
  const { isAuthenticated, isLoading } = useAuth()
  const location = useLocation()
  if (isLoading) return <FullScreenLoader />
  if (isAuthenticated) {
    return <FullPageRedirect to={safeLoginNextPath(location.search)} />
  }
  return <Outlet />
}

function OfficialRootFallback({ config }: { config: SiteConfig | undefined }) {
  const { isAuthenticated, isLoading } = useAuth()
  if (isLoading) return <FullScreenLoader />
  if (isAuthenticated) return <FullPageRedirect to="/gallery" />
  if (config?.allow_guest_upload) return <FullPageRedirect to="/" />
  return <Navigate to="/login" replace />
}

function LegacyConsoleRedirect() {
  const location = useLocation()
  const p = location.pathname.replace(/\/+$/, '') || '/console'
  let target = '/gallery'
  switch (p) {
    case '/console':
    case '/console/images':
      target = '/gallery'
      break
    case '/console/upload':
      target = '/upload'
      break
    case '/console/albums':
      target = '/albums'
      break
    case '/console/tags':
      target = '/tags'
      break
    case '/console/account':
    case '/console/settings':
      target = '/settings/account'
      break
    case '/console/api-tokens':
      target = '/settings/api-tokens'
      break
    case '/console/integrations':
      target = '/settings/integrations'
      break
    case '/console/webhooks':
      target = '/settings/webhooks'
      break
    default:
      if (p.startsWith('/console/webhooks/')) target = '/settings/webhooks/' + p.slice('/console/webhooks/'.length)
      else if (p === '/console/admin') target = '/admin'
      else if (p === '/console/admin/appearance') target = '/admin/appearance'
      else if (p.startsWith('/console/admin/')) target = '/admin/' + p.slice('/console/admin/'.length)
  }
  return <FullPageRedirect to={target + location.search} />
}

export function AppRouter() {
  const { data: config, isLoading } = useQuery<SiteConfig>({
    queryKey: ['site-config'],
    queryFn: getSiteConfig,
  })

  if (isLoading) return <FullScreenLoader />

  if (config?.setup_required) {
    return (
      <div className="flex min-h-screen flex-col bg-background text-foreground">
        <div className="flex flex-1 items-center justify-center px-4 py-10">
          <Routes>
            <Route path="/setup" element={<LazyPage><SetupPage /></LazyPage>} />
            <Route path="*" element={<Navigate to="/setup" replace />} />
          </Routes>
        </div>
        <SiteFooter config={config} />
      </div>
    )
  }

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {config && <SiteMetadata config={config} />}
      <div className="flex flex-1 flex-col">
        <Routes>
          <Route path="/setup" element={<Navigate to="/login" replace />} />
          <Route element={<PublicLayout />}>
            <Route path="/reset-password" element={<LazyPage><ResetPasswordPage /></LazyPage>} />
            <Route path="/verify-email" element={<LazyPage><VerifyEmailPage /></LazyPage>} />
            <Route element={<RequireGuest />}>
              <Route path="/login" element={<LazyPage><LoginPage /></LazyPage>} />
              <Route path="/forgot-password" element={<LazyPage><ForgotPasswordPage /></LazyPage>} />
              <Route
                path="/register"
                element={
                  config?.allow_registration ? (
                    <LazyPage><RegisterPage /></LazyPage>
                  ) : (
                    <Navigate to="/login" replace />
                  )
                }
              />
            </Route>
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<Navigate to="/settings/account" replace />} />
              <Route path="account" element={<LazyPage><AccountPage /></LazyPage>} />
              <Route path="api-tokens" element={<LazyPage><ApiTokensPage /></LazyPage>} />
              <Route path="webhooks" element={<LazyPage><WebhooksPage /></LazyPage>} />
              <Route path="webhooks/:id" element={<LazyPage><WebhookDetailPage /></LazyPage>} />
              <Route path="integrations" element={<LazyPage><IntegrationsPage /></LazyPage>} />
            </Route>

            <Route element={<RequireAdmin />}>
              <Route path="/admin" element={<AdminLayout />}>
                <Route index element={<LazyPage><AdminDashboardPage /></LazyPage>} />
                <Route path="users" element={<LazyPage><AdminUsersPage /></LazyPage>} />
                <Route path="groups" element={<LazyPage><AdminGroupsPage /></LazyPage>} />
                <Route path="strategies" element={<LazyPage><AdminStrategiesPage /></LazyPage>} />
                <Route path="images" element={<LazyPage><AdminImagesPage /></LazyPage>} />
                <Route path="moderation" element={<LazyPage><AdminModerationPage /></LazyPage>} />
                <Route path="audit-logs" element={<LazyPage><AdminAuditLogsPage /></LazyPage>} />
                <Route path="maintenance" element={<LazyPage><AdminMaintenancePage /></LazyPage>} />
                <Route path="site" element={<LazyPage><AdminSiteSettingsPage /></LazyPage>} />
                <Route path="appearance" element={<LazyPage><AdminAppearancePage /></LazyPage>} />
                <Route path="access" element={<LazyPage><AdminAccessSettingsPage /></LazyPage>} />
              </Route>
            </Route>
          </Route>

          <Route path="/console" element={<LegacyConsoleRedirect />} />
          <Route path="/console/*" element={<LegacyConsoleRedirect />} />
          <Route path="/" element={<OfficialRootFallback config={config} />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      {config && <SiteFooter config={config} />}
    </div>
  )
}
