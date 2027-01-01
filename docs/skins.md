# PicFast 皮肤系统指南（皮肤作者 & 站长）

PicFast 的“皮肤”是**整页级独立实现**，不是换几组 CSS 变量。皮肤是一个静态目录（或打包后的 zip），声明自己实现了哪些页面路由；服务端按路由分发到当前皮肤，未实现或不兼容的路由自动**回落默认皮肤**。

## 1. 皮肤化范围与路由映射

| 路由类型 | URL | 说明 |
|---|---|---|
| `home` | `/` | 公开区首页。默认皮肤：未登录按站点配置展示匿名上传或跳登录，已登录跳 `/gallery` |
| `gallery` | `/gallery` | 成员图库（登录后落地页；HTML 对匿名也返回，**皮肤的 JS 需自行检查 `pf.session()` 并引导未登录用户去 `/login?next=/gallery`**） |
| `upload` | `/upload` | 成员独立上传页（同样建议检查 `pf.session()`） |
| `albums` | `/albums` | 成员相册页 |
| `tags` | `/tags` | 成员标签页 |
| `image` | `/images/{key}` | 图片详情/分享页。服务端会往 `<head>` 注入 OG meta（仅对有权限查看者包含图片缩略图/直链） |

**永不皮肤化的页面**（始终由官方 React 界面提供）：

- `/settings/*`（个人设置、改密码、两步验证、API 令牌、Webhooks）
- `/admin/*`（站长后台）
- `/login`、`/register`、`/forgot-password`、`/reset-password`、`/verify-email`、`/setup`（认证与初始安装流程）
- `/api/*`、`/i/*`、`/t/*`、`/assets/*`、`/skins/*`、`/_skin-kit/*`、`/openapi.yaml`、`/docs` 等接口与资源路径

`/` 固定映射 `home` 路由，不在服务端按登录态换 route type。第三方皮肤只做了 `home` 也可以上架：用户点进 `/gallery` 时自动看到默认皮肤图库。这是有意用“部分体验不连贯”换取生态门槛降低。

旧链接 `/console/*` 由服务端以 **302** 跳转到上表新 URL。

## 2. 目录结构与 `skin.yaml`

```
my-skin/
├── skin.yaml
├── index.html
├── style.css
├── app.js
└── preview.jpg      # 可选预览图（声明了 preview 字段则文件必须存在）
```

```yaml
id: my-skin            # 必填：^[a-z0-9][a-z0-9-]{0,63}$；default 是保留内置 ID；放入 skins_dir 时目录名必须与 id 一致
name: 我的皮肤          # 显示名称（缺省为 id）
description: ...       # 可选
version: 0.1.0         # 版本号（用于判断官方包/zip 是否有更新）
author: you
homepage: https://...  # 可选
min_skin_api: 1        # 可选，默认 1；必须与服务器 skin API 兼容
max_skin_api: 1        # 可选；缺省不低于 min_skin_api（min≤当前版本时取当前版本，min 更高时取 min，使其判定为“版本不兼容”而不是格式错误）
entry: index.html      # 可选，默认 index.html；只能是皮肤目录下的单个 .html 文件名（不含 /）
capabilities:          # 可选，写能力声明标签（向站长展示该皮肤脚本涉及哪些写能力）：guest-upload / member-upload / library-write
  - guest-upload
  - member-upload
  - library-write
routes: [home, gallery] # 必填，至少一个；只能是上面的 6 个路由类型
preview: preview.jpg   # 可选，必须是皮肤目录下的单个文件名（.jpg/.jpeg/.png/.webp/.svg），且文件存在
settings:             # 可选，后台据此自动生成皮肤设置表单
  - key: show_hero
    label: Show hero
    type: boolean
    default: true
  - key: layout
    label: Gallery layout
    type: select
    default: grid
    options: [{value: grid, label: Grid}, {value: list, label: List}]
```

支持 `text`、`textarea`、`boolean`、`color`、`select`、`number`；可声明 `default`、`required`、`placeholder`、`options`、`min`、`max`。保存接口会按当前皮肤 Schema 重新校验，未知字段拒绝；皮肤通过 `pf.boot.settings` 读取解析后的配置和默认值。

**兼容旧版 Kit v1**　旧版服务会拒绝包含 `settings` 的清单。需要兼容旧服务器的皮肤可将设置定义写入与 `skin.yaml` 同级的 `skin.settings.json`，文件内容为 JSON 数组，最大 64 KiB。示例见 [Pop 设置定义](../web/official-skins/pop/skin.settings.json)。两种方式只能选一种。旧版忽略独立文件，皮肤应在 `pf.boot.settings` 缺失时使用自身默认值。

