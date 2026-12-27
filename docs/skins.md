# PicFast 皮肤系统指南（皮肤作者 & 站长）

PicFast 的“皮肤”是**整页级独立实现**，不是换几组 CSS 变量。皮肤是一个静态目录（或打包后的 zip），声明自己实现了哪些页面路由；服务端按路由分发到当前皮肤，未实现或不兼容的路由自动**回落默认皮肤**。

## 1. 皮肤化范围与路由映射

| 路由类型 | URL | 说明 |
|---|---|---|
| `home` | `/` | 公开区首页。默认皮肤：未登录按站点配置展示匿名上传或跳登录，已登录跳 `/gallery` |
| `gallery` | `/gallery` | 成员图库（登录后落地页，未登录由皮肤或接口引导去登录） |
| `upload` | `/upload` | 成员独立上传页 |
| `albums` | `/albums` | 成员相册页 |
| `tags` | `/tags` | 成员标签页 |
| `image` | `/images/{key}` | 图片详情/分享页。服务端会往 `<head>` 注入 OG meta（仅对有权限查看者包含图片直链） |

**永不皮肤化的页面**（始终由官方 React 界面提供）：

- `/settings/*`（个人设置、改密码、两步验证、API 令牌、Webhooks）
- `/admin/*`（站长后台）
- `/login`、`/register`、`/forgot-password`、`/reset-password`、`/verify-email`、`/setup`（认证与初始安装流程）
- `/api/*`、`/i/*`、`/t/*`、`/openapi.yaml`、`/docs` 等接口与资源路径

`/` 固定映射 `home` 路由，不在服务端按登录态换 route type。第三方皮肤只做了 `home` 也可以上架：用户点进 `/gallery` 时自动看到默认皮肤图库。这是有意用“部分体验不连贯”换取生态门槛降低。

旧链接 `/console/*` 由服务端以 **302** 跳转到上表新 URL。

## 2. 目录结构与 `skin.yaml`

```
my-skin/
├── skin.yaml
├── index.html
├── style.css
├── app.js
└── preview.jpg      # 可选预览图
```

```yaml
id: my-skin            # 必填：^[a-z0-9][a-z0-9-]{0,63}$；default 是保留内置 ID
name: 我的皮肤          # 显示名称
description: ...       # 可选
version: 0.1.0         # 版本号
author: you
homepage: https://...  # 可选
min_skin_api: 1        # 可选，默认 1；必须与服务器 skin API 兼容
max_skin_api: 1        # 可选；缺省不低于 min_skin_api（min≤当前版本时取当前版本，min 更高时取 min，使其判定为“版本不兼容”而不是格式错误）
entry: index.html      # 可选，默认 index.html；只能是皮肤目录下的单个 .html 文件名
routes: [home, gallery] # 必填，至少一个；只能是上面的 6 个路由类型
preview: preview.jpg   # 可选，必须是皮肤目录下的单个文件名
```

兼容协商：服务器当前 `skin_api = 1`。当 `min_skin_api <= 1 <= max_skin_api` 时皮肤可用，否则整站自动回落默认皮肤并在后台标记“版本不兼容”。

## 3. 安装、切换与救命开关

- **常驻内置的只有 `default`**：`default`（纸与裱框，正统高级）随前端构建产物位于 `<webDir>/skins/default/`，永远存在、不可删除、不可被 zip 覆盖，是所有皮肤的最终回落兜底。除此之外**没有任何预置的其他皮肤**。
- **官方可选皮肤包（下载或快速安装）**：官方另外维护的精选皮肤（源码在 `web/official-skins/`，如 `pop` 气泡、`muse` 缪斯、`lumen` 观片台、`tint` 染色）在 `pnpm build` 时被打包成 zip 放在 `<webDir>/official-skins/<id>.zip`（预览图为 `<id>.jpg` 或 `<id>.svg`），作为**官方皮肤包**展示在后台“外观与皮肤”页的独立区域。站长可以直接**下载 zip**（`GET /official-skins/<id>.zip`），或点击**快速安装**（`POST /api/v1/admin/skins/install-official` 传 `{"id": "<id>"}`，服务端走与第三方 zip 完全相同的安装逻辑把 zip 安装进 `skins_dir`）。
- **后台 zip 安装**：站长进入 `/admin` → **外观与皮肤**（`/admin/appearance`）→ 选择 zip 上传。外观卡片可直接打开“预览首页”或“预览图库”新窗口（未启用皮肤通过 `?preview_skin=<id>` 预览，仅管理员有效）。
- **服务器目录安装**：把皮肤文件夹放到 `skins_dir`（默认 `./data/skins`，环境变量 `PICFAST_SERVER_SKINS_DIR` 可改）下，刷新后台页面即可看到。
- **预览未启用皮肤**：管理员访问 `/?preview_skin=<id>` 可以预览任意已安装皮肤而不影响访客。
- **恢复默认（救命开关）**：`/admin/appearance` 点击“恢复默认皮肤”，或直接访问始终官方渲染的 `/admin/appearance`。即使第三方皮肤出问题，后台与设置页也永远可达。卸载正在使用的皮肤会自动切回 `default`。
- 内置 `default` 皮肤位于构建产物 `<webDir>/skins/default/`，**不可被 zip 覆盖、不可删除、不可卸载**。
- **官方与第三方同等待遇**：官方可选皮肤一旦通过快速安装或 zip 安装进入 `skins_dir`，`builtin` 为 `false`，与第三方皮肤一样可卸载、可被后续上传的 zip 覆盖更新；卸载正在使用的皮肤会自动切回 `default`，而官方包仍在“官方皮肤包”区域可随时重新安装。

