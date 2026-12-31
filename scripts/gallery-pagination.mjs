import assert from 'node:assert/strict'

// Exercise the actual installed packages in admin preview without changing the
// active skin or filling a shared server with uploads to get a second page.
export async function checkGalleryPagination(page, base, skin) {
  const requests = []
  const list = /\/api\/v1\/images\?.*/
  const thumb = /\/pagination-fixture\/\d+\.png/
  await page.route(thumb, route => route.fulfill({
    contentType: 'image/png',
    body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64'),
  }))
  await page.route(list, route => {
    const params = new URL(route.request().url()).searchParams
    const current = Number(params.get('page'))
    const size = Number(params.get('page_size'))
    requests.push(current)
    const start = (current - 1) * size
    const items = Array.from({ length: Math.min(size, 61 - start) }, (_, i) => {
      const id = start + i + 1
      const url = '/pagination-fixture/' + id + '.png'
      return { id, key: 'fixture' + id, origin_name: 'fixture-' + id + '.png', extension: 'png',
        width: 32, height: 32, size_bytes: 128, url, thumbnail_url: url, links: { url, thumbnail_url: url } }
    })
    return route.fulfill({ json: { status: true, data: { items, total: 61, page: current, size, total_pages: Math.ceil(61 / size) } } })
  })
  try {
    const response = await page.goto(base + '/gallery?preview_skin=' + skin)
    assert.equal(response.headers()['x-picfast-skin'], skin, 'unexpected fallback skin')
    const next = page.locator('[data-gallery-page=next]')
    const prev = page.locator('[data-gallery-page=prev]')
    // Pixel swaps the img src for a canvas preview after decoding.
    const image = id => page.locator('img[src*="/pagination-fixture/' + id + '.png"], img[data-original-src*="/pagination-fixture/' + id + '.png"]').first()
    await next.click({ timeout: 8000 })
    await image(61).waitFor({ state: 'attached', timeout: 5000 })
    assert(await next.isDisabled(), 'next must be disabled on last page')
    await prev.click({ timeout: 5000 })
    await image(1).waitFor({ state: 'attached', timeout: 5000 })
    assert(await prev.isDisabled(), 'previous must be disabled on first page')
    assert.deepEqual(requests, [1, 2, 1])
  } finally {
    await page.unroute(list)
    await page.unroute(thumb)
  }
}
