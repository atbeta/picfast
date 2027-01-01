package handler

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"html"
	"io/fs"
	"math"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/atbeta/picfast/internal/config"
)

var titleTagRe = regexp.MustCompile(`<title>[^<]*</title>`)
var iconLinkTagRe = regexp.MustCompile(`(?i)<link\b[^>]*rel=["'][^"']*(?:icon|apple-touch-icon)[^"']*["'][^>]*>`)

const defaultSiteDescription = "Modern self-hosted image hosting."

func siteDisplayName(app config.AppConfig) string {
	if name := strings.TrimSpace(app.Name); name != "" {
		return name
	}
	return "PicFast"
}

func buildSiteMetadataTags(app config.AppConfig, pageURL string, includeSocial bool) string {
	name := siteDisplayName(app)
	description := strings.TrimSpace(app.SiteDescription)
	if description == "" {
		description = defaultSiteDescription
	}
	var head strings.Builder
	fmt.Fprintf(&head, `<meta name="description" content="%s">`, html.EscapeString(description))
	if pageURL != "" {
		fmt.Fprintf(&head, `<link rel="canonical" href="%s">`, html.EscapeString(pageURL))
	}
	if includeSocial {
		fmt.Fprintf(&head, `<meta property="og:site_name" content="%s">`, html.EscapeString(name))
		fmt.Fprintf(&head, `<meta property="og:title" content="%s">`, html.EscapeString(name))
		fmt.Fprintf(&head, `<meta property="og:description" content="%s">`, html.EscapeString(description))
		head.WriteString(`<meta property="og:type" content="website">`)
		if pageURL != "" {
			fmt.Fprintf(&head, `<meta property="og:url" content="%s">`, html.EscapeString(pageURL))
		}
		head.WriteString(`<meta name="twitter:card" content="summary">`)
		fmt.Fprintf(&head, `<meta name="twitter:title" content="%s">`, html.EscapeString(name))
		fmt.Fprintf(&head, `<meta name="twitter:description" content="%s">`, html.EscapeString(description))
	}
	return head.String()
}

func buildFaviconTags(app config.AppConfig) string {
	href := strings.TrimSpace(app.FaviconURL)
	if href == "" {
		href = "/favicon-default.svg"
	}
	escaped := html.EscapeString(href)
	return `<link rel="icon" href="` + escaped + `"><link rel="apple-touch-icon" href="` + escaped + `">`
}

type SPAHandler struct {
	staticFS   fs.FS
	fileServer http.Handler
	index      []byte
	webDir     string
	cfg        *config.Config
}

func NewSPAHandler(staticFS fs.FS, webDir string, cfg *config.Config) *SPAHandler {
	idx, _ := fs.ReadFile(staticFS, "index.html")
	return &SPAHandler{
		staticFS:   staticFS,
		fileServer: http.FileServer(http.FS(staticFS)),
		index:      idx,
		webDir:     webDir,
		cfg:        cfg,
	}
}

func (h *SPAHandler) WebDir() string {
	return h.webDir
}

func parseThemeConfigMap(raw json.RawMessage) map[string]any {
	out := map[string]any{}
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) > 0 {
		_ = json.Unmarshal(trimmed, &out)
	}
	return out
}

func accentForeground(color string) string {
	value := strings.TrimPrefix(strings.TrimSpace(color), "#")
	if len(value) == 3 || len(value) == 4 {
		value = string([]byte{value[0], value[0], value[1], value[1], value[2], value[2]})
	}
	if len(value) == 8 {
		value = value[:6]
	}
	if len(value) != 6 {
		return "#000000"
	}
	rgb, err := hex.DecodeString(value)
	if err != nil {
		return "#000000"
	}
	channel := func(v byte) float64 {
		c := float64(v) / 255
		if c <= 0.04045 {
			return c / 12.92
		}
		return math.Pow((c+0.055)/1.055, 2.4)
	}
	luminance := 0.2126*channel(rgb[0]) + 0.7152*channel(rgb[1]) + 0.0722*channel(rgb[2])
	blackRatio := (luminance + 0.05) / 0.05
	whiteRatio := 1.05 / (luminance + 0.05)
	if whiteRatio > blackRatio {
		return "#ffffff"
	}
	return "#000000"
}

