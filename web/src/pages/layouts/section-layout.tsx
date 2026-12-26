import { useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import {
  UserRound,
  KeySquare,
  Webhook,
  Blocks,
  LayoutDashboard,
  Users,
  UsersRound,
  Database,
  Files,
  Globe,
  Palette,
  ScrollText,
  ShieldCheck,
  ShieldAlert,
  Wrench,
  Menu,
  ArrowLeft,
  Settings,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { LanguageSwitcher } from '../../components/language-switcher'
import { ThemeSwitcher } from '../../components/theme-switcher'
import { getSiteConfig } from '../../lib/site-config'

interface NavItem {
  to: string
  label: string
  icon: React.ElementType
  end?: boolean
}

function SectionNavItem({ item, onNavigate }: { item: NavItem; onNavigate?: () => void }) {
  const Icon = item.icon
  return (
    <NavLink
      to={item.to}
      end={item.end}
      onClick={onNavigate}
      className={({ isActive }) =>
        [
          'flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors',
          isActive
            ? 'bg-primary/10 text-primary font-semibold'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        ].join(' ')
      }
    >
      <Icon className="size-4 shrink-0" />
      <span>{item.label}</span>
    </NavLink>
  )
}

function OfficialSectionLayout({
  variant,
  items,
  titleKey,
  titleDefault,
}: {
  variant: 'settings' | 'admin'
  items: NavItem[]
  titleKey: string
  titleDefault: string
}) {
  const { t } = useTranslation()
  const { data: config } = useQuery({ queryKey: ['site-config'], queryFn: getSiteConfig })
  const appName = config?.app_name?.trim() || t('appName')
  const logoSrc = config?.favicon_url?.trim() || '/favicon-default.svg'
  const [mobileOpen, setMobileOpen] = useState(false)
  const isSettings = variant === 'settings'

  return (
    <div
      className={`${isSettings ? 'pf-settings-shell' : 'pf-admin-shell'} flex min-h-full flex-1 flex-col bg-background text-foreground`}
    >
      <header className="sticky top-0 z-40 border-b border-border/60 bg-card/85 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between px-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="md:hidden"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="size-4" />
              <span className="sr-only">{t('nav.menu')}</span>
            </Button>
            <a href="/gallery" className="flex min-w-0 items-center gap-2.5 hover:opacity-80 transition-opacity">
              <div className="pf-site-logo h-7 w-7 shrink-0 overflow-hidden rounded-md border border-border/50 bg-background">
                <img
                  src={logoSrc}
                  alt="logo"
                  className="block size-full object-cover"
                  onError={(e) => {
                    e.currentTarget.src = '/favicon-default.svg'
                  }}
                />
              </div>
              <span className="truncate text-[15px] font-semibold">{appName}</span>
            </a>
            <span className="hidden text-muted-foreground/40 sm:inline">/</span>
            <span className="hidden text-sm font-medium text-muted-foreground sm:inline">
              {t(titleKey, { defaultValue: titleDefault })}
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <LanguageSwitcher />
            <ThemeSwitcher />
            <a
              href="/gallery"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              <ArrowLeft className="size-3.5" />
              {t('skin.backToGallery', { defaultValue: '返回图库' })}
            </a>
          </div>
        </div>
      </header>

      <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogContent
          showCloseButton={false}
          className="left-0 top-0 h-dvh max-h-dvh w-[84vw] max-w-[300px] translate-x-0 translate-y-0 rounded-none border-r border-border bg-card p-4"
        >
          <DialogTitle className="sr-only">{t(titleKey, { defaultValue: titleDefault })}</DialogTitle>
          <div className="mb-4 flex items-center justify-between px-1">
            <span className="text-sm font-semibold">{t(titleKey, { defaultValue: titleDefault })}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => setMobileOpen(false)}>
              {t('common.close')}
            </Button>
          </div>
          <div className="space-y-1 overflow-y-auto">
            {items.map((item) => (
              <SectionNavItem key={item.to} item={item} onNavigate={() => setMobileOpen(false)} />
            ))}
          </div>
        </DialogContent>
      </Dialog>

      <div className="mx-auto flex w-full max-w-[1360px] flex-1 flex-col gap-6 px-4 py-6 md:grid md:grid-cols-[216px_1fr] md:gap-8 md:px-6 md:py-8">
        <aside className="hidden md:block">
          <nav className="sticky top-24 space-y-1 rounded-xl border border-border/40 bg-card/60 p-2.5">
            <p className="px-3 pb-2 pt-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground/70">
              {t(titleKey, { defaultValue: titleDefault })}
            </p>
            {items.map((item) => (
              <SectionNavItem key={item.to} item={item} />
            ))}
          </nav>
        </aside>
        <main className={`${isSettings ? 'pf-settings-content' : 'pf-admin-content'} min-w-0`}>
          {isSettings ? (
            <div className="rounded-2xl border border-border/40 bg-card p-4 shadow-sm sm:p-6 md:p-8">
              <Outlet />
            </div>
          ) : (
            <Outlet />
          )}
        </main>
      </div>
    </div>
  )
}

export function SettingsLayout() {
  const { t } = useTranslation()
  const items: NavItem[] = [
    { to: '/settings/account', label: t('nav.account'), icon: UserRound },
    { to: '/settings/api-tokens', label: t('nav.apiTokens'), icon: KeySquare },
    { to: '/settings/webhooks', label: t('webhooks.title'), icon: Webhook },
    { to: '/settings/integrations', label: t('connections.title'), icon: Blocks },
  ]
  return (
    <OfficialSectionLayout
      variant="settings"
      items={items}
      titleKey="skin.settingsTitle"
      titleDefault="设置"
    />
  )
}

export function AdminLayout() {
  const { t } = useTranslation()
  const items: NavItem[] = [
    { to: '/admin', label: t('admin.navDashboard'), icon: LayoutDashboard, end: true },
    { to: '/admin/moderation', label: t('admin.navModeration'), icon: ShieldAlert },
    { to: '/admin/images', label: t('admin.navImages'), icon: Files },
    { to: '/admin/users', label: t('admin.navUsers'), icon: Users },
    { to: '/admin/groups', label: t('admin.navGroups'), icon: UsersRound },
    { to: '/admin/strategies', label: t('admin.navStrategies'), icon: Database },
    { to: '/admin/site', label: t('admin.navSiteSettings'), icon: Globe },
    { to: '/admin/appearance', label: t('skin.appearanceNav'), icon: Palette },
    { to: '/admin/access', label: t('admin.navAccessSettings'), icon: ShieldCheck },
    { to: '/admin/audit-logs', label: t('admin.navAuditLogs'), icon: ScrollText },
    { to: '/admin/maintenance', label: t('admin.maintenanceTitle'), icon: Wrench },
    { to: '/settings/account', label: t('skin.settingsTitle'), icon: Settings },
  ]
  return (
    <OfficialSectionLayout
      variant="admin"
      items={items}
      titleKey="skin.adminTitle"
      titleDefault="管理后台"
    />
  )
}

