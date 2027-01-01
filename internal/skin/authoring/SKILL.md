---
name: picfast-skin
description: Design, build, validate, package, and install PicFast site skins (custom page shells using window.PicFastKit). Use when creating or modifying a PicFast skin/theme package (skin.yaml + index.html + JS/CSS).
---

# PicFast Skin Authoring Skill (Skin API v1)

You are building a **PicFast skin**. A PicFast skin is NOT a CSS variable theme: it is an independent set of HTML/CSS/JS page implementations served by the PicFast server for specific routes, backed by a shared runtime called **skin-kit** (`window.PicFastKit`).

## 1. Live Contract Discovery (if you have a running PicFast server URL)

Fetch these endpoints from the target PicFast origin to get the exact, version-matched contracts:

- `GET /_skin-kit/SKILL.md` — this document
- `GET /_skin-kit/contract.json` — machine-readable route, capability, boot-field, kit-method and CSP contract
- `GET /_skin-kit/skin.schema.json` — JSON Schema for `skin.yaml`
- `GET /_skin-kit/v1.js` — the exact skin-kit source your skin will run with

## 2. How Dispatch & Fallback Work

- Built-in `default` skin ("Paper & Frame") is permanent, cannot be overwritten or deleted, and is the **ultimate fallback**.
- The active skin ID is stored in `theme_config.skin` (admin selects it in `/admin/appearance`).
- Skinnable routes (v1):

| `routes` value | URL pattern | Notes |
|---|---|---|
| `home` | `/` | Public home. Default skin: logged-in -> `/gallery`; else guest upload if `allow_guest_upload` else `/login`. |
| `gallery` | `/gallery` | Member library. HTML is served anonymously too — **your JS must check `pf.session()` and redirect guests to `/login?next=/gallery`**. |
| `upload` | `/upload` | Standalone member upload. Also guard with `pf.session()`. |
| `albums` | `/albums` | Album management. Guard with `pf.session()`. |
| `tags` | `/tags` | Tag management. Guard with `pf.session()`. |
| `image` | `/images/{key}` | Image detail / share page. Read `{key}` from `location.pathname` (`decodeURIComponent(pathname.replace(/^\/images\//, ''))`). Server injects OG meta. |

- **One entry file serves every declared route.** If `skin.yaml` has `entry: index.html` and `routes: [home, gallery]`, the server serves the same `index.html` for both `/` and `/gallery`, setting `pf.boot.route` to `home` or `gallery`. Your JS dispatches on `pf.boot.route` (or `location.pathname`).
- If the active skin does not list a route (e.g. only declares `home`), or is version-incompatible (`min_skin_api > 1` or `max_skin_api < 1`), the server **automatically serves `default` for that route** with header `X-PicFast-Skin: default` and `X-PicFast-Skin-Fallback: <requested>`. Partial-route skins are fully valid.
- Links between pages should normally be plain `<a href="/gallery">` full-page navigations (the server picks the right skin for each route). Full-page navigation is simpler and more robust than SPA pushState across skins.
- These paths are **NEVER skinned**: `/settings/*`, `/admin/*`, `/login`, `/register`, `/forgot-password`, `/reset-password`, `/verify-email`, `/setup`, `/api/*`, `/i/*`, `/t/*`, `/assets/*`. Link to `/settings/account` and `/admin/appearance` normally — official pages provide the stable security anchor.
- Admins can preview a skin without activating it via `?preview_skin=<id>` (persists in an admin-only cookie across page navigation; `?preview_skin=` clears it). `pf.boot.preview` is `true` during preview.

## 3. Directory & `skin.yaml`

```
my-skin/
├── skin.yaml          # required
├── index.html         # required (or whatever entry names)
├── style.css          # any local CSS/JS/fonts/images
├── app.js
└── preview.jpg        # optional, referenced by `preview`
```

`skin.yaml` fields (`additionalProperties: false` — unknown keys are REJECTED):

