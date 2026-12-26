package handler

import (
	"bytes"
	"encoding/json"
	"fmt"
	"html"
	"io/fs"
	"net/http"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/atbeta/picfast/internal/config"
)

var titleTagRe = regexp.MustCompile(`<title>[^<]*</title>`)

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
		fmt.Fprintf(&css, ":root { --primary: %s; --ring: %s; }\n", accent, accent)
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
	_, app := cfg.RuntimeSnapshot()
	out := string(index)

	var head strings.Builder
	if app.Name != "" {
		titleTag := "<title>" + html.EscapeString(app.Name) + "</title>"
		if titleTagRe.MatchString(out) {
			out = titleTagRe.ReplaceAllString(out, titleTag)
		} else {
			head.WriteString(titleTag)
		}
	}
	if app.FaviconURL != "" {
		esc := html.EscapeString(app.FaviconURL)
		out = strings.ReplaceAll(out, `href="/favicon-default.svg"`, `href="`+esc+`"`)
	}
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