### zip 安全限制（服务端强制）

- 拒绝任何带 `../`、绝对路径、反斜杠路径、点文件（`.xxx`）或符号链接的条目；
- 文件总数 ≤ 500，解压后总大小 ≤ 100 MB，单文件 ≤ 50 MB，单文件上传 zip ≤ 120 MB；
- 支持 zip 根目录直接放 `skin.yaml`，或外层只套一层文件夹；
- 先解压到临时目录校验通过后再原子替换目标目录；同名 `default` 会被直接拒绝。

## 4. 服务端为皮肤注入了什么

皮肤 HTML 在返回浏览器前，服务端会在 `<head>` 内注入：

1. `<base href="/skins/<皮肤id>/">`  
   - 因此皮肤里的相对路径资源 `<link rel="stylesheet" href="style.css">`、`<script src="app.js">` 会自动指向 `/skins/<id>/style.css` 等。
   - 页面跳转链接请**始终写根绝对路径**（如 `<a href="/gallery">`），不要写 `./gallery`（`<base>` 会把它解析到 `/skins/<id>/gallery`）。皮肤构建工具若配置 `base`，应使用绝对路径 `/skins/<id>/` 或输出到根 `/assets/`。
2. `window.__PF_BOOT__`（`pf.boot` 的数据源）：站名、Logo、描述、页脚、访客上传开关与大小/保存期限制、允许注册与 OAuth 提供方、亮暗 `mode`、`accent_color`、`ambient_color`、`skin_api`、当前路由 `route`、浏览器语言 `locale` 等。随 HTML 一次返回，**没有额外配置请求导致的闪烁**。
3. `<script src="/_skin-kit/v1.js"></script>`：在皮肤自己的脚本执行前就加载好 `window.PicFastKit`。

对于默认皮肤（`id == default`）和官方界面，服务端还会内联 `theme_config.custom_css`、`accent_color` 变量和初始 dark class 脚本；**第三方皮肤不注入 `custom_css`**。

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
- **不能**引 Google Fonts 等外链字体——字体文件放进皮肤目录用 `@font-face` 本地引入；
- **不能**请求外部第三方 API（`connect-src 'self'`），只能调用本站接口（用 `pf.api`）。

免构建方案（纯 HTML + CSS + 原生 ES2020 JS）天然满足上述约束。

## 6. `window.PicFastKit` API 参考（v1）

脚本地址：`/_skin-kit/v1.js`，版本与服务器绑定，无框架依赖。所有接口封装都使用同源 cookie 与 localStorage `token`/`refresh_token`，并在 401 时共享同一个刷新 Promise 自动重试。

### 站点信息
- `pf.boot`：上述站点配置对象。
- `pf.version`：当前为 `1`。

### 会话与接口
- `pf.session(): Promise<User|null>`：当前登录用户信息（`/users/me`），未登录或失效返回 `null`。结果做 3 秒短缓存，避免皮肤初始化并发重复请求。
- `pf.api(path, { method = 'GET', params, body, headers } = {}): Promise<any>`：
  - `path` 如 `'/images'`（自动拼成 `/api/v1/images`）；`params` 会自动拼 query（跳过 `undefined`/`null`/`''`）；
  - `body` 是普通对象时自动 JSON 序列化并设置 `Content-Type`，`FormData` 原样发送；
  - 返回服务端统一响应体里的 `data` 字段（分页接口返回 `{ items, total, page, size, total_pages }`）；
  - 失败抛出 `Error`（带 `.status` HTTP 状态码与 `.body` 原始响应）。
- `pf.logout(): Promise<void>`：登出、清理本地 token 并跳回 `/`。