```yaml
id: my-skin              # REQUIRED: ^[a-z0-9][a-z0-9-]{0,63}$, must NOT be "default". Directory name under skins_dir must equal id.
name: My Skin            # optional display name (defaults to id)
description: One line.   # optional
version: 1.0.0           # optional semver string; used for update_available comparison
author: Your Name        # optional
homepage: https://...    # optional
min_skin_api: 1          # optional int >=1, default 1 (server API is 1; keep min<=1<=max for compatibility)
max_skin_api: 1          # optional int >= min_skin_api
entry: index.html        # optional: plain .html filename in skin root (no slashes, not starting with '.')
capabilities:            # optional advisory tags shown to admin: guest-upload, member-upload, library-write
  - guest-upload
  - member-upload
  - library-write
settings:                # optional: declarative admin form fields; text/textarea/boolean/color/select/number
  - {key: show_hero, label: Show hero, type: boolean, default: true}
  - {key: layout, label: Layout, type: select, default: grid, options: [{value: grid, label: Grid}, {value: list, label: List}]}
preview: preview.jpg     # optional: plain filename .jpg/.jpeg/.png/.webp/.svg in skin root; FILE MUST EXIST if set
routes:                  # REQUIRED: non-empty subset of [home, gallery, upload, albums, tags, image]
  - home
  - gallery
```

For compatibility with older Kit v1 servers, omit the inline `settings` key. Put the same array in `skin.settings.json` beside `skin.yaml` (64 KiB maximum). Older servers ignore the extra file and reject unknown YAML keys. Supply defaults when `pf.boot.settings` is missing. Check for `pf.renderBrand`, `pf.renderHeaderLinks`, `pf.content` and `pf.renderHomeContent` individually. Keep a text site name, core navigation and local home copy available without them.

Capability meanings (declare honestly so admins know what your scripts can do):
- `guest-upload`: anonymous upload via `pf.upload` / `POST /api/v1/upload`.
- `member-upload`: member upload via `pf.upload` / `POST /api/v1/images`.
- `library-write`: deletes or modifies images/albums/tags (`pf.images.remove/update/batchMove/batchRemove`, `pf.albums.*`, `pf.tags.*`).

Zip install rules enforced by server:
- zip root contains `skin.yaml` directly, OR a single outer folder containing `skin.yaml`.
- No symlinks, no `../`, no backslashes, no dotfiles/dot-directories (`.DS_Store`, `.git`, `.env` all rejected).
- Limits: <=500 entries, <=100 MB total uncompressed, <=50 MB per file, upload zip <=120 MB. `skin.yaml` <=64 KB.

## 4. Non-Negotiable Runtime Rules (CSP & Injection)

Server CSP is NOT relaxed for skins:
`script-src 'self' 'unsafe-inline'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:; font-src 'self' data:; connect-src 'self'`.

1. **No external scripts, stylesheets, or fonts.** Never use unpkg, cdn.jsdelivr, Google Fonts. Vendor everything locally inside the skin directory. Fonts must be local `@font-face` with relative URLs.
2. **No inline event handler attributes.** `<button onclick="...">` in HTML is blocked by `script-src-attr 'none'`. Instead bind via JS: `btn.addEventListener('click', fn)` or set the DOM property `btn.onclick = fn` (DOM property assignment IS allowed by CSP).
3. **Do NOT write `<base>` in HTML.** The server injects `<base href="/skins/<skinId>/">` right after `<head>`. Consequences:
   - Static assets in HTML/CSS/JS should be **relative to skin root**: `href="style.css"`, `src="app.js"`, `url(fonts/x.woff2)` -> resolves to `/skins/<id>/style.css`.
   - **Page links must be root-absolute**: `<a href="/gallery">`. `<a href="./gallery">` would resolve to `/skins/<id>/gallery` (404)!
