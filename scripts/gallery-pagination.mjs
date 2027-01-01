import assert from 'node:assert/strict'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')

function fixture(id) {
  const url = '/pagination-fixture/' + id + '.png'
  return { id, key: 'fixture' + id, origin_name: 'fixture-' + id + '.png', extension: 'png',
    width: 32, height: 32, size_bytes: png.length, url, thumbnail_url: url, links: { url, thumbnail_url: url },
    permission: 1, created_at: new Date(1700000000000 - id * 1000).toISOString() }
}

// Exercise installed packages in admin preview. Keep all synthetic gallery
// data (including the upload requests) inside this page.
export async function checkGalleryPagination(page, base, skin, legacy = false) {
  const requests = []
  let pageSize
  const kit = '**/_skin-kit/v1.js'
  if (legacy) {
    await page.route(kit, async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: await response.text() + '\ndelete window.PicFastKit.gallery;' })
    })
  }
  const list = /\/api\/v1\/images\?.*/
  const albums = /\/api\/v1\/albums\?.*/
  const upload = /\/api\/v1\/(images|upload)$/
  const thumb = /\/pagination-fixture\/\d+\.png/
  const ids = Array.from({ length: 61 }, (_, i) => i + 1)
  const album = { id: 42, name: 'Pagination album', image_num: 1 }
  await page.route(thumb, route => route.fulfill({ contentType: 'image/png', body: png }))
  await page.route(albums, route => route.fulfill({ json: { status: true, data: { items: [album], total: 1 } } }))
  await page.route(upload, route => {
    const id = ids.length + 1
    ids.unshift(id)
    return route.fulfill({ status: 201, json: { status: true, data: fixture(id) } })
  })
  await page.route(list, route => {
    const params = new URL(route.request().url()).searchParams
    const current = Number(params.get('page'))
    const size = Number(params.get('page_size'))
    pageSize = size
    const albumId = Number(params.get('album_id'))
    requests.push([current, albumId])
    const results = albumId === album.id ? [100] : ids
    const start = (current - 1) * size
    const items = results.slice(start, start + size).map(fixture)
    return route.fulfill({ json: { status: true, data: { items, total: results.length, page: current, size, total_pages: Math.ceil(results.length / size) } } })
  })
  try {
    const url = base + '/gallery?preview_skin=' + skin
    const response = await page.goto(url)
    assert.equal(response.headers()['x-picfast-skin'], skin, 'unexpected fallback skin')
    assert.equal(await page.evaluate(() => !!window.PicFastKit.gallery), !legacy)
    const next = page.locator('[data-gallery-page=next]')
    const prev = page.locator('[data-gallery-page=prev]')
    // Pixel swaps the img src for a canvas preview after decoding.
    const image = id => page.locator('img[src*="/pagination-fixture/' + id + '.png"], img[data-original-src*="/pagination-fixture/' + id + '.png"]').first()
    const show = id => image(id).waitFor({ state: 'attached', timeout: 6000 })
    const selected = ['pixel', 'bureau', 'pop'].includes(skin)
    await show(1)
    if (selected) await page.locator('.sel-badge').first().click()
    if (skin === 'default') await page.getByTestId('gallery-select-page').click()
    const dock = page.locator('#selDock, [data-testid=gallery-batch]')
    if (selected || skin === 'default') await dock.waitFor({ state: 'attached', timeout: 3000 })
    const size = pageSize
    assert(size > 0 && size < 61)
    const last = Math.ceil(61 / size)
    for (let n = 2; n <= last; n++) {
      await next.click({ timeout: 6000 })
      await show((n - 1) * size + 1)
      assert.equal(await dock.count(), 0, 'page change must clear the selection')
    }
    await show(61)
    assert(await next.isDisabled(), 'next must be disabled on last page')
    for (let n = last - 1; n >= 1; n--) {
      await prev.click({ timeout: 6000 })
      await show((n - 1) * size + 1)
    }
    assert(await prev.isDisabled(), 'previous must be disabled on first page')
    assert.equal(await dock.count(), 0, 'returning to a page must not restore an old selection')

    await next.click()
    await show(size + 1)
    const beforeUpload = requests.filter(([n]) => n === 1).length
    if (skin === 'default') {
      await image(size + 1).evaluate((el, bytes) => {
        const dataTransfer = new DataTransfer()
        for (const name of ['one.png', 'two.png']) dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type: 'image/png' }))
        el.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer }))
      }, [...png])
    } else {
      const names = legacy ? ['one.png'] : ['one.png', 'two.png']
      const files = names.map(name => ({ name, mimeType: 'image/png', buffer: png }))
      await page.locator('input[type=file]').first().setInputFiles(files, { timeout: 5000 })
    }
    if (!legacy) await show(63)
    await show(62)
    assert(await prev.isDisabled(), 'upload returns to page one')
    assert.equal(requests.filter(([n]) => n === 1).length, beforeUpload + 1, 'a batch should refresh the gallery once')
    await next.click()
    const nextImage = legacy ? size : size - 1
    await show(nextImage)
    if (skin === 'tint') {
      // Tint exposes album filters through gallery links.
      const filtered = await page.goto(url + '&album_id=42')
      assert.equal(filtered.headers()['x-picfast-skin'], skin)
    } else if (skin === 'default' || skin === 'lumen') {
      await page.locator('select').filter({ has: page.locator('option[value="42"]') }).first().selectOption('42')
    } else {
      await page.getByRole('button', { name: album.name, exact: true }).click({ timeout: 6000 })
    }
    await show(100)
    assert.deepEqual(requests.at(-1), [1, album.id])
    assert.equal(await image(nextImage).count(), 0, 'old album results left in grid')
    assert.equal(await next.count(), 0, 'single-page album must hide pagination')
  } finally {
    if (legacy) await page.unroute(kit)
    for (const route of [list, albums, upload, thumb]) await page.unroute(route)
  }
}
