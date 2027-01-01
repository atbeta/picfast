# PicFast 界面体系与皮肤系统设计（实施方案）

> 状态：**已实现**。本文档记录已拍板并落地的产品与架构方案。皮肤开发与安装指南见 `docs/skins.md`。

## 1. 背景与目标

原前端把所有页面装在 `/console` 一个壳里，产品面（用图）和管理面（管站）没有分开；匿名访客只有裸上传页或登录框；上传串行、复制链接要先开弹窗；主题系统经历过 6 套 token 预设压缩为单主题 + `custom_css` 的收缩（历史教训：同一套 React 界面换 N 套 token 维护成本极高）。

策略：

1. **默认皮肤正统而高级**（"纸与裱框"），是产品脸面、参考实现与最终兜底。
2. **艺术皮肤走独立页面 + 运行时 kit 的生态**：皮肤不是换 CSS token，而是独立的页面实现，复用服务器挂载的 `skin-kit` 处理上传、会话、接口、复制链接、亮暗与多语言。

边界：

- 皮肤是**站点级**决策，站长选一款，访客和成员看到同一款；不做一人一套。
- 划分标准是**体验页 vs 凭据/表单操作页**，不是"用户 vs 站长"。

## 2. 信息架构：四个区

| 区 | 谁能进 | 内容 | 皮肤化 |
|---|---|---|---|
| 公开区 | 所有人 | 匿名上传首页 `/`、官方登录/注册/找回密码/验证邮箱 | 仅 `/`（`home` 路由）可皮肤化 |
| 成员区（产品面） | 登录用户 | 图库、上传、相册、标签、图片详情页 | ✓ |
| 设置 `/settings/*` | 每个登录用户 | 账号与两步验证、API 令牌、Webhooks、接入 | ✗（官方壳） |
| 管理后台 `/admin/*` | 站长 | 概览、审核、全站图片、用户、分组、存储策略、站点、外观与皮肤、访问控制、审计、维护 | ✗（官方壳） |

规则：

1. 登录后落成员图库 `/gallery`（图库内可直接上传）。`/` 固定是公开首页（`home` 路由类型），未登录可匿名上传则展示上传页，未开匿名上传跳 `/login`；已登录访问 `/` 跳 `/gallery`。
2. **永不皮肤化的路径**：`/settings`、`/admin`、`/login`、`/register`、`/forgot-password`、`/reset-password`、`/verify-email`、`/setup`、所有 `/api/*`。设置壳使用官方稳定表单布局，但同步站名、Logo、亮暗、`accent_color` 视觉 hint，并提供醒目的"返回图库"链接（跳回 `/gallery`）；管理后台提供同样的返回入口。
3. 管理后台入口只在头像菜单出现一次；普通用户头像菜单只有"设置"和"退出"。

## 3. 路由结构与迁移

| 老 URL | 新 URL | 说明 |
|---|---|---|
| `/`（未登录） | `/` | 公开区首页（皮肤 `home` 路由） |
| `/console/upload` | `/gallery` 或 `/upload` | 图库首页为 `/gallery`，独立上传页 `/upload` |
| `/console/images` | `/gallery` | 图库 |
| `/console/albums` | `/albums` | 相册 |
| `/console/tags` | `/tags` | 标签 |
| `/console/account`、`api-tokens`、`webhooks`、`integrations`、`settings` | `/settings/account`、`api-tokens`、`webhooks[/:id]`、`integrations`、`account` | 设置壳 |
| `/console/admin/*` | `/admin/*`（含新增 `/admin/appearance` 外观与皮肤页） | 管理后台独立壳 |
| 新增图片详情页 | `/images/{key}` | 不用 `/i/:key`，避免与 `/i/{key}.{ext}` 原图路由冲突 |

- `/console/*` 老链接由后端做 **302 跳转**（不用 301，避免浏览器永久强缓存难以回收），前端路由再做兜底 `<Navigate replace>`。
- 后端硬编码跳转同步更新：OAuth 回调 `oauthRedirectBase` 改为 `/gallery`，绑定账号后跳转 `/settings/account`；`setup` 完成跳 `/admin`；登录/注册成功跳 `/gallery`（SPA 内跳转跨壳时用 `window.location` 整页跳转，确保加载正确入口 HTML）。

## 4. 皮肤系统

### 4.1 皮肤清单与路由枚举

一个皮肤 = 一个目录（或 zip 包），包含静态文件和 `skin.yaml`：

```yaml
id: stained
name: 染色
version: 0.2.0
author: somebody
homepage: https://...
min_skin_api: 1
max_skin_api: 1          # 可选；缺省视为 1
entry: index.html        # 可选，默认 index.html
routes: [home, gallery]  # 实现了哪些路由类型
preview: preview.jpg     # 可选
```