4. **Do NOT write `<script src="/_skin-kit/v1.js"></script>` yourself.** The server injects it synchronously in `<head>` before your scripts. Loading it twice resets kit state and listeners. Just use `window.PicFastKit` (or `defer` on your own scripts — kit script is non-deferred and runs first).
5. **Do NOT reference `/assets/...` for your own bundles.** `/assets/` is the official SPA's asset directory, not inside your skin. Use relative paths like `src="assets/app.js"` or `src="bundle.js"`. If you build with Vite, set `base: './'`, `outDir` to a staging folder, and make sure `skin.yaml` + `preview` + built HTML/JS/CSS all sit together with no external URLs. Do not include the built-in `default` Vite setup's `/assets/` output layout in third-party zips.
6. **Only call same-origin APIs.** `connect-src 'self'` blocks external `fetch`/XHR. Always call PicFast's own API via `pf.api` or `pf.*` helpers.
7. **Avoid `innerHTML` with untrusted strings** (filenames, user names, EXIF text). Build DOM with `document.createElement` + `textContent` (or escape properly). `style-src 'unsafe-inline'` allows `element.style` changes.

## 5. What Server Injects Into `<head>`

The server rewrites the page title and injects site description, canonical, OG/Twitter metadata and favicon for every skin. Image routes retain their image-specific title and large-image sharing tags.

In order, immediately after `<head>`:
1. Site metadata, favicon and `<base href="/skins/<resolvedSkinId>/">`
2. `<script>window.__PF_BOOT__ = {...};</script>` (safe JSON)
3. `<script src="/_skin-kit/v1.js"></script>` -> synchronously defines `window.PicFastKit` and applies initial `html.dark` class.
4. Before `</head>` for EVERY skin: theme head tags (initial dark-class script, global accent variables and `custom_css` from admin settings), after the skin's own styles so deployers can override them.

For `image` route, server also injects OG meta (`og:title`, `og:image` pointing to thumbnail `/t/<md5>.png` or original for svg, `og:description`, `twitter:card`, `<title>`). Private images only leak OG data to their owner or admin.

## 6. `pf.boot` Reference

| Field | Type | Meaning |
|---|---|---|
| `app_name` | string | Site name |
| `site_description` | string | Site subtitle/description |
| `favicon_url` | string | Favicon URL (may be empty) |
| `logo_url` / `logo_dark_url` | string | Light/dark brand logos; fall back to favicon and each other |
| `logo_alt` | string | Logo alternative text when the text site name is hidden |
| `show_site_name` | boolean | Whether `pf.renderBrand` includes the text site name |
| `settings` | object | Skin-specific values resolved from manifest `settings` defaults and admin configuration |
| `home` | object | Localized home hero, announcement and content blocks |
| `allow_guest_upload` | boolean | Whether guests can upload |
| `guest_capacity_bytes` | number | Max guest upload size in bytes |
| `guest_image_ttl` | string | Guest retention duration string e.g. `"24h0m0s"` (empty = permanent) |
| `default_image_ttl` | string | Default member retention duration string |
| `allow_registration` / `allow_oauth_registration` / `require_email_verification` | boolean | Auth policy flags |
| `oauth_providers` | Array<{id, display_name}> | Enabled OAuth providers. Link to `/api/v1/auth/oauth/{id}`? NO — official login page `/login` handles OAuth start with CSRF state; link to `/login` instead. |
| `footer_text_1`, `footer_link_1`, `footer_text_2`, `footer_link_2` | string | Legacy footer links, used when structured footer links are empty |
| `header_links` / `footer_links` | Array<{label,url}> | Structured public navigation and footer links |
| `copyright_text` | string | Independent footer copyright notice |
| `show_powered_by`, `show_login_link` | boolean | Footer/login link toggles |
| `guest_upload_notice_title`, `guest_upload_notice_subtitle` | string | Guest upload notice |
| `base_url` | string | `server.base_url` (may be empty) |
| `mode` | `'light'\|'dark'\|'system'` | Site default mode (localStorage `'theme'` overrides) |
| `accent_color` | string | Site accent color, injected globally into `--primary`, `--ring`, `--accent`, `--gold`, `--pink` and `--accent-soft`; available for additional skin-specific rules |
| `ambient_color` | boolean | Ambient color toggle (used by default skin) |
| `skin` | string | Skin ID that actually rendered this page |
| `route` | string | Current route type (`home`..`image`) |
| `skin_api` | number | Server skin API version (`1`) |
| `locale` | string | Initial server-guessed locale (`zh-CN` or `en-US`) |
| `setup_required` | boolean | True if zero users exist |
| `preview` | boolean | True when admin is previewing this skin |