调用 `pf.renderBrand`、`pf.renderHeaderLinks`、`pf.content` 和 `pf.renderHomeContent` 前请分别检查方法是否存在。旧版保留站名、基础导航和皮肤自带首页文案。可参考 [Starter](../internal/skin/starter/app.js)。

- `skin.yaml` 采用**严格字段校验**（`additionalProperties: false` + Go `KnownFields`）：未知字段或字段名拼写错误（如写成 `route:`）会在安装/加载时直接报错并给出提示。
- `capabilities` 含义（仅作告知展示，不改变权限边界）：
  - `guest-upload`：支持匿名访客上传（`pf.upload` 未登录时走 `POST /api/v1/upload`）。
  - `member-upload`：支持登录成员上传（`POST /api/v1/images`）。
  - `library-write`：会删除或修改图片、相册或标签（如 `pf.images.remove/update/batchMove/batchRemove`、`pf.albums.*`、`pf.tags.*`）。
- 兼容协商：服务器当前 `skin_api = 1`。当 `min_skin_api <= 1 <= max_skin_api` 时皮肤可用，否则整站自动回落默认皮肤并在后台标记“版本不兼容”。
- **路由分发与单入口**：声明在 `routes` 里的多个路由默认使用同一个 `entry` HTML（例如 `index.html`）。服务端在每个请求里把 `pf.boot.route` 设为当前路由类型（`home`..`image`），皮肤在 JS 里 `switch (pf.boot.route)` 渲染对应页面即可。页面间推荐用普通 `<a href="/gallery">` 根绝对路径跳转，服务端会逐路由选择皮肤或回落默认皮肤。

### 机器可读契约（供工具与 AI 使用）

| 地址（线上同源可访问） | 仓库内路径 | 用途 |
|---|---|---|
| `/_skin-kit/skin.schema.json` | `internal/skin/schema/skin.schema.json` | `skin.yaml` 的 JSON Schema（Draft 2020-12） |
| `/_skin-kit/contract.json` | `internal/skin/contract/v1.json` | 当前 `skin_api`、6 个路由、capabilities、CSP 约束、`pf.boot` 字段说明、全部 kit 方法签名 |
| `/_skin-kit/SKILL.md` | `internal/skin/authoring/SKILL.md` | 给 AI 编码助手的完整皮肤创作技能说明（Agent Skills 标准 `SKILL.md` 格式） |
| `/_skin-kit/v1.js` | `internal/skin/kit/v1.js` | 运行时 `PicFastKit` 源码 |

`pf.boot` 的 Go 结构体单一来源在 `internal/skin/boot.go`，对应的 TypeScript `KitBoot` 类型由 `go run ./scripts/gen-skin-contract`（或 `make generate`）自动生成到 `web/skins/default/kit-boot.generated.ts`，`internal/skin/contract_test.go` 会校验生成产物新鲜度及 schema/contract/kit 三者一致性。

## 3. 安装、切换与救命开关

- **常驻内置的只有 `default`**：`default`（纸与裱框，正统高级）随前端构建产物位于 `<webDir>/skins/default/`，永远存在、不可删除、不可被 zip 覆盖，是所有皮肤的最终回落兜底。除此之外**没有任何预置的其他皮肤**。
- **官方包兼容下载接口**：精选主题源码仍在 `web/official-skins/`，构建时打包到 `<webDir>/official-skins/<id>.zip`。`GET /official-skins/<id>.zip` 与 `POST /api/v1/admin/skins/install-official` 保留给已有下载链接和自动化调用；后台不再设置重复的官方包卡片，统一通过下方主题站远程目录发现与安装。
- **后台 zip 安装**：站长进入 `/admin` → **外观与皮肤**（`/admin/appearance`）→ 选择 zip 上传。外观卡片可直接打开“预览首页”或“预览图库”新窗口（未启用皮肤通过 `?preview_skin=<id>` 预览，仅管理员有效）。
- **服务器目录安装**：把皮肤文件夹放到 `skins_dir`（默认 `./data/skins`，环境变量 `PICFAST_SERVER_SKINS_DIR` 可改）下，刷新后台页面即可看到。
- **预览未启用皮肤（支持跨页保持）**：管理员访问 `/?preview_skin=<id>`（或 `/gallery?preview_skin=<id>`）可以预览任意已安装皮肤而不影响访客。首次预览时服务端会写入一个 **30 分钟有效的 HttpOnly cookie（`pf_preview_skin`）**，之后点击皮肤内部的链接跳到 `/gallery`、`/images/...` 等页面仍保持预览；页面底部会出现浮条提示当前正在预览的皮肤，点击 **Exit preview**（或访问 `?preview_skin=`）即可清除预览 cookie 回到正式皮肤。非管理员即使手动伪造该 cookie 或参数也会被服务端忽略。预览页 `pf.boot.preview` 为 `true`。
- **重建后保留皮肤**：请持久化 `skins_dir`（容器内为 `/app/data/skins`）。启动时服务不会自动安装皮肤。若当前皮肤缺失或不兼容，站点会临时使用默认皮肤并保留原配置。管理员可以在「外观与皮肤」中手动安装兼容版本。
- **恢复默认（救命开关）**：`/admin/appearance` 点击“恢复默认皮肤”，或直接访问始终官方渲染的 `/admin/appearance`。即使第三方皮肤出问题，后台与设置页也永远可达。卸载正在使用的皮肤会自动切回 `default`。
- **官方与第三方同等待遇**：精选主题一旦通过远程目录或 zip 安装进入 `skins_dir`，`builtin` 为 `false`，与第三方皮肤一样可卸载、可被后续上传的 zip 覆盖更新；卸载正在使用的皮肤会自动切回 `default`，需要时可从主题站目录重新安装。