func buildThemeHeadTags(raw json.RawMessage) string {
	theme := parseThemeConfigMap(raw)
	var head strings.Builder

	// Inline script runs before first paint so dark mode and custom CSS do not flash.
	mode, _ := theme["mode"].(string)
	if mode == "" {
		mode = "system"
	}
	head.WriteString(`<script>(function(){try{var t=localStorage.getItem('theme');var pref=t?t:` + fmt.Sprintf("%q", mode) + `;var d=pref==='dark'||((pref==='system'||!pref)&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d)document.documentElement.classList.add('dark');}catch(e){}})();</script>`)

	var css strings.Builder
	if accent, ok := theme["accent_color"].(string); ok && strings.TrimSpace(accent) != "" && isSafeCSSColor(accent) {
		foreground := accentForeground(accent)
		fmt.Fprintf(&css, ":root, html.dark { --primary: %s; --ring: %s; --accent: %s; --gold: %s; --pink: %s; --accent-soft: color-mix(in srgb, %s 14%%, transparent); --accent-ink: %s; --primary-foreground: %s; }\n", accent, accent, accent, accent, accent, accent, foreground, foreground)
	}
	fontFamilies := map[string]string{
		"system":  "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
		"sans":    "Geist, Inter, 'PingFang SC', system-ui, sans-serif",
		"serif":   "Georgia, 'Songti SC', 'STSong', serif",
		"mono":    "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
		"rounded": "ui-rounded, 'SF Pro Rounded', 'PingFang SC', system-ui, sans-serif",
	}
	if family, _ := theme["font_family"].(string); fontFamilies[family] != "" {
		fmt.Fprintf(&css, "body { font-family: %s; }\n", fontFamilies[family])
	}
	if radius, _ := theme["border_radius"].(string); radius != "" && isSafeCSSLength(radius) {
		fmt.Fprintf(&css, ":root { --radius: %s; --pf-radius: %s; }\n", radius, radius)
	}
	widths := map[string]string{"standard": "1440px", "wide": "1680px", "full": "100%"}
	if width, _ := theme["content_width"].(string); widths[width] != "" {
		fmt.Fprintf(&css, ":root { --pf-content-max: %s; } body > main, .pf-skin-root > main, .pf-public-content { width: 100%%; max-width: var(--pf-content-max) !important; margin-left: auto; margin-right: auto; }\n", widths[width])
	}
	if density, _ := theme["density"].(string); density == "compact" || density == "comfortable" {
		height := "38px"
		if density == "compact" {
			height = "32px"
		}
		fmt.Fprintf(&css, ":root { --pf-control-height: %s; } button, input, select { min-height: var(--pf-control-height); }\n", height)
	}
	if motion, _ := theme["motion"].(string); motion == "reduced" || motion == "none" {
		duration := "0.01ms"
		if motion == "none" {
			duration = "0ms"
		}
		fmt.Fprintf(&css, "*, *::before, *::after { animation-duration: %s !important; animation-iteration-count: 1 !important; transition-duration: %s !important; scroll-behavior: auto !important; }\n", duration, duration)
	}
	if custom, ok := theme["custom_css"].(string); ok && !strings.Contains(strings.ToLower(custom), "</style") {
		css.WriteString(custom)
	}
	if css.Len() > 0 {
		head.WriteString(`<style id="picfast-site-theme">`)
		head.WriteString(css.String())
		head.WriteString(`</style>`)
	}
	return head.String()
}

func renderOfficialIndex(index []byte, cfg *config.Config) []byte {
	if cfg == nil || len(index) == 0 {
		return index
	}
	server, app := cfg.RuntimeSnapshot()
	out := iconLinkTagRe.ReplaceAllString(string(index), "")

	var head strings.Builder
	titleTag := "<title>" + html.EscapeString(siteDisplayName(app)) + "</title>"
	if titleTagRe.MatchString(out) {
		out = titleTagRe.ReplaceAllString(out, titleTag)
	} else {
		head.WriteString(titleTag)
	}
	head.WriteString(buildSiteMetadataTags(app, strings.TrimRight(server.BaseURL, "/"), true))
	head.WriteString(buildFaviconTags(app))
	head.WriteString(buildThemeHeadTags(app.ThemeConfig))

	return []byte(strings.Replace(out, "</head>", head.String()+"</head>", 1))
}

func (h *SPAHandler) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h.Serve(w, r)
}

func (h *SPAHandler) Serve(w http.ResponseWriter, r *http.Request) {
	clean := strings.TrimPrefix(r.URL.Path, "/")
	if clean == "" {
		clean = "index.html"
	}

	if ext := filepath.Ext(clean); ext != "" {
		if f, err := h.staticFS.Open(clean); err == nil {
			f.Close()
			if strings.HasPrefix(clean, "assets/") {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			} else if clean == "index.html" {
				w.Header().Set("Cache-Control", "no-store")
			} else {
				w.Header().Set("Cache-Control", "no-cache")
			}
			h.fileServer.ServeHTTP(w, r)
			return
		}
	}

	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	_, _ = w.Write(renderOfficialIndex(h.index, h.cfg))
}
