import '../../src/init-zod'
import '../../src/i18n'
import '../../src/index.css'
import './skin.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

import { Toaster } from '../../src/components/ui/sonner'
import { loadKit } from './kit-types'
import { SkinProviders, UploadQueueProvider } from './skin-context'
import { DefaultSkinApp } from './app'

const queryClient = new QueryClient()

async function bootstrap() {
  await loadKit()
  createRoot(document.getElementById('skin-root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <SkinProviders>
            <UploadQueueProvider>
              <DefaultSkinApp />
              <Toaster />
            </UploadQueueProvider>
          </SkinProviders>
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
}

void bootstrap()