### 主题站远程目录与本地安装

- 默认注册表为 `https://themes.picfast.dev/registry.json`，后台可直接浏览、搜索、筛选并安装远程主题。可通过 `PICFAST_THEME_REGISTRY_URL` 替换源，通过 `PICFAST_THEME_REGISTRY_HOSTS` 声明允许的下载主机（逗号分隔）。
- 远程安装由服务端下载 zip，校验注册表中的 SHA256，再执行与本地 zip 相同的结构与 CSP 审计；更新始终由管理员手动确认。
- 同名版本采用语义化版本比较，较旧的包不会提示更新。默认主题站版本落后时，卡片可直接安装兼容的较新随附包，详情仍显示远程包及其 SHA256。自定义注册表不切换安装来源。
- 注册表默认缓存 5 分钟，可手动刷新。源站不可用时使用最近缓存，并标记离线缓存；已安装皮肤和本地安装不受影响。
- **本地 zip 上传与 `skins_dir` 目录安装始终保留**，不依赖主题站。生产环境的远程注册表和下载仅允许 HTTPS；回环地址仅用于本地测试 fixture。

### zip 安全限制（服务端强制）

- 拒绝任何带 `../`、绝对路径、反斜杠路径、点文件（`.xxx`）或符号链接的条目；
- 文件总数 ≤ 500，解压后总大小 ≤ 100 MB，单文件 ≤ 50 MB，单文件上传 zip ≤ 120 MB；
- 支持 zip 根目录直接放 `skin.yaml`，或外层只套一层文件夹；
- 先解压到临时目录校验通过后再原子替换目标目录；同名 `default` 会被直接拒绝。

## 4. 服务端为皮肤注入了什么

皮肤 HTML 在返回浏览器前，服务端会统一重写站点标题，并注入站点 description、canonical、OG/Twitter 元信息及 favicon；图片详情页使用图片自己的标题和大图分享元信息。除此之外，还会在 `<head>` 内注入：

1. `<base href="/skins/<皮肤id>/">`  
   - 因此皮肤里的相对路径资源 `<link rel="stylesheet" href="style.css">`、`<script src="app.js">` 会自动指向 `/skins/<id>/style.css` 等。
   - **不要在自己的 HTML 里再写 `<base>` 标签**（后写的 `<base>` 会覆盖服务端注入的标签，导致相对资源 404；体检脚本会将其判为错误）。
   - 页面跳转链接请**始终写根绝对路径**（如 `<a href="/gallery">`），不要写 `./gallery`（`<base>` 会把它解析到 `/skins/<id>/gallery`）。皮肤构建工具若配置 `base`，请使用 `./` 相对路径（Vite 配置 `base: './'`），**不要引用根路径 `/assets/...`**——`/assets/` 是官方 SPA 的构建产物目录，不属于第三方皮肤目录。
2. `window.__PF_BOOT__`（`pf.boot` 的数据源）：站名、独立亮暗 Logo、描述、结构化页头/页脚链接、版权文案、旧页脚回退字段、访客上传开关与大小/保存期限制、允许注册与 OAuth 提供方、皮肤专属 `settings`、本地化首页 `home`、亮暗 `mode`、`accent_color`、`ambient_color`、`skin_api`、当前路由 `route`、浏览器语言 `locale`、`preview` 预览态等。随 HTML 一次返回，**没有额外配置请求导致的闪烁**。
3. `<script src="/_skin-kit/v1.js"></script>`：在皮肤自己的脚本执行前就加载好 `window.PicFastKit`。**皮肤作者无需也不要重复写这个 script 标签**（重复执行会重置 kit 内部缓存与事件订阅）。