## 7. `window.PicFastKit` API (v1)

All methods use same-origin cookie auth and localStorage `token`/`refresh_token` (keys shared with official UI). On 401 they share one `/auth/refresh` Promise and retry once.

- `pf.version` -> `1`
- `pf.api(path, { method='GET', params, body, headers }?) -> Promise<any>`
  - `path`: `'/images'` -> `/api/v1/images` (also accepts full `/api/...` path). `params` skips `undefined`/`null`/`''`.
  - Plain object `body` is JSON-stringified; `FormData` sent as-is.
  - Unwraps envelope `{ status, message, data }` -> returns `data` directly. Paginated `data` = `{ items, total, page, size, total_pages }` (query param for page size is **`page_size`**, 1..100, default 20).
  - Errors are `Error` with `.status` (HTTP code, 0 for network) and `.body` (raw JSON).
- `pf.session(force?) -> Promise<User|null>` — cached 3s; `force=true` bypasses cache. User: `{ id, email, name, role ('user'|'admin'...), status, capacity_bytes, used_bytes, image_num, album_num, ... }`.
- `pf.refreshSession() -> Promise<User|null>` — same as `pf.session(true)`.
- `pf.upload(files, options?) -> handle`
  - `files`: `File[]`, `FileList`, or single `File`.
  - `options`: `concurrency` (default 3, 1..10), `retries` (default 1; only network/429/5xx retried), `strategyId`, `albumId`, `permission` (1 public / 0 private), `expiresIn` (e.g. `'24h'`), `endpoint` (override upload path), callbacks `onProgress(item, pct)`, `onFileDone(result, item)`, `onFileError(err, item)`.
  - Auto-selects endpoint: logged in -> `POST /api/v1/images`; guest -> `POST /api/v1/upload` (multipart field `'file'`, optional `'album_id'`, `'strategy_id'`, `'permission'`, `'expires_in'`). Note `/images` requires login or valid Bearer token; guest endpoint returns 403 if guest upload disabled.
  - Upload result object (`result`): `ImageResponse` (`{ id, key, origin_name, size_bytes, width, height, extension, permission, links: { url, markdown, html, bbcode, thumbnail_url } }`).
  - `item`: `{ id, file, name, size, progress, status: 'pending'|'uploading'|'done'|'error'|'cancelled', result, error }`.
  - `handle.items`, `handle.results` (done results array), `handle.add(moreFiles)` (append mid-upload), `handle.done` (`Promise<result[]>` resolving when queue settles — note: `await handle` also works), `handle.cancel()` (cancel all pending + in-flight), `handle.cancel(id)` (cancel single item id).
  - Cancellation: cancelled items get `status = 'cancelled'`, are NOT retried, and trigger `onFileError` with `err.cancelled === true` (check `err.cancelled` before showing an error toast!). Cancelled items are NOT pushed to `results`.