### 上传
`pf.upload(files, options): handle` — `files` 支持 `File[]` 或 `FileList`。

`options`：
- `concurrency`：默认 `3`（范围 1..10）；
- `retries`：默认 `1`（仅对网络错误、401 和 429/5xx 重试，400 参数/超限错误直接失败）；
- `strategyId`、`albumId`、`permission`：成员上传可选的存储策略 ID、相册 ID、权限（1 公开 / 0 私有）；
- `expiresIn`：可选保存期，如 `'24h'`；
- `onProgress(item, percent)`：`item` 含 `{ id, file, name, size, progress, status }`；
- `onFileDone(result, item)`、`onFileError(err, item)`。

行为：
- 自动检测当前登录态：登录成员走 `POST /api/v1/images`（带审核与策略/相册逻辑），匿名访客走 `POST /api/v1/upload`；
- `handle.add(moreFiles)`：上传进行中追加文件；
- `handle.items`：全部条目状态；`handle.results`：已成功结果列表；`await handle.done` 或 `await handle` 在队列清空后返回成功结果数组。

### 复制链接
- `pf.link(image, format?)`：`image` 可以是带 `links` 的上传/列表对象，或直接是 URL 字符串。`format` 支持 `'url' | 'markdown' | 'html' | 'bbcode'`，或自定义模板字符串（如 `'![]({url}) <!-- {name} -->'`）。不传 `format` 时默认使用上次复制格式（`localStorage['pf_copy_format']`）或 `'url'`。
- `pf.copy(image, format?)`：复制到剪贴板并记住该格式。
- `pf.copyText(text)`：复制任意文本（如批量拼接链接）。

### 亮暗与多语言
- `pf.theme()`：当前实际生效的 `'light' | 'dark'`。
- `pf.themePreference()`：用户偏好 `'light' | 'dark' | 'system'`。
- `pf.setTheme(mode)`：写入与官方相同的 localStorage `theme` 键并立即更新 `<html class="dark">`。
- `pf.onThemeChange(cb)`：订阅变化，返回取消订阅函数。
- `pf.locale()`：当前语言（localStorage `language` 或浏览器语言）。
- `pf.setLocale(lng)`：切换语言（如 `'zh-CN'`、`'en-US'`）并触发 `pf.onLocaleChange`。
- `pf.messages({ 'zh-CN': {...}, 'en-US': {...} })`：返回 `t(key, fallback)` 函数，自动匹配精确语言 → 语言前缀 → `en-US` → `zh-CN`。皮肤作者用它做双语不需要引入 i18n 库。

## 7. 信任与安全模型（如实告知）

皮肤是**站长主动安装的完全信任代码**，运行在站点同源下：

- 可以读取 localStorage 中的 token、Cookie 会话可访问的接口，能以当前用户身份调用本站 API；
- `/settings`、`/admin` 和登录认证页不皮肤化，换来的是**敏感操作界面长相固定、用户可辨认的防钓鱼锚点**，不能阻止恶意同源脚本直接调接口。

因此：皮肤不自动更新、不从远程 URL 静默拉代码；每次安装/升级 zip 都必须站长手动确认；安装页明确展示上述警告。

## 8. 开发工作流与参考实现

1. **参考实现**：官方默认皮肤源码在 `web/skins/default/`（React + Vite 多入口构建，运行数据层同样调用 `window.PicFastKit` 的上传/复制/会话/接口能力，证明 kit 能承载复杂界面）。第三方用纯 HTML/JS 或自带框架均可。
2. **官方可选皮肤包源码**：仓库 `web/official-skins/` 下有 `pop`（气泡）、`muse`（缪斯）、`lumen`（观片台）、`tint`（染色）四套纯 HTML/CSS/JS 皮肤源码，构建时由 `web/scripts/pack-official-skins.mjs` 打包成 zip 分发到 `dist/official-skins/`，站长按需下载或快速安装。`pop`、`muse`、`lumen` 均完整实现全部 6 个皮肤路由（成员区浏览相册、标签、上传与图片详情不会切换回默认皮肤）；`tint` 有意只实现 `home` 和 `gallery` 两个路由，作为“部分路由自动回落默认皮肤”的演示示例。
   - 本地单独打包测试 zip（zip 根目录直接放 `skin.yaml`）：
     ```sh
     cd web/official-skins/tint && zip -r /tmp/tint-skin.zip . && cd -
     ```
   - 然后在 `/admin/appearance` 上传该 zip 并启用或预览。
3. **快速迭代**：开发时将皮肤文件夹软链或复制到 `PICFAST_SERVER_SKINS_DIR` 下的目录，修改后直接刷新浏览器页面即可（HTML 壳 `no-store`，静态资源 `no-cache`）。