对于官方界面和**所有皮肤**，服务端都会内联初始 dark class 脚本、`theme_config.custom_css` 与 `accent_color`。主题样式在 `</head>` 前、皮肤自身样式之后注入，保证部署者可以最终覆盖；强调色同时映射到 `--primary`、`--ring`、`--accent`、`--gold`、`--pink` 和 `--accent-soft`。皮肤仍可通过 `pf.boot.accent_color` 实现自己的扩展规则。

图片详情页 OG 分享图默认使用站点缩略图 `/t/<md5>.png`（svg/ico 除外），避免外链爬虫抓取几十 MB 原图导致超时。非公开且非所有者访问只注入站点级 OG，并带 `noindex, noimageindex`。

皮肤静态资源通过 `/skins/<id>/...` 提供，缓存策略为 `Cache-Control: no-cache`（配合 `If-Modified-Since` 协商），手动重装同名皮肤后用户刷新即可拿到新文件。点文件和 `skin.yaml` 不允许通过 HTTP 读取。

## 5. CSP 约束（必须遵守）

站点全局 CSP 不会因皮肤放宽：

```
default-src 'self'; script-src 'self' 'unsafe-inline'; script-src-attr 'none';
style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http:;
font-src 'self' data:; connect-src 'self' ...; object-src 'none'; frame-ancestors 'none'
```

因此皮肤作者：

- **不能**从 `unpkg.com` / `cdn.jsdelivr.net` 引 Vue、React 等脚本——所有第三方库必须下载/打包进皮肤目录本地引用；
- **不能**引 Google Fonts 等外链字体或外链 CSS——字体与 CSS 文件放进皮肤目录本地引入；
- **不能**写 HTML 内联事件属性（如 `<button onclick="...">`，会被 `script-src-attr 'none'` 拦截）——改用 JS 的 `addEventListener('click', fn)` 或给 DOM 元素赋值属性 `btn.onclick = fn`（后两者符合 CSP）；
- **不能**请求外部第三方 API（`connect-src 'self'`），只能调用本站接口（用 `pf.api`）。

免构建方案（纯 HTML + CSS + 原生 ES2020 JS）天然满足上述约束。

## 6. `window.PicFastKit` API 参考（v1）

脚本地址：`/_skin-kit/v1.js`，版本与服务器绑定，无框架依赖。所有接口封装都使用同源 cookie 与 localStorage `token`/`refresh_token`，并在 401 时共享同一个刷新 Promise 自动重试。TypeScript 完整接口声明见 `web/skins/default/kit-types.ts`（其中 `KitBoot` 来自自动生成的 `kit-boot.generated.ts`）。

### 站点信息
- `pf.boot`：上述站点配置对象（`KitBoot`）。
- `pf.version`：当前为 `1`。

### 会话与接口
- `pf.session(force?)`：当前登录用户信息（`/users/me`），未登录或失效返回 `null`。默认结果做 3 秒短缓存；传 `force=true` 或调用 `pf.refreshSession()` 强制刷新缓存。
- `pf.api(path, { method = 'GET', params, body, headers } = {})`：
  - `path` 如 `'/images'`（自动拼成 `/api/v1/images`）；`params` 会自动拼 query（跳过 `undefined`/`null`/`''`）；
  - `body` 是普通对象时自动 JSON 序列化并设置 `Content-Type`，`FormData` 原样发送；
  - 返回服务端统一响应体里的 `data` 字段（分页接口返回 `{ items, total, page, size, total_pages }`，分页查询参数名为 `page` 与 **`page_size`**，默认 20，最大 100）；
  - 失败抛出 `Error`（带 `.status` HTTP 状态码与 `.body` 原始响应）。
- `pf.logout()`：登出、清理本地 token 与会话缓存并跳回 `/`。

### 常用资源封装（减少皮肤样板代码）

以下封装都是 `pf.api` 的薄封装，错误格式一致（`.status`、`.body`）。管理员鉴权接口不在其内。

