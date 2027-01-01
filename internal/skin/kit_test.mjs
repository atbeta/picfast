// Behavioral unit tests for skin-kit v1 (run by internal/skin/contract_test.go via Node).
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const kitSrc = fs.readFileSync(path.join(__dirname, 'kit/v1.js'), 'utf8')
const contract = JSON.parse(fs.readFileSync(path.join(__dirname, 'contract/v1.json'), 'utf8'))

function createEnv(bootOverrides = {}, sharedStorage = null) {
  const store = (sharedStorage && sharedStorage.ls) || new Map()
  const sessionStore = (sharedStorage && sharedStorage.ss) || new Map()
  const listeners = []
  const requests = []
  let fetchHandler = null
  const activeIntervals = []

  class MockFormData {
    constructor() { this.fields = {} }
    append(k, v) { this.fields[k] = v }
  }

  class MockXHR {
    static instances = []
    constructor() {
      MockXHR.instances.push(this)
      this.headers = {}
      this.upload = {}
      this.status = 0
      this.responseText = ''
      this.aborted = false
    }
    open(method, url) { this.method = method; this.url = url }
    setRequestHeader(k, v) { this.headers[k] = v }
    send(fd) { this.fd = fd }
    abort() { this.aborted = true; if (this.onabort) this.onabort() }
    complete(status, body) {
      this.status = status
      this.responseText = JSON.stringify(body)
      if (this.onload) this.onload()
    }
  }

  const winListeners = {}
  const windowObj = {
    __PF_BOOT__: Object.assign({ app_name: 'Test Site', mode: 'light', locale: 'zh-CN', route: 'gallery' }, bootOverrides),
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
    sessionStorage: {
      getItem: (k) => (sessionStore.has(k) ? sessionStore.get(k) : null),
      setItem: (k, v) => sessionStore.set(k, String(v)),
      removeItem: (k) => sessionStore.delete(k),
    },
    matchMedia: () => ({ matches: false, addEventListener: () => {} }),
    addEventListener: (ev, cb) => {
      winListeners[ev] = winListeners[ev] || []
      winListeners[ev].push(cb)
    },
    location: {
      href: 'https://site.test/',
      origin: 'https://site.test',
      assign: (u) => { windowObj.location.href = u },
    },
  }

  function makeNode(tag) {
    const node = {
      tagName: String(tag || '').toUpperCase(),
      children: [],
      style: {},
      attributes: {},
      className: '',
      _text: '',
      value: '',
      parentNode: null,
      classList: {
        _s: new Set(),
        add(...cs) { cs.forEach((c) => this._s.add(c)) },
        remove(...cs) { cs.forEach((c) => this._s.delete(c)) },
        toggle(c, on) { if (on === undefined) on = !this._s.has(c); if (on) this._s.add(c); else this._s.delete(c) },
        contains(c) { return this._s.has(c) },
      },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c },
      removeChild(c) { const i = this.children.indexOf(c); if (i >= 0) this.children.splice(i, 1); c.parentNode = null; return c },
      setAttribute(k, v) { this.attributes[k] = String(v) },
      select() {},
    }
    Object.defineProperty(node, 'firstChild', { get() { return this.children[0] || null } })
    Object.defineProperty(node, 'textContent', {
      get() { return this._text + this.children.map((c) => c.textContent).join('') },
      set(v) { this._text = String(v); this.children = [] },
    })
    return node
  }

  const sandbox = {
    window: windowObj,
    document: {
      documentElement: {
        classList: {
          _s: new Set(),
          toggle(c, on) { if (on) this._s.add(c); else this._s.delete(c) },
          add(c) { this._s.add(c) },
          contains(c) { return this._s.has(c) },
        },
      },
      createElement: (tag) => makeNode(tag),
      createTextNode: (text) => { const n = makeNode('#text'); n.textContent = text; return n },
      body: { appendChild: () => {}, removeChild: () => {} },
      querySelector: () => null,
      head: { appendChild: () => {} },
      addEventListener: () => {},
      execCommand: () => true,
    },
    navigator: { language: 'en-US', clipboard: { writeText: () => Promise.resolve() } },
    FormData: MockFormData,
    XMLHttpRequest: MockXHR,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    console,
    fetch: async (url, init = {}) => {
      requests.push({ url, method: init.method || 'GET', body: init.body, headers: init.headers || {} })
      if (typeof fetchHandler !== 'function') throw new Error('unexpected fetch: ' + url)
      const r = await fetchHandler(url, init)
      const status = r.status || 200
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => r.body,
        text: async () => (typeof r.body === 'string' ? r.body : JSON.stringify(r.body ?? {})),
      }
    },
  }
  windowObj.window = windowObj
  windowObj.document = sandbox.document
  vm.runInNewContext(kitSrc, vm.createContext(sandbox), { filename: 'v1.js' })
  return {
    kit: windowObj.PicFastKit,
    win: windowObj,
    store,
    MockXHR,
    requests,
    setFetchHandler(fn) { fetchHandler = fn },
    emitStorage(key) { (winListeners.storage || []).forEach((cb) => cb({ key })) },
  }
}

