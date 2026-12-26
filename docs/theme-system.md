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
  "accent_color": "",      // 可选强调色，覆盖 --primary 与 --ring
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
| `mode` / `accent_color` | 全站（官方壳、默认皮肤通过 `pf.boot` / CSS 变量感知；艺术皮肤自行决定是否采用 hint） |
| `custom_css` | **只注入官方界面**（设置 `/settings`、后台 `/admin`、登录认证页）与**默认皮肤**。第三方皮肤页面不注入 `custom_css` |
| `skin` | 站点当前皮肤；仅作用于可皮肤化路由（见 `docs/ui-architecture-proposal.md`） |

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

- `.pf-site-logo`：站标容器（圆角等）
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
