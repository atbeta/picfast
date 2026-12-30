// NOTE: vite is pinned to ~8.0.16 (rolldown 1.0.3). vite >= 8.1 ships a rolldown
// that tree-shakes the CJS __commonJS helper yet keeps a dangling export, which
// makes react-vendor throw "TypeError: t is not a function" at runtime and ships
// a blank page. See rolldown/rolldown#10228. Do not bump vite until that is fixed.
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

const backendUrl = process.env.VITE_BACKEND_URL ?? 'http://localhost:8080'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: 'picfast-default-skin',
      configureServer(server) {
        // Match Go's product routes without sending /tags or /images to the asset proxy.
        server.middlewares.use((req, _res, next) => {
          const path = req.url?.split('?')[0]
          if (path && /^\/(?:gallery|upload|albums|tags|images\/[^/]+)?\/?$/.test(path) &&
              req.headers.accept?.includes('text/html')) {
            req.url = '/skins/default/index.html'
          }
          next()
        })
      },
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html'),
        defaultSkin: path.resolve(__dirname, 'skins/default/index.html'),
      },
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) {
            return undefined
          }

          if (id.includes('react') || id.includes('scheduler')) {
            return 'react-vendor'
          }
          if (id.includes('react-router')) {
            return 'router-vendor'
          }
          if (id.includes('@tanstack/react-query')) {
            return 'query-vendor'
          }
          if (id.includes('react-hook-form') || id.includes('zod') || id.includes('@hookform/resolvers')) {
            return 'form-vendor'
          }
          if (id.includes('i18next') || id.includes('react-i18next')) {
            return 'i18n-vendor'
          }
          if (id.includes('lucide-react')) {
            return 'icon-vendor'
          }
          if (id.includes('sonner')) {
            return 'toast-vendor'
          }

          return 'vendor'
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': backendUrl,
      '/i/': backendUrl,
      '/t/': backendUrl,
      '/_skin-kit': backendUrl,
    },
  },
})