- 图片 `pf.images`：
  - `list({ page, page_size, album_id, keyword, extension, permission, tag_ids, date_from, date_to })` -> `{ items, total, page, size, total_pages }`；`permission` 传 `1`（仅公开）或 `0`（仅私有）筛选可见性；`tag_ids` 可传数字数组（自动拼成逗号分隔）或字符串。列表项含顶层 `url`、`thumbnail_url` 与 `links`。
  - `get(key)` -> `GET /images/{key}`：返回 `ImageResponse`（链接在 `img.links.url`、`img.links.thumbnail_url`，**没有顶层 `url` 字段**）；他人私有图返回 404。
  - `publicGet(key)` -> `GET /public/images/{key}`：未登录也可读取公开图。详情页兼容写法：`pf.images.get(key).catch(() => pf.images.publicGet(key))`。
  - `update(key, { permission, album_id })` -> `PATCH /images/{key}`（`permission` 1 公开 / 0 私有；省略 `album_id` 保持不变，传 `album_id: null` 移出相册，传正整数 `album_id` 移入本人拥有的相册——非本人相册会返回 400）。
  - `remove(key)` -> `DELETE /images/{key}`（仅所有者）。
  - `batchMove(keys: string[], albumId: number | null)` -> `POST /images/batch-move`。一次传入 1 到 200 个图片 key，传 `null` 表示移出相册。图片和目标相册都必须属于当前用户。任一项失败时整批回滚。返回的 `moved` 和 `unchanged` 按去重后的图片统计。
  - `batchRemove(keys: string[])` -> `POST /images/batch-delete`（请求体 `{ keys }`，1..200 个 key，仅所有者）。
- 相册 `pf.albums`：`list({ page, page_size })`（分页）、`create({ name, intro? })`、`update(id, { name?, intro? })`（PUT）、`remove(id)`。相册项 `{ id, name, intro, image_num, created_at }`。
- 标签 `pf.tags`：`list()`（**返回普通数组 `Tag[]`，不是分页对象**，元素 `{ id, name, type, ... }`）、`create({ name, type? })`、`forImage(imageId)`、`addToImage(imageId, tagId)`、`removeFromImage(imageId, tagId)`。用户侧没有标签重命名/删除接口。
- 存储策略 `pf.strategies`：`list()` -> `GET /api/v1/strategies`（当前成员可用上传策略，返回 `[{ id, name, strategy_type }]`）。

### 图库状态

Kit v1 的可选模块 `pf.gallery` 不依赖前端框架。兼容较早版本时请先检测 `pf.gallery` 是否存在。官方独立皮肤通过 `cd web && pnpm sync:menus` 同步同一份分页代码，仍可在旧版 Kit 上运行。

- 每个图库只创建一次 `const load = pf.gallery.createLoader(48)`。调用 `await load(filters, page)` 得到 `{ data, page, pages, scope }`。筛选变更回到第一页。删除后当前页超出范围会重新加载最后一页。被后续请求取代的响应或错误返回 `null`，调用方应跳过渲染。当前请求失败时可以用原参数重试。
- 已有请求缓存时，`pf.gallery.query(filters, pageSize, page)` 返回请求参数 `params`、筛选和每页数量对应的 `filterKey`、包含页码的 `scope`。用 `scope` 限定当前页选择，用 `pf.gallery.pageCount(data, pageSize)` 计算总页数。每页数量范围为 1 到 100，默认 20。
- `pf.gallery.onChange(callback)` 监听当前文档内的 `upload`、`update`、`remove`、`batchMove`、`batchRemove`。每批上传结束且至少成功一张时通知一次。更新和删除需要调用 `pf.images` 对应的方法，直接调用 `pf.api` 不触发通知。销毁视图时调用返回的取消订阅函数。

### 上传
`pf.upload(files, options): handle` — `files` 支持 `File[]`、`FileList` 或单个 `File`。

`options`：
- `concurrency`：默认 `3`（范围 1..10）；
- `retries`：默认 `1`（仅对网络错误、401 和 429/5xx 重试，400 参数/超限错误直接失败）；
- `strategyId`、`albumId`、`permission`：成员上传可选的存储策略 ID、相册 ID、权限（1 公开 / 0 私有）；
- `expiresIn`：可选保存期，如 `'24h'`；
- `onProgress(item, percent)`：`item` 含 `{ id, file, name, size, progress, status }`（status 为 `'pending' | 'uploading' | 'done' | 'error' | 'cancelled'`）；
- `onFileDone(result, item)`、`onFileError(err, item)`。

行为：
- 自动检测当前登录态：登录成员走 `POST /api/v1/images`（带审核与策略/相册逻辑），匿名访客走 `POST /api/v1/upload`；
- `handle.add(moreFiles)`：上传进行中追加文件；
- `handle.cancel()`：取消所有尚未完成的条目（pending 直接标记取消，uploading 中止底层 XHR）；`handle.cancel(itemId)`：只取消指定 id 的条目；
  - 被取消的条目不重试、不进入 `results`，状态变为 `'cancelled'`；其中已在传输中的条目会回调 `onFileError`，此时 **`err.cancelled === true`**（皮肤应据此跳过错误提示，pending 阶段取消的条目不会触发 `onFileError`）；