可皮肤化的固定路由枚举（v1）：`home`（`/`）、`gallery`（`/gallery`）、`upload`（`/upload`）、`albums`（`/albums`）、`tags`（`/tags`）、`image`（`/images/{key}`）。

皮肤 ID 规则：`^[a-z0-9][a-z0-9-]{0,63}$`。

### 4.2 存放位置与按路由分发 + 回落

- 内置默认皮肤 `default` 随前端构建产物发布在 `<webDir>/skins/default/`（Vite 多入口构建生成，自带 `skin.yaml`），永远存在、不可被 zip 覆盖、不可删除。
- 第三方皮肤放在 `server.skins_dir`（环境变量 `PICFAST_SERVER_SKINS_DIR`，默认 `data/skins`）下的子目录中；也可通过后台上传 zip 安装。
- 服务端拦截前端页面 **GET 与 HEAD** 请求中属于皮肤路由的路径：
  - 当前皮肤声明了该路由类型且 `min_skin_api <= 当前 skin API (1)`、`max_skin_api` 未超限 → 返回该皮肤 HTML 壳（挂载在 `/skins/<id>/` 提供其静态资源）；
  - 未声明或不兼容 → **回落默认皮肤对应路由**；
  - 默认皮肤目录也缺失时 → 回落官方 `index.html` SPA。**任何情况不白屏**。
- 皮肤 HTML 壳注入内容（由服务端统一完成）：
  - `<base href="/skins/<解析到的皮肤id>/">`（皮肤内部相对路径静态资源因此可用；页面间跳转一律用 `/gallery` 等根绝对路径）；
  - `<script>window.__PF_BOOT__ = ...</script>`（站名、Logo、公告、访客上限与 TTL、复制格式与模板、`theme_config`、locale、`skin_api` 版本等，随 HTML 一次到位，无二次请求闪烁）；
  - `<script src="/_skin-kit/v1.js"></script>`（在 `<head>` 注入，保证皮肤脚本执行时 `window.PicFastKit` 已就绪）；
  - `image` 路由额外注入 OG meta（`og:title`、`og:image`、`og:description`、`twitter:card`），供不执行 JS 的分享爬虫读取。**私有图片或非所有者请求只注入通用站点信息，绝不泄露私有图标题与直链**。
- 第三方皮肤静态资源缓存策略为 `no-cache`（配合 `http.FileServer` 的 ETag/Last-Modified 协商缓存），避免手动重装同名皮肤后浏览器跑旧 JS。禁止通过 URL 访问点文件与路径穿越。

### 4.3 CSP 约束

现有 CSP（`script-src 'self' 'unsafe-inline'`、`font-src 'self' data:`、`connect-src 'self'` 等）**不为皮肤放宽**。因此：

- 皮肤所有 JS/CSS/字体/图片依赖必须放在皮肤包内本地引用，不能引 `unpkg`/`jsdelivr` 外链脚本或 Google Fonts 外链字体；
- `skin-kit` 从同源 `/_skin-kit/v1.js` 加载，不受 CSP 影响；
- 皮肤只允许请求本站接口（`connect-src 'self'`）。

### 4.4 skin-kit v1（`window.PicFastKit`）

- `pf.boot`：站点配置快照（来自 `window.__PF_BOOT__`）。
- `pf.session(force?)` / `pf.refreshSession()`：返回当前登录用户或 `null`（自动处理 cookie / localStorage token；默认 3 秒缓存，`force=true` 强制刷新）。
- `pf.api(path, { method, params, body, headers })`：带 Bearer token / cookie 的 `/api/v1` 请求封装，返回响应 `data` 字段；401 时自动刷新 refresh token（含 cookie 刷新路径）并重试一次，并发 401 共享同一个刷新 Promise。
- `pf.images` / `pf.albums` / `pf.tags` / `pf.strategies`：基于 `pf.api` 的资源级薄封装，统一分页参数与错误格式，减少皮肤重复样板。
- `pf.upload(files, { strategyId, albumId, permission, expiresIn, concurrency = 3, retries = 1, onProgress, onFileDone, onFileError })`：
  - 并发队列（默认 3），逐文件进度（XHR `upload.onprogress`），失败可重试，支持 `handle.add(moreFiles)` 上传中途追加与 `handle.cancel(id?)` 取消全部或单条（`status: 'cancelled'`、`err.cancelled`）；
  - 登录成员走 `/api/v1/images`（含审核中间件），匿名访客走 `/api/v1/upload`；
  - 返回 thenable 任务句柄（既可 `await`，也可先拿句柄再 `.add()`）。