- `pf.link(imageOrUrl, format?) -> string`: `format` in `'url' | 'markdown' | 'html' | 'bbcode'` or custom template containing `{url}` / `{name}` (e.g. `'![]({url})'`). Reads `image.links` if present, or `image.url`, or string URL. Default format = last copied format (`localStorage['pf_copy_format']`) or `'url'`.
- `pf.copy(imageOrUrl, format?) -> Promise<void>` — copies link, remembers non-template format.
- `pf.copyText(text) -> Promise<void>` — copies arbitrary string.
- `pf.content(key) -> string` — resolves localized home text with locale/prefix/en-US/zh-CN/default fallbacks.
- `pf.renderHomeContent(container, { showHero? }?) -> HTMLElement|null` — renders announcement, localized hero and content blocks with safe DOM nodes; `showHero:false` omits the hero.
- `pf.renderBrand(container, options?) -> HTMLElement|null` — renders the configured light/dark logo and site name with safe DOM nodes. Respects `show_site_name`, falls back to favicon, and repaints on theme changes. Options: `showLogo`, `showName`, `uppercase`, `gap`, `logoHeight`, `maxLogoWidth`, `imageClass`, `nameClass`.
- `pf.renderHeaderLinks(container, { linkClass? }?) -> HTMLElement|null` — appends configured `header_links` with safe DOM anchors. Only replaces nodes previously managed by this helper, preserving the skin's core navigation.
- `pf.renderFooter(container, { showDescription? }?) -> HTMLElement|null` — renders structured `footer_links` (legacy `footer_text_1/2` as fallback), `copyright_text`, optional `site_description` (pass `showDescription: false` to omit), and `Powered by PicFast <version>` when `show_powered_by !== false`. Uses safe DOM text nodes (no innerHTML/XSS). Re-call on `pf.onLocaleChange` only if you add your own localized labels around it.
- `pf.cachedSession() -> object|null|undefined` — synchronous `sessionStorage` hint from the last resolved `pf.session()` in this tab (bound to the current access token). Returns user object (last known member), `null` (last known guest), or `undefined` (unknown). Use ONLY for initial header paint to prevent login-button flash; never for auth guards or permission checks. Track a `sessionReady` flag (`hint !== undefined`): when user is null and `sessionReady` is false render a neutral skeleton placeholder, not login links; after `pf.session()` resolves set `sessionReady = true` and re-render.
- `pf.imageSrc(imageOrUrl)` / `pf.thumbSrc(imageOrUrl)` / `pf.localURL(url)` -> `string` — same-origin-safe URLs for **in-page `<img src>` and canvas color sampling** (rewrites `/i/` and `/t/` absolute URLs to root-relative paths; preserves `blob:`, `data:` and external S3/CDN object URLs). NEVER put `links.url` or `links.thumbnail_url` directly into `<img src>`: if the site's configured `base_url` differs from the visitor's current origin (or points to another host), absolute URLs 404 as `text/plain` and get ORB-blocked, breaking all thumbnails/detail images. Keep `pf.link()` for copied/shared links only.
- Theme: `pf.theme()` (`'light'|'dark'`), `pf.themePreference()` (`'light'|'dark'|'system'`), `pf.setTheme(mode)` (updates `<html class="dark">`), `pf.onThemeChange(cb)` -> returns unsubscribe. Match dark styles via `html.dark` selector or `.dark` root class.
- Locale: `pf.locale()` (`localStorage['language'] || pf.boot.locale || navigator.language`), `pf.setLocale(lng)` (`'zh-CN'`/`'en-US'`), `pf.onLocaleChange(cb)` -> unsubscribe, `pf.messages({ 'zh-CN': {...}, 'en-US': {...} })` -> `t(key, fallback?)`.
- `pf.logout() -> Promise<void>` — calls `/auth/logout`, clears tokens & session cache, navigates to `/`.
- Domain helpers (all use `pf.api` under the hood, so same error shape):
  - `pf.images.list({ page?, page_size?, album_id?, keyword?, extension?, permission?, tag_ids?: number[]|string, date_from?, date_to? })` -> `{ items, total, page, size, total_pages }`. `permission` param (1 = public only, 0 = private only) filters visibility. Each item has top-level `url`, `thumbnail_url` (may be `''` for svg/ico), `links`, `id`, `key`, `origin_name`, `size_bytes`, `extension`, `width`, `height`, `permission`, `album_id`, `created_at`.
  - `pf.images.get(key)` -> `GET /images/{key}` (`ImageResponse`: has `links.url` and `links.thumbnail_url`, **NO top-level `url` field**). Private image of another user returns 404.
  - `pf.images.publicGet(key)` -> `GET /public/images/{key}` (works logged-out for public images; use as fallback on public detail pages: `pf.images.get(key).catch(() => pf.images.publicGet(key))`).
  - `pf.images.update(key, { permission?, album_id? })` -> `PATCH /images/{key}` (`permission`: 1 public / 0 private). Omitted `album_id` keeps the current album; explicit `album_id: null` removes the image from its album (decrements album image_num); numeric `album_id` assigns/moves the image and must be an album owned by the current user (otherwise HTTP 400).
  - `pf.images.remove(key)` -> `DELETE /images/{key}` (owner only).
  - `pf.images.batchMove(keys: string[], albumId: number | null)` -> `POST /images/batch-move` with `{ keys, album_id }`. Send 1 to 200 keys. Use null to remove from albums. The entire request fails if any image or target album is unavailable to the owner. The result counts distinct keys as `moved` or `unchanged`.
  - `pf.images.batchRemove(keys: string[])` -> `POST /images/batch-delete` with `{ keys }` (1..200 keys max).
  - `pf.albums.list({ page?, page_size? }?)` -> paginated `{ items, total, page, size, total_pages }`, item `{ id, name, intro, image_num, created_at }`.
  - `pf.albums.create({ name, intro? })`, `pf.albums.update(id, { name?, intro? })`, `pf.albums.remove(id)`.
  - `pf.tags.list()` -> `Tag[]` (**plain array, NOT paginated**; item `{ id, user_id, name, type, ... }`).
  - `pf.tags.create({ name, type? })` (`type` defaults `'user'`), `pf.tags.forImage(imageId)` -> `Tag[]`, `pf.tags.addToImage(imageId, tagId)`, `pf.tags.removeFromImage(imageId, tagId)`. (There is NO tag rename/delete endpoint in user API.)
  - `pf.strategies.list()` -> `Array<{ id, name, strategy_type }>` for current member's available upload strategies. (Endpoint is `/api/v1/strategies`, NOT `/admin/strategies`.)

