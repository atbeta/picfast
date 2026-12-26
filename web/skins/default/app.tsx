import { useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'

import { AlbumsPage } from '@/pages/console/albums-page'
import { TagsPage } from '@/pages/console/tags-page'
import { SkinShell } from './layout'
import { useSkinSession } from './skin-context'
import { HomePage } from './pages/home-page'
import { GalleryPage } from './pages/gallery-page'
import { UploadPage } from './pages/upload-page'
import { ImageDetailPage } from './pages/image-detail-page'

function FullScreenSpinner() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-primary border-t-transparent" />
    </div>
  )
}

function RequireSkinMember({ children }: { children: ReactNode }) {
  const { user, loading } = useSkinSession()
  const location = useLocation()

  useEffect(() => {
    if (!loading && !user) {
      window.location.replace(`/login?next=${encodeURIComponent(location.pathname + location.search)}`)
    }
  }, [loading, user, location.pathname, location.search])

  if (loading) return <FullScreenSpinner />
  if (!user) return <FullScreenSpinner />
  return <>{children}</>
}

export function DefaultSkinApp() {
  return (
    <div className="pf-skin-root text-foreground">
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/gallery" element={<RequireSkinMember><GalleryPage /></RequireSkinMember>} />
        <Route path="/upload" element={<RequireSkinMember><UploadPage /></RequireSkinMember>} />
        <Route path="/albums" element={<RequireSkinMember><SkinShell><AlbumsPage /></SkinShell></RequireSkinMember>} />
        <Route path="/tags" element={<RequireSkinMember><SkinShell><TagsPage /></SkinShell></RequireSkinMember>} />
        <Route path="/images/:key" element={<ImageDetailPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}