- `pf.link(image, format?)`：支持 `url` / `markdown` / `html` / `bbcode`，也接受含 `{url}`、`{name}` 占位符的自定义模板字符串；`format` 缺省读取 `localStorage['pf_copy_format']`（`pf.copy` 会记住上次格式），再缺省为 `'url'`。`pf.copy(image, format?)` 一步写剪贴板，`pf.copyText(text)` 复制任意文本。
- `pf.theme()` / `pf.setTheme(mode)` / `pf.onThemeChange(cb)`：读写 localStorage `theme`（与官方 next-themes 同键），未设置时回退 `boot.mode`，维护 `<html class="dark">`。
- `pf.locale()` / `pf.setLocale(lng)` / `pf.messages(dict)`：与官方 localStorage `language` 键一致；`pf.messages({'zh-CN': {...}, 'en-US': {...}})` 返回 `(key) => string` 翻译函数，皮肤作者可轻松做双语。
- `pf.logout()`：调用 `/auth/logout`、清理本地 token、跳回 `/`。

### 4.5 默认皮肤的双重身份

默认皮肤**必须用同一个 skin-kit** 处理上传、复制链接、会话与主题（吃自己的狗粮）。

但 kit 是**数据/能力层，不强制免构建、也不强制 vanilla JS**：默认皮肤用 React + TypeScript + Vite 编写，作为多入口之一编译为 `dist/skins/default/index.html` 标准皮肤产物，在页面运行时调用 `window.PicFastKit`。第三方作者则可以用纯 HTML + 一个 `<script src="/_skin-kit/v1.js"></script>` 写皮肤，也可用任意框架打包后放进 zip（依赖本地打包以符合 CSP）。

## 5. 默认皮肤的体验方向

- **设计语言：纸与裱框**。大留白、细发丝线、柔和投影、克制圆角、图片为主角。
- **匿名上传页（`home`）**：
  - 环境色：提取照片主色相，低强度染到纸面底色（`theme_config.ambient_color` 可关，默认开），暗色模式同样成立；
  - 模糊到清晰的上传预览即进度；
  - 传完单张大图 + 元信息 + URL/Markdown/HTML/BBCode 切换一步复制，未复制离开提醒；多图自动切列表，支持逐张复制和复制全部；
  - 超限/失败整页友好状态，上限从 `boot.guest_capacity_bytes` 和 `boot.guest_image_ttl` 读取，不写死。
- **成员图库（`gallery`，登录后首页）**：
  - 图库即上传：任意页面支持粘贴/拖拽上传，新图即时插入最前，逐文件进度（3 并发），失败可重试，上传中可追加；
  - 悬停一键复制（记住上次格式），多选可批量复制/批量删除；搜索、相册筛选；
  - 详情默认在侧边面板展示（大图为主、EXIF 默认折叠），也可打开独立 `/images/:key` 详情页（带 OG 分享卡片）。
- **上传页、相册、标签**：`upload` 走 `pf.upload`（带策略/相册/权限选择）；`albums`、`tags` 保持完整管理能力并融入同一皮肤壳。
- **外观设置**：`/admin/appearance` 提供皮肤选择、预览、zip 安装、卸载、恢复默认皮肤（救命开关），以及 `mode`、`accent_color`、`ambient_color` 和 `custom_css` 配置（`custom_css` 只注入官方界面与默认皮肤官方样式覆盖，不注入第三方皮肤——`custom_css` 注入逻辑只在官方壳执行，第三方皮肤壳不注入 `custom_css`）。

## 6. 信任与安全模型

- 皮肤是**完全信任的代码**：与 WordPress 主题同一模型，运行在同源下，可读取 localStorage token 并以当前用户身份调用 API。安装界面明确告知。
- "设置、登录认证、找回密码永不皮肤化"换来的是**界面防钓鱼的稳定锚点**（敏感操作界面长相固定可辨认），**不能**替代对恶意同源脚本的防护——文档和管理界面如实说明这一点。
- 缓解措施：
  - 只从站长显式安装（zip / 服务器目录），不自动更新，更新需人工重装；
  - zip 解压服务端强制校验：拒绝 `../` 路径穿越与绝对路径、拒绝软链接与非普通文件、限制文件数量与解压后总大小（防 zip bomb）、先解压到临时目录校验 `skin.yaml` 合法后再原子替换到目标皮肤目录（禁止覆盖 `default`）；
  - `default` 皮肤不可删除、不可被 zip 覆盖；`/admin`、`/settings` 永远由官方界面提供，管理员可随时一键恢复默认皮肤；另外支持管理员通过 `/?preview_skin=<id>` 预览未启用皮肤（预览态通过 30 分钟 HttpOnly cookie `pf_preview_skin` 跨页保持，`?preview_skin=` 清除，非管理员伪造无效）。

