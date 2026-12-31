import type { QueryClient } from '@tanstack/react-query'

export function refreshGallery(client: QueryClient) {
  return Promise.all(['skin-images', 'skin-albums', 'skin-album-cover-images'].map(
    (key) => client.invalidateQueries({ queryKey: [key] }),
  ))
}