For Kit v1 servers with `pf.gallery`, create one `const load = pf.gallery.createLoader(48)` per gallery. Call `await load(filters, page)` and ignore a null result from a superseded request. Render the returned `data.items` and use `page` and `pages` for navigation. Clear selections when `scope` changes. Filter changes reset pagination. Subscribe via `pf.gallery.onChange(kind => ...)` to refresh after an upload batch or successful `pf.images` mutation. Unsubscribe when the view is destroyed. For older Kit v1 servers, feature-detect this module and keep a fallback using `pf.images.list`.

To list images by a tag from URL query (e.g. `/gallery?tag_ids=12` or `/gallery?tag_ids=12,15`): parse with `new URLSearchParams(location.search).get('tag_ids')`, convert to `number[]` or pass CSV string to `pf.images.list({ tag_ids })`.

### Layout, navigation & chrome checklist (avoid these common regressions)

- **Brand & chrome text**: show `pf.boot.app_name` as the site brand (do not hardcode the skin ID/name over the site's configured name). Put every user-facing button, form label, toast, and status-bar hint into `pf.messages({ 'zh-CN': ..., 'en-US': ... })` — never hardcode Chinese in only one dict or leave English literals in JS for Chinese UI. Re-apply `textContent` chrome labels inside `pf.onLocaleChange`.
- **Primary nav covers member routes**: include links for `/gallery`, `/upload`, `/albums`, `/tags` (plus your home `/` if it differs from gallery) in the persistent header nav and apply your active class by matching `pf.boot.route` / `location.pathname`. Missing `/upload` from nav leaves users stranded and `/upload` without an active tab.
- **Container width parity**: keep `<main>` and inner page wrappers consistent across sibling member tabs and image detail (`max-w-*` jumps feel broken when switching tabs). Align any footer hairline/container with the same horizontal padding and max-width.
- **Responsive grids & mobile chrome**: use `minmax(0, 1fr)` tracks (including inside mobile `@media` overrides, where bare `1fr` reverts to `min-content` and overflows on long filenames), add `min-width: 0` on grid/flex children, and `max-w-full` on detail `<img>` tags. Test 390px width with 40-character filenames. Keep mobile headers to compact rows (brand + right-aligned tools on row 1, scrollable nav on row 2) so account dropdowns anchored to the trigger never extend past the left/right viewport edges (`max-width: calc(100vw - 24px)` on panels).
- **Dropdown stacking & dismissal**: `backdrop-filter` on a header creates a stacking context — give the header explicit `position: relative` (or `sticky`) and an explicit `z-index` higher than page cards, otherwise an inner `z-index: 300` menu stays trapped below later cards. Account menus must close on `Escape`, outside pointerdown, and toggle cleanly via the trigger with `aria-expanded` synced. Verify hit-testing with `document.elementFromPoint` on every menu item.
- **Detail pages**: for `/images/{key}`, load `pf.session()` and call `pf.images.get(key)` for logged-in users (so owners can view their private images and get full data) and `pf.images.publicGet(key)` for guests, falling back to `publicGet` on error. Render metadata/tags via `pf.tags.forImage(img.id)` when relevant.

## 8. Recommended Reference Pattern

Minimal per-page bootstrap pattern:

```html
<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>My Skin</title>
  <link rel="stylesheet" href="style.css">
  <script src="app.js" defer></script>
</head>
<body>
  <div id="app"></div>
</body>
</html>
```

In `app.js`: read `var pf = window.PicFastKit; switch (pf.boot.route) { case 'home': ...; case 'gallery': ... }`. Use DOM creation + `addEventListener` / `el.onclick = fn`, root-absolute `<a href="/gallery">` links, relative static paths (`href="style.css"`).

## 9. Validate, Pack, Install & Iterate

### Local validation & packaging

With the PicFast binary (canonical validator):

```sh
picfast skin validate ./my-skin --json   # exit 0 = pass (warnings OK), 1 = has errors
picfast skin pack ./my-skin -o my-skin.zip  # validates first, strips dotfiles, writes deterministic zip
picfast skin init ./my-skin --id my-skin    # scaffold all 6 routes from embedded starter template
```

Without the binary (Node >= 18, zero dependencies). If you are not inside a PicFast repo checkout, fetch this standalone script first from `https://raw.githubusercontent.com/atbeta/picfast/main/scripts/skin-tool.mjs` into your workspace:

```sh
node scripts/skin-tool.mjs validate ./my-skin
node scripts/skin-tool.mjs pack ./my-skin -o my-skin.zip
```

### Remote install loop via Admin API (great for automated AI testing)

If you have an admin account on a running server:

1. Login to get Bearer token (or use localStorage `token`):
   `POST /api/v1/auth/login` body `{"username":"<name or email>","password":"<password>"}` -> `data.access_token`. (If TOTP is enabled, complete `/api/v1/auth/login/totp` or use an existing admin session.)
2. Upload zip:
   `curl -H "Authorization: Bearer $TOKEN" -F "file=@my-skin.zip" https://SITE/api/v1/admin/skins/install`
3. Check install/validation errors: HTTP 400 body `message` contains exact manifest/zip reason. Response `data.items` lists installed skins with `compatible`, `routes`, `capabilities`.
4. Preview without affecting visitors (admin token or browser cookie):
   `GET https://SITE/gallery?preview_skin=my-skin` (sets preview cookie in browser; header `X-PicFast-Skin` shows which skin actually rendered).
5. Activate:
   `curl -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"skin":"my-skin"}' https://SITE/api/v1/admin/skins/active`
6. Roll back at any time:
   `curl -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"skin":"default"}' https://SITE/api/v1/admin/skins/active`
   Or visit `/admin/appearance` (never skinned) -> "恢复默认皮肤".

### Security model reminder (tell your user if they ask)

Skins are **fully trusted same-origin code** (like WordPress themes): they can read localStorage tokens and call any API as the logged-in user. `/settings`, `/admin` and `/login` remain official to provide a familiar, non-phishable security anchor, but that does NOT sandbox skin scripts. Skins never auto-update; every zip install/update is a manual admin action. `default` cannot be overwritten or deleted.