const tick = () => new Promise((r) => setTimeout(r, 5))

async function run() {
  // Gallery scope is independent of filter insertion order and distinguishes
  // private visibility from no filter. Superseded errors cannot replace data.
  {
    const env = createEnv()
    const { gallery } = env.kit
    const a = gallery.query({ tag_ids: [2, 4], permission: 0, keyword: '' }, 24, 2)
    const b = gallery.query({ permission: 0, tag_ids: '2,4' }, 24, 1)
    assert.equal(a.filterKey, b.filterKey)
    assert.notEqual(a.scope, b.scope)
    assert.notEqual(a.filterKey, gallery.query({ tag_ids: '2,4' }, 24).filterKey)
    assert.notEqual(a.filterKey, gallery.query(b.params, 60).filterKey)
    assert.equal(gallery.pageCount({ total: 61 }, 24), 3)
    assert.equal(gallery.pageCount({ total: 0 }, 24), 1)

    const pending = []
    env.setFetchHandler((url) => new Promise(resolve => pending.push({
      params: new URL(url, 'https://site.test').searchParams,
      success: total => resolve({ body: { status: true, data: { total, items: [] } } }),
      fail: () => resolve({ status: 500, body: { message: 'list failed' } }),
    })))
    const load = gallery.createLoader(24)
    const slow = load({ album_id: 1 }, 2)
    const failed = load({ album_id: 1 }, 3)
    const changed = load({ album_id: 2 }, 3)
    assert.equal(pending[2].params.get('page'), '1')
    pending[2].success(61)
    assert.equal((await changed).page, 1)
    pending[0].success(1)
    pending[1].fail()
    assert.equal(await slow, null)
    assert.equal(await failed, null)
    assert.equal(pending.length, 3, 'stale response must not request another page')

    const shrunk = load({ album_id: 2 }, 3)
    pending[3].success(48)
    await tick()
    assert.equal(pending[4].params.get('page'), '2')
    assert.equal(pending[4].params.get('album_id'), '2')
    pending[4].success(48)
    assert.equal((await shrunk).page, 2)
    const current = load({ album_id: 2 }, 1)
    pending[5].fail()
    await assert.rejects(current, /list failed/)
  }

  {
    const env = createEnv()
    const changes = []
    const unsubscribe = env.kit.gallery.onChange(kind => changes.push(kind))
    env.setFetchHandler(async url => {
      if (url.endsWith('/missing')) return { status: 404, body: { message: 'missing' } }
      return { body: { status: true, data: { deleted: 0, failed: 1 } } }
    })
    await env.kit.images.update('one', { permission: 0 })
    await env.kit.images.remove('one')
    await env.kit.images.batchRemove(['missing'])
    await assert.rejects(env.kit.images.remove('missing'), /missing/)
    unsubscribe()
    await env.kit.images.remove('two')
    assert.deepEqual(changes, ['update', 'remove'])
  }

  // 1. Contract surface & locale fallback
  {
    const env = createEnv()
    const pf = env.kit
    assert.ok(pf, 'PicFastKit defined')
    assert.equal(pf.version, 1)
    for (const m of contract.kit_methods) {
      let cur = pf
      for (const part of m.name.split('.')) cur = cur && cur[part]
      assert.equal(typeof cur, 'function', `contract kit method ${m.name} must be a function`)
    }
    assert.equal(pf.locale(), 'zh-CN', 'locale falls back to boot.locale before navigator.language')
    env.store.set('language', 'en-US')
    assert.equal(pf.locale(), 'en-US')
    let seen = null
    const unsub = pf.onLocaleChange((lng) => { seen = lng })
    pf.setLocale('zh-CN')
    assert.equal(seen, 'zh-CN')
    unsub()
  }

  // 2. api() envelope unwrapping, params filtering, shared 401 refresh
  {
    const env = createEnv()
    env.win.localStorage.setItem('token', 'expired-token')
    let refreshCalls = 0
    env.setFetchHandler(async (url, init) => {
      if (url === '/api/v1/auth/refresh') {
        refreshCalls++
        await tick()
        return { status: 200, body: { status: true, data: { access_token: 'fresh-token' } } }
      }
      const auth = init.headers.Authorization
      if (auth !== 'Bearer fresh-token') {
        return { status: 401, body: { status: false, message: 'expired' } }
      }
      if (url.startsWith('/api/v1/images?')) {
        return { status: 200, body: { status: true, message: 'success', data: { items: [{ id: 7 }], total: 1, page: 2, size: 10, total_pages: 1 } } }
      }
      throw new Error('unexpected url ' + url)
    })
    const results = await Promise.all([
      env.kit.images.list({ page: 2, page_size: 10, keyword: '', album_id: null, tag_ids: [3, 9] }),
      env.kit.images.list({ page: 2, page_size: 10 }),
    ])
    assert.equal(refreshCalls, 1, 'concurrent 401s share a single refresh request')
    assert.equal(results[0].items[0].id, 7)
    assert.ok(env.requests.some((r) => r.url === '/api/v1/images?page=2&page_size=10&tag_ids=3%2C9'), 'tag_ids array joined and params skipped')

    // Batch delete & tags & strategies endpoints
    env.setFetchHandler(async (url, init) => {
      if (url === '/api/v1/images/batch-move') return { status: 200, body: { status: true, data: { moved: 1, unchanged: 1 } } }
      if (url === '/api/v1/images/batch-delete') return { status: 200, body: { status: true, data: { deleted: 2 } } }
      if (url === '/api/v1/tags') return { status: 200, body: { status: true, data: [{ id: 1, name: 'sky' }] } }
      if (url === '/api/v1/strategies') return { status: 200, body: { status: true, data: [{ id: 4, name: 'local', strategy_type: 'local' }] } }
      throw new Error('unexpected url ' + url + ' ' + init.method)
    })
    const changes = []
    env.kit.gallery.onChange(kind => changes.push(kind))
    for (const albumId of [9, null]) {
      const result = await env.kit.images.batchMove(['k1', 'k2'], albumId)
      assert.equal(result.moved, 1)
      assert.equal(result.unchanged, 1)
      const move = env.requests.at(-1)
      assert.equal(move.method, 'POST')
      assert.deepEqual(JSON.parse(move.body), { keys: ['k1', 'k2'], album_id: albumId })
    }
    await env.kit.images.batchRemove(['k1', 'k2'])
    assert.deepEqual(changes, ['batchMove', 'batchMove', 'batchRemove'])
    const tagList = await env.kit.tags.list()
    assert.ok(Array.isArray(tagList) && tagList[0].name === 'sky', 'tags.list returns array from data')
    const strats = await env.kit.strategies.list()
    assert.equal(strats[0].id, 4)
    const batchReq = env.requests.find((r) => r.url === '/api/v1/images/batch-delete')
    assert.deepEqual(JSON.parse(batchReq.body), { keys: ['k1', 'k2'] })
  }

  // 3. Upload queue: single & full cancellation, no retries on cancel, done settles
  {
    const env = createEnv()
    env.win.localStorage.setItem('token', 'tok')
    env.setFetchHandler(async (url) => {
      if (url === '/api/v1/users/me') return { status: 200, body: { status: true, data: { id: 1, name: 'Beta' } } }
      throw new Error('unexpected fetch in upload test: ' + url)
    })
    const changes = []
    env.kit.gallery.onChange(kind => changes.push(kind))
    const cancelledErrs = []
    const f1 = { name: 'a.png', size: 10 }
    const f2 = { name: 'b.png', size: 20 }
    const f3 = { name: 'c.png', size: 30 }
    const handle = env.kit.upload([f1, f2, f3], {
      concurrency: 1,
      retries: 3,
      onFileError: (err) => { if (err && err.cancelled) cancelledErrs.push(err) },
    })
    await tick()
    assert.equal(env.MockXHR.instances.length, 1, 'only concurrency=1 upload started')
    assert.equal(handle.items[0].status, 'uploading')
    assert.equal(handle.items[1].status, 'pending')

    handle.cancel(2)
    assert.equal(handle.items[1].status, 'cancelled', 'pending item cancelled by id')

    handle.cancel()
    assert.equal(env.MockXHR.instances[0].aborted, true, 'in-flight XHR aborted')
    const results = await handle.done
    assert.equal(results.length, 0, 'cancelled uploads produce no results')
    assert.ok(handle.items.every((it) => it.status === 'cancelled'))
    assert.equal(cancelledErrs.length, 1, 'in-flight cancelled item reported via onFileError with err.cancelled=true (pending cancelled once each if started)')
    assert.equal(env.MockXHR.instances.length, 1, 'no retries after cancellation')

    // Normal upload + link formats
    const h2 = env.kit.upload([f1, f2], { concurrency: 2 })
    await tick()
    const newXhrs = env.MockXHR.instances.slice(1)
    assert.equal(newXhrs.length, 2)
    for (const x of newXhrs) {
      assert.ok(x.url.endsWith('/api/v1/images'), 'logged-in user uploads to /images')
      x.complete(201, { status: true, data: { key: 'abc', origin_name: 'a.png', links: { url: 'https://img/abc.png', markdown: '![](https://img/abc.png)', thumbnail_url: 'https://img/t/1.png' } } })
    }
    const uploaded = await h2
    assert.equal(uploaded.length, 2)
    assert.deepEqual(changes, ['upload'], 'one notification per successful batch and none for cancellation')
    h2.add([f1])
    await tick()
    env.MockXHR.instances.at(-1).complete(201, { status: true, data: { key: 'extra' } })
    await h2.done
    assert.deepEqual(changes, ['upload', 'upload'], 'adding to an idle handle starts a new batch')
    assert.equal(env.kit.link(uploaded[0], 'markdown'), '![](https://img/abc.png)')
    assert.equal(env.kit.link(uploaded[0], 'url'), 'https://img/abc.png')
    assert.equal(env.kit.link(uploaded[0], '![{name}]({url})'), '![a.png](https://img/abc.png)')
  }

  // 4. Guest upload endpoint selection when session is null
  {
    const env = createEnv()
    env.setFetchHandler(async (url) => {
      if (url === '/api/v1/users/me') return { status: 401, body: { status: false, message: 'guest' } }
      if (url === '/api/v1/auth/refresh') return { status: 401, body: { status: false, message: 'no refresh' } }
      throw new Error('unexpected url ' + url)
    })
    const h = env.kit.upload([{ name: 'g.png', size: 5 }], { retries: 0 })
    await tick()
    const xhr = env.MockXHR.instances[0]
    assert.ok(xhr.url.endsWith('/api/v1/upload'), 'guest uploads go to /upload, got ' + xhr.url)
    xhr.complete(200, { status: true, data: { key: 'g', links: { url: 'https://img/g.png' } } })
    await h.done
    assert.equal(h.items[0].status, 'done')
  }

  // 5. renderFooter: safe DOM text, link scheme guard, powered-by toggle & version fetch
  {
    const env = createEnv({
      footer_text_1: 'Team Docs',
      footer_link_1: 'https://example.com/docs',
      footer_text_2: '<img src=x onerror=alert(1)>',
      footer_link_2: 'javascript:alert(1)',
      site_description: 'Configured Site Description',
      show_powered_by: true,
    })
    env.setFetchHandler(async (url) => {
      if (url === '/api/v1/version') return { status: 200, body: { status: true, data: { version: '9.9.9-e2e', github_url: 'https://github.com/example/picfast' } } }
      throw new Error('unexpected fetch in footer test: ' + url)
    })
    const pf = env.kit
    assert.equal(pf.renderFooter(null), null, 'null container safely ignored')
    const host = makeHost()
    pf.renderFooter(host)
    const links = findAll(host, (n) => n.tagName === 'A' && (n.className || '').includes('pf-kit-footer-link'))
    assert.equal(links.length, 1, 'one valid link rendered; javascript: scheme link rejected')
    assert.equal(links[0].textContent, 'Team Docs')
    assert.ok((links[0].href || links[0].attributes.href || '').indexOf('example.com/docs') >= 0)
    const imgs = findAll(host, (n) => n.tagName === 'IMG')
    assert.equal(imgs.length, 0, 'footer text never parsed as HTML (no IMG nodes)')
    assert.ok(host.textContent.includes('<img src=x onerror=alert(1)>'), 'raw text kept verbatim as textContent')
    assert.equal(findAll(host, (n) => n.className === 'pf-kit-footer-desc').length, 1)
    await tick()
    assert.ok(host.textContent.includes('9.9.9-e2e'), 'version filled asynchronously from /api/v1/version')
    assert.ok(findAll(host, (n) => n.className === 'pf-powered-by-link')[0].href.includes('github.com/example/picfast'))

    const env2 = createEnv({ footer_text_2: 'Plain Footer Note', show_powered_by: false })
    const host2 = makeHost()
    env2.kit.renderFooter(host2, { showDescription: false })
    assert.equal(findAll(host2, (n) => n.className === 'pf-powered-by').length, 0, 'show_powered_by=false hides Powered by')
    assert.equal(findAll(host2, (n) => n.className === 'pf-kit-footer-desc').length, 0, 'showDescription=false hides description')
    assert.ok(host2.textContent.includes('Plain Footer Note'))
  }

  // 6. Image display URL helpers & cachedSession cross-page hint + guest cache dedup
  {
    const shared = { ls: new Map(), ss: new Map() }
    const userObj = { id: 7, name: 'Alice', role: 'user', email: 'alice@example.com' }
    const env1 = createEnv({}, shared)
    env1.win.localStorage.setItem('token', 'header.payload.signature-abcdef-1234567890-aaaa')
    let meCalls1 = 0
    env1.setFetchHandler(async (url) => {
      if (url === '/api/v1/users/me') { meCalls1++; return { status: 200, body: { status: true, data: userObj } } }
      throw new Error('unexpected: ' + url)
    })
    assert.equal(env1.kit.cachedSession(), undefined, 'no session hint before first session() resolves')
    const u1 = await env1.kit.session()
    assert.equal(u1.id, 7)
    assert.equal(env1.kit.cachedSession().id, 7, 'cachedSession() returns user synchronously after resolve')
    await env1.kit.session()
    assert.equal(meCalls1, 1, 'in-memory session cache dedups calls within 3s')

    const env2 = createEnv({}, shared)
    env2.win.localStorage.setItem('token', 'header.payload.signature-abcdef-1234567890-aaaa')
    assert.equal(env2.kit.cachedSession().id, 7, 'fresh page load in same tab reads sessionStorage hint synchronously')

    // Token changes -> hint for different token must not be used
    env2.win.localStorage.setItem('token', 'different-token-value-9999999999')
    assert.equal(env2.kit.cachedSession(), undefined, 'cachedSession invalidated when access token changes')

    // URL helpers rewrite PicFast /i/ and /t/ links to same-origin relative paths
    const pf = env1.kit
    assert.equal(pf.localURL('https://wrong-base.example/i/abc.png'), '/i/abc.png')
    assert.equal(pf.localURL('https://wrong-base.example/t/def.jpg?v=2'), '/t/def.jpg?v=2')
    assert.equal(pf.localURL('https://site.test/i/self.png'), '/i/self.png')
    assert.equal(pf.localURL('https://s3-bucket.example.com/media/obj.png'), 'https://s3-bucket.example.com/media/obj.png', 'external storage object URLs untouched')
    assert.equal(pf.localURL('blob:https://site.test/uuid-1'), 'blob:https://site.test/uuid-1', 'blob preview URLs untouched')
    assert.equal(pf.localURL('/i/rel.png'), '/i/rel.png')
    assert.equal(pf.imageSrc({ links: { url: 'https://wrong-base.example/i/k.png' } }), '/i/k.png')
    assert.equal(pf.thumbSrc({ thumbnail_url: 'https://wrong-base.example/t/k.jpg' }), '/t/k.jpg')
    assert.equal(pf.thumbSrc({ links: { url: 'https://wrong-base.example/i/k.png' } }), '/i/k.png', 'thumbSrc falls back to full image link')

    // Guest null caching & guest hint
    const guestShared = { ls: new Map(), ss: new Map() }
    const g1 = createEnv({}, guestShared)
    let gMe = 0
    g1.setFetchHandler(async (url) => {
      if (url === '/api/v1/users/me') { gMe++; return { status: 401, body: { status: false, message: 'unauthorized' } } }
      if (url === '/api/v1/auth/refresh') return { status: 401, body: { status: false, message: 'no refresh' } }
      throw new Error('unexpected: ' + url)
    })
    const gu = await g1.kit.session()
    assert.equal(gu, null)
    assert.equal(g1.kit.cachedSession(), null, 'guest hint cached as null (not undefined)')
    await g1.kit.session()
    await g1.kit.session()
    assert.equal(gMe, 1, 'guest null session result is cached in-memory (no repeated 401 storm)')

    const g2 = createEnv({}, guestShared)
    assert.equal(g2.kit.cachedSession(), null, 'next page load knows visitor is guest immediately via sessionStorage')
  }

  function makeHost() {
    const env = createEnv()
    return env.win.document.createElement('div')
  }

  function findAll(root, pred) {
    const out = []
    function walk(n) {
      if (pred(n)) out.push(n)
      for (const c of (n.children || [])) walk(c)
    }
    walk(root)
    return out
  }

  console.log('kit_test.mjs: all assertions passed')
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