- `handle.items`：全部条目状态；`handle.results`：已成功结果列表；`await handle.done` 或 `await handle` 在队列清空（含取消收敛）后返回成功结果数组；队列结束后读取 `done` 会立即 resolve。

### 复制链接
- `pf.link(image, format?)`：`image` 可以是带 `links` 的上传/列表对象，或直接是 URL 字符串。`format` 支持 `'url' | 'markdown' | 'html' | 'bbcode'`，或自定义模板字符串（如 `'![]({url}) <!-- {name} -->'`）。不传 `format` 时默认使用上次复制格式（`localStorage['pf_copy_format']`）或 `'url'`。
- `pf.copy(image, format?)`：复制到剪贴板并记住该格式。
- `pf.copyText(text)`：复制任意文本（如批量拼接链接）。
- `pf.content(key)`：读取首页本地化字段，按当前语言、语言前缀、en-US、zh-CN、default 顺序回退。
- `pf.renderHomeContent(container, { showHero? }?)`：安全渲染公告、本地化 Hero 与内容块；`showHero:false` 只渲染公告和内容块。
- `pf.renderBrand(container, { showLogo?, showName?, uppercase?, gap?, logoHeight?, maxLogoWidth?, imageClass?, nameClass? }?)`：把后台配置的品牌 LOGO 与站名安全渲染到容器，全部通过 DOM 节点与 `textContent` 创建。暗色模式优先 `logo_dark_url`，之后依次回退 `logo_url`、`favicon_url`、内置图标；遵守 `show_site_name`，主题切换时自动重绘。官方 8 套皮肤和 Starter 均已接入。
- `pf.renderHeaderLinks(container, { linkClass? }?)`：把 `header_links` 以安全 `<a>` 节点追加到皮肤导航。只移除自己上次管理的节点，不清空皮肤核心路由；支持根相对路径与 http/https 外链。官方 8 套皮肤和 Starter 已接入。
- `pf.renderFooter(container, { showDescription? }?)`：把后台配置的站点页脚安全渲染到容器里（全部用 `textContent` 写入，不拼 HTML）：优先渲染结构化 `footer_links`，没有则回退到两组旧页脚字段，另可显示 `copyright_text`、可选 `site_description`（传 `showDescription: false` 关闭），以及 `show_powered_by` 为 `true` 时的 `Powered by PicFast <版本号>`（内部请求公开接口 `/api/v1/version` 获取版本号与 `github_url`）。建议每款皮肤都在底部放一个容器调用它，保证站点的页脚配置在所有皮肤下都能展示。默认皮肤和官方 8 套包已全部接入；官方 React 页面（`/settings`、`/admin`、`/login` 等）也会挂载原有的 `SiteFooter` 组件。
- `pf.cachedSession()`：同步返回当前标签页上一次 `pf.session()` 权威结果写入 `sessionStorage` 的会话提示（与当前 access token 绑定）。已登录返回用户对象，已知游客返回 `null`，完全未知返回 `undefined`。**只用于顶栏首屏绘制避免「登录」按钮闪烁，绝不能用于权限判断或路由守卫**——权威状态仍必须用 `pf.session()` 确认。配合 `sessionReady` 状态：提示未知（`undefined`）时渲染占位骨架而非登录按钮，等 `pf.session()` resolve 后再更新。
- `pf.localURL(url)` / `pf.imageSrc(image)` / `pf.thumbSrc(image)`：返回适合**页面内 `<img src>` 或 canvas 取色**的同源展示地址（把 `/i/`、`/t/` 绝对地址转成同源相对路径，保留 `blob:`/`data:` 与外部对象存储地址不变）。**页面内显示图片请一律用 `pf.imageSrc`/`pf.thumbSrc`，不要直接把 `links.url`/`thumbnail_url` 塞给 `<img src>`**——当站点配置的 `base_url` 与访问域名不一致时，外链会打到另一台机器返回 404 `text/plain` 并触发浏览器 ORB 拦截导致全站裂图；分享/复制链接仍用 `pf.link()`。

### 亮暗与多语言
- `pf.theme()`：当前实际生效的 `'light' | 'dark'`（皮肤 CSS 用 `html.dark` 选择器适配暗色）。
- `pf.themePreference()`：用户偏好 `'light' | 'dark' | 'system'`（localStorage `theme` 未设置时取 `boot.mode`）。
- `pf.setTheme(mode)`：写入与官方相同的 localStorage `theme` 键并立即更新 `<html class="dark">`。
- `pf.onThemeChange(cb)`：订阅变化，返回取消订阅函数。
- `pf.locale()`：当前语言，优先级 `localStorage['language']` → `pf.boot.locale`（服务端按 Accept-Language 推断）→ `navigator.language`。
- `pf.setLocale(lng)`：切换语言（如 `'zh-CN'`、`'en-US'`）并触发 `pf.onLocaleChange`。
- `pf.messages({ 'zh-CN': {...}, 'en-US': {...} })`：返回 `t(key, fallback)` 函数，自动匹配精确语言 → 语言前缀 → `en-US` → `zh-CN`。

