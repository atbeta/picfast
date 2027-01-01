# PicFast Theme System

> 状态：当前实现（2026-12 更新）
> 皮肤（整页级主题）的完整方案见 `docs/ui-architecture-proposal.md` 与 `docs/skins.md`。

## 1. 设计目标

PicFast 把**视觉 token 微调**与**整页皮肤**分开：

- `theme_config` 管站点级的视觉参数与自定义 CSS（`mode`、`accent_color`、`custom_css`、`ambient_color`）以及当前启用的皮肤 ID（`skin`）。
- 默认皮肤与第三方皮肤是独立页面实现，运行在同源下，通过服务端挂载的 `skin-kit` 获取站点能力。皮肤生态规则见 `docs/skins.md`。
- 早期的 6 套预设 token 主题、用户级 `theme_override` 已废弃不再恢复。

## 2. 数据模型

`site_settings.theme_config` JSONB 字段：

```jsonc
{
  "mode": "system",        // light | dark | system；未设置本地 theme 偏好时的兜底（含未登录访客）
  "accent_color": "",      // 可选强调色，覆盖 --primary/--ring 及皮肤常用 --accent/--gold/--pink
  "ambient_color": true,   // 默认皮肤匿名上传页的环境色染色开关（默认 true）
  "skin": "default",       // 当前站点启用的皮肤 ID
  "custom_css": ""         // 自定义 CSS，长度上限 20000，不允许包含 </style
}
```

- 后端 `validateThemeConfig`（`internal/handler/admin_setting.go`）执行严格白名单与字段类型/取值校验。
- 服务端在输出 HTML 时直接把初始 dark class 脚本和 `<style id="picfast-site-theme">` 内联进 `<head>`，首屏不再等 `/api/v1/config` 返回才上色。前端 `SiteThemeRuntime` 在配置热更新时通过 `#picfast-site-theme-client` 追加覆盖。

## 3. 作用域

| 配置 | 作用范围 |
|---|---|
| `mode` / `accent_color` | 全站：官方壳、默认皮肤、官方皮肤包和第三方皮肤统一注入；强调色同时覆盖 `--primary`、`--ring`、`--accent`、`--gold`、`--pink` |
| `custom_css` | 全站：官方界面与所有皮肤均在皮肤自身样式之后注入，可由部署者覆盖最终样式 |
| `skin` | 站点当前皮肤；仅作用于可皮肤化路由（见 `docs/ui-architecture-proposal.md`） |

品牌资产独立于主题配置：`site_settings.logo_url`、`logo_dark_url`、`logo_alt` 与 `show_site_name` 控制品牌区域，`favicon_url` 继续负责浏览器图标并作为 LOGO 回退。公共页、设置/后台、默认皮肤使用同一品牌解析规则；皮肤作者通过 `pf.renderBrand()` 获得亮暗 LOGO 切换和文字站名开关。

导航与页脚使用 `site_settings.interface_config`：`header_links` 和 `footer_links` 是最多 12 项的 `{label,url}` 数组，`copyright_text` 是独立版权文案。公共页头使用 `pf.renderHeaderLinks()`，页脚使用 `pf.renderFooter()`；旧 `footer_text_1/2` 与 `footer_link_1/2` 在没有结构化页脚时继续回退，后台保存也会同步前两项以保持旧版兼容。

后台「站点信息」可导入/导出 `picfast-brand-preset` v1 JSON，包含品牌、导航、页脚与视觉配置；域名、密钥、统计脚本和当前皮肤 ID 不进入预设。导入只填充表单，必须再次确认保存。

全局设计令牌包括 `font_family`、`border_radius`、`content_width`、`density`、`motion`，未设置时继承皮肤；设置后在首屏和客户端热更新中统一生效。皮肤可在 `skin.yaml` 的 `settings` 数组声明 text/textarea/boolean/color/select/number 字段，后台自动生成表单，值按皮肤保存在 `theme_config.skin_settings`，运行时从 `pf.boot.settings` 读取并自动应用默认值。

`experience_config.home` 提供 eyebrow/title/subtitle/announcement 的本地化文本及最多 6 个内容块。皮肤通过 `pf.content(key)` 获取当前语言文本，或用 `pf.renderHomeContent()` 渲染公告、Hero 与内容块。品牌预设可向前兼容地携带这些配置。

`mode` 优先级：`localStorage['theme']`（用户点 ThemeSwitcher 后写入）> `theme_config.mode` > `system`。`custom_css` 在 `/admin/site` 保存时不会再覆盖掉 `skin`、`mode`、`accent_color` 等其他字段。

## 4. 自定义 CSS 可用钩子

主题变量在 `web/src/index.css` 的 `:root` / `.dark` 与 `@theme inline` 中定义，常用的有：

```css
--background, --foreground
--card, --card-foreground
--primary, --primary-foreground
--secondary, --secondary-foreground
--muted, --muted-foreground
--accent, --accent-foreground
--destructive, --destructive-foreground
--border, --input, --ring
--popover, --popover-foreground
```

常用选择器钩子：

- `.pf-site-logo`：站标图片（尺寸、圆角等）
- `.pf-settings-shell`：个人设置壳容器
- `.pf-admin-shell`：管理后台壳容器
- `.pf-settings-content` / `.pf-admin-content`：设置/后台内容卡片

示例（修改主色也可以用 `accent_color` 字段）：

```css
:root {
  --primary: oklch(0.62 0.18 280);
  --ring: oklch(0.62 0.18 280);
}
```

注意：老文档引用的 `docs/theme-migration.md` 已废弃（对应 2024 年前的预设迁移，相关功能早已移除）；`.pf-console-shell`、`.pf-console-content` 仅保留兼容，新代码请使用上面的分区钩子。