## 7. 外观配置去向

现有配置（以 `SiteConfig` 实际字段为准）：

| 配置 | 去向 |
|---|---|
| 站名 `app_name`、`favicon_url`、独立亮/暗 `logo_url` / `logo_dark_url`、`logo_alt`、`show_site_name`、站点描述、结构化 `header_links` / `footer_links`、`copyright_text`、`footer_text_*`、`guest_upload_notice_*`、`show_login_link` | 通过 `pf.boot` 提供给皮肤；公共界面与默认皮肤统一品牌渲染，第三方皮肤使用 `pf.renderBrand()` / `pf.renderHeaderLinks()` / `pf.renderFooter()` 获得相同行为 |
| 复制格式偏好 | 存在 localStorage `pf_copy_format`，由 `pf.link` / `pf.copy` 默认读取（用户本地偏好，不写库） |
| 首页类型（开匿名上传则上传首页，否则跳登录） | 站点行为，默认 `home` 路由按 `allow_guest_upload` 决定 |
| `custom_css` | 注入官方界面与全部皮肤，并在皮肤自身样式之后生效 |
| `mode`（light/dark/system） | 作为未设置本地偏好用户的默认亮暗，服务端首屏内联防闪烁 |
| `accent_color` | 通过通用及皮肤常用 CSS 变量作用于官方界面和全部皮肤 |
| `ambient_color` | 默认皮肤 `home` 环境色开关 |
| `font_family` / `border_radius` / `content_width` / `density` / `motion` | 全局设计令牌，未设置时继承皮肤 |
| 皮肤 Manifest `settings` | 后台自动生成表单，按皮肤存入 `theme_config.skin_settings`，经 `pf.boot.settings` 提供 |
| `experience_config.home` | 多语言首页 Hero、公告与内容块，经 `pf.content` / `pf.renderHomeContent` 使用 |

## 8. 决策点结论

| # | 结论 |
|---|---|
| D1 登录后落点 | 图库 `/gallery` |
| D2 URL 迁移 | `/console/*` 迁至新 URL，后端 302 跳转，同步修改 OAuth/登录/setup 内硬编码跳转 |
| D3 登录/注册皮肤化 | v1 不做第三方 login/register 皮肤，登录认证页全部官方化 |
| D4 自定义 CSS 作用域 | 官方界面与全部皮肤统一注入，部署者最终覆盖 |
| D5 环境色染色 | 默认开，`theme_config.ambient_color` 可关 |
| D6 公开图库 | 缓做 |
| D7 后端配合项 | 随实施补齐品牌、结构化导航、设计令牌、皮肤设置、首页内容与展示配置，保持版本化校验和旧配置回退 |
| D8 第一款种子艺术皮肤 | B（染色）形态，作为纯 HTML/CSS/JS + kit 的独立官方皮肤包（`web/official-skins/tint`，按需安装、不预置），验证 kit 的上传/会话/接口/多语言能力而非纯前端取色 |

## 9. 实施分期

1. **Phase 0 — 修补**：`mode` 后端放行校验 + 前端访客兜底、服务端内联 `custom_css` 与初始 dark class 消除首屏闪烁、`accent_color` / `ambient_color` 字段、文档失链与失效变量说明清理。
2. **Phase 1 — 多入口三区壳与默认体验**：Vite 双入口（官方壳 `index.html` 与默认皮肤壳 `skins/default/index.html`），官方壳内拆 `SettingsLayout`（`/settings/*`）与 `AdminLayout`（`/admin/*`）和独立认证页；默认皮肤壳实现纸与裱框风格的 `home`/`gallery`/`upload`/`image` 并接入 `albums`/`tags`；路由 302 迁移与 OAuth/登录跳转更新。默认皮肤直接通过 kit loader 调 `PicFastKit`，kit 脚本随后端就绪即可工作。
3. **Phase 2 — 皮肤运行时**：Go 皮肤注册/兼容协商/目录扫描/静态资源服务/HTML 壳注入（base/boot/kit/OG）/路由分发与逐级回落、`/_skin-kit/v1.js`、后台 `/admin/skins` 管理接口（列表、启用、预览、zip 安装、删除）、后台 `/admin/appearance` 页面。
4. **Phase 3 — 种子与生态**：官方可选皮肤包（含染色 `tint` 等，放在 `web/official-skins/`，构建成 zip 提供下载/快速安装、不预置），皮肤开发文档（`docs/skins.md`，含 CSP/安全/打包/dev 说明）与 i18n 中英双语同步。