## 7. 信任与安全模型（如实告知）

皮肤是**站长主动安装的完全信任代码**，运行在站点同源下：

- 可以读取 localStorage 中的 token、Cookie 会话可访问的接口，能以当前用户身份调用本站 API；
- `/settings`、`/admin` 和登录认证页不皮肤化，换来的是**敏感操作界面长相固定、用户可辨认的防钓鱼锚点**，不能阻止恶意同源脚本直接调接口。

因此：皮肤不自动更新、不从远程 URL 静默拉代码；每次安装/升级 zip 都必须站长手动确认；安装页明确展示上述警告。

设计定位建议另见 [docs/skin-design-guide.md](skin-design-guide.md)。

## 8. AI 友好创作工具链与自验闭环

考虑到大多数新皮肤会由创作者借助 AI 编码助手完成，仓库与二进制内置了完整的「生成契约 → 本地体检 → 打包 → 安装/预览」工具链：

### 8.1 给 AI 的资料入口

- 首选：把 `internal/skin/authoring/SKILL.md`（线上即 `https://<站点>/_skin-kit/SKILL.md`）作为技能文件交给 AI 助手。它是自包含的 Agent Skills 格式说明，包含全部硬约束、`pf.boot`/`PicFastKit` 签名、真实接口参数与返回差异（例如 `images.get` 的 `links.url` vs `images.list` 的顶层 `url`）以及安装/预览 API 流程。
- 配合线上 `/_skin-kit/contract.json` 与 `/_skin-kit/skin.schema.json`，AI 无需猜测字段名或后端接口结构。

### 8.2 本地校验与打包命令

**方式一：PicFast 二进制（权威校验器）**

```sh
picfast skin init my-skin --id my-skin        # 从内置 starter 模板生成完整 6 路由皮肤（参数位置不限，--id 可省，默认取目录名）
picfast skin validate ./my-skin --json        # 输出结构化 JSON 报告；无 error 时退出码为 0，有 error 为 1，用法错误为 2
picfast skin pack ./my-skin -o my-skin.zip    # 先跑完整体检，有 error 拒绝打包；自动排除 .DS_Store/.git 等点文件，输出确定性 zip
```

**方式二：Node 零依赖脚本（无需安装 PicFast 或 Go 环境，Node ≥ 18）**

```sh
node scripts/skin-tool.mjs validate ./my-skin [--json]
node scripts/skin-tool.mjs pack ./my-skin -o my-skin.zip
```

本地体检（`internal/skin.AuditDir` / `skin-tool.mjs`）除校验 `skin.yaml`、entry/preview 文件存在、大小与数量限制外，还会直接指出 AI 写皮肤最容易踩的运行时坑，并附修复建议：

- 外链 `<script src="http...">`、外链样式表、CSS `@import` 外链、外链字体文件（error）；
- HTML 内联事件属性如 `onclick="..."`（error，CSP 会拦截）；
- 自己写了 `<base>` 标签覆盖服务端 `<base>`（error）；
- 第三方皮肤引用根路径 `/assets/...`（error，属官方壳资源目录）；
- 重复引入 `/_skin-kit/v1.js`、`<a href="./...">` 相对页面跳转、跨域 `fetch`/XHR（warning）。

### 8.3 浏览器端到端冒烟脚本（Playwright）

仓库提供 `scripts/e2e-skins.mjs`（零侵入依赖，不写入 `web/package.json`），针对真实运行中的 PicFast 服务做浏览器级广泛验证：UI 初始化/登录、首次设置品牌向导、独立亮暗 LOGO 上传与站点品牌保存、结构化页头/页脚链接与版权、皮肤 Schema 自动设置、设计令牌、本地化首页内容与内容块、品牌预设导出和导入、每套皮肤的标题/favicon/亮暗 LOGO/自定义导航/全局强调色与自定义 CSS、官方包一键安装、第三方 zip 上传/卡片启用/恢复默认、全部皮肤 × 6 路由分发与迷你部分路由皮肤的回落兜底、`/admin`、`/settings`、`/login` 永不皮肤化、缩略图与原图真实加载（`naturalWidth`）、JS 异常与静态资源 404 零检出、kit 资源封装、上传取消队列、`?preview_skin=` 跨页保持与退出、`/login?next=` 回跳与外域拒绝、游客真实上传与复制链接 UI，并自动保存各皮肤截图。

运行方式：

```sh
# 1. 准备一个干净测试库并启动已构建前端的 PicFast（开启匿名上传可覆盖游客上传链路）
#    数据库连接、端口、skins_dir 建议全部指向独立测试实例，勿对生产库运行（脚本会切换当前皮肤）。

# 2. 准备 playwright-core（可在任意临时目录安装，例如 npm i --prefix /tmp/pw playwright-core）

# 3. 运行脚本
BASE_URL=http://127.0.0.1:18080 \
CHROME_PATH=/path/to/chromium \
PLAYWRIGHT_CORE_DIR=/tmp/pw/node_modules/playwright-core \
node scripts/e2e-skins.mjs
```

可选环境变量：`E2E_ADMIN_EMAIL`（默认 `admin@e2e.local`）、`E2E_ADMIN_PASSWORD`（默认 `E2eAdminPass123!`）、`E2E_SHOTS_DIR`（默认系统临时目录 `picfast-e2e-shots`，不在仓库内产生未跟踪文件）。注意：脚本会在一分钟内做约 4 次真实表单登录，若同实例刚频繁手动/脚本登录可能遇到登录限流（HTTP 429），稍等片刻或重启测试实例即可。脚本幂等：若数据库已完成初始化且管理员账号密码匹配，会自动跳过 `/setup` 步骤直接登录测试。

### 8.4 自动化安装测试循环（AI 可通过接口自验）

有站长账号后，AI 可以直接调用接口完成测试安装，无需手点后台：

1. `POST /api/v1/auth/login` 获取管理员 `data.access_token`（若开启 2FA 需先完成 `/auth/login/totp`，或直接使用已有会话）。
2. `POST /api/v1/admin/skins/install`（`multipart/form-data`，字段名 `file`）上传 zip。安装失败时 HTTP 400 `message` 会给出具体原因（如未知字段名、zip 超限、预览图缺失等）。
3. 不启用直接预览：浏览器带管理员登录 cookie 访问 `/<path>?preview_skin=<id>`；用 `curl` 检查 HTML 响应头 `X-PicFast-Skin` 与 `X-PicFast-Skin-Fallback` 即可确认实际分发到的皮肤。
4. 启用：`PUT /api/v1/admin/skins/active` body `{"skin":"<id>"}`；回滚：`PUT /api/v1/admin/skins/active` body `{"skin":"default"}`。

## 9. 开发工作流与参考实现

1. **Starter 参考模板（推荐起点）**：`internal/skin/starter/`（通过 `picfast skin init` 释放）。纯 HTML/CSS/JS 免构建实现全部 6 个路由，演示了安全的 `el()` DOM 构建器（不用 `innerHTML`、不用内联 `onclick`）、中英双语 `pf.messages`、`pf.upload` 进度与取消、图片搜索/分页/复制/删除、相册与标签管理、`pf.strategies.list` 等标准模式。
2. **默认皮肤参考实现**：源码在 `web/skins/default/`（React + Vite 多入口构建，运行数据层同样调用 `window.PicFastKit` 的能力，证明 kit 能承载复杂界面）。`third-party` 若要使用 React/Vite 构建自己的皮肤，记得把 Vite `base` 设为 `'./'`，并保证 `skin.yaml`、构建后的 HTML/JS/CSS 与 preview 图位于同一目录树根层级。
3. **精选主题源码**：仓库 `web/official-skins/` 提供 `pop`、`muse`、`lumen`、`tint`、`editorial`、`pixel`、`bureau`、`mono` 八套纯 HTML/CSS/JS 主题，构建时由 `web/scripts/pack-official-skins.mjs` 打包到 `dist/official-skins/`，并同步发布到主题站。八套主题均完整实现全部 6 个皮肤路由，后台统一从主题站远程目录安装；本地开发与自动化仍可直接使用 zip。部分路由自动回落机制本身仍然支持任意第三方部分路由皮肤，并由 `scripts/e2e-skins.mjs` 的迷你单路由皮肤测试覆盖。
   - 本地单独打包测试 zip（zip 根目录直接放 `skin.yaml`）：
     ```sh
     cd web/official-skins/tint && zip -r /tmp/tint-skin.zip . && cd -
     ```
   - 然后在 `/admin/appearance` 上传该 zip 并启用或预览。
4. **快速迭代**：开发时将皮肤文件夹软链或复制到 `PICFAST_SERVER_SKINS_DIR` 下的目录，修改后直接刷新浏览器页面即可（HTML 壳 `no-store`，静态资源 `no-cache`）。
