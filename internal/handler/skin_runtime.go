package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/skin"
	"github.com/atbeta/picfast/internal/sqlc"
)

const previewCookieName = "pf_preview_skin"

type SkinRuntime struct {
	cfg      *config.Config
	db       *sqlc.Queries
	webDir   string
	skinsDir string
	fallback http.Handler
	hasUsers atomic.Bool
}

func NewSkinRuntime(cfg *config.Config, db *sqlc.Queries, webDir string, fallback http.Handler) *SkinRuntime {
	skinsDir := cfg.ServerSnapshot().SkinsDir
	if skinsDir == "" {
		skinsDir = filepath.Join("data", "skins")
	}
	return &SkinRuntime{
		cfg:      cfg,
		db:       db,
		webDir:   webDir,
		skinsDir: skinsDir,
		fallback: fallback,
	}
}

func (s *SkinRuntime) skinDir(id string) string {
	if id == "" || id == skin.DefaultSkinID {
		if s.webDir == "" {
			return ""
		}
		return filepath.Join(s.webDir, "skins", skin.DefaultSkinID)
	}
	if !skin.IDPattern.MatchString(id) {
		return ""
	}
	return filepath.Join(s.skinsDir, id)
}

func (s *SkinRuntime) loadManifest(id string) *skin.Manifest {
	dir := s.skinDir(id)
	if dir == "" {
		return nil
	}
	if info, err := os.Stat(dir); err != nil || !info.IsDir() {
		return nil
	}
	m, err := skin.LoadDir(dir)
	if err != nil {
		return nil
	}
	m.Builtin = (m.ID == skin.DefaultSkinID)
	return m
}

func (s *SkinRuntime) officialDir() string {
	if s.webDir == "" {
		return ""
	}
	return filepath.Join(s.webDir, "official-skins")
}

func (s *SkinRuntime) officialZipPath(id string) string {
	dir := s.officialDir()
	if dir == "" || !skin.IDPattern.MatchString(id) || id == skin.DefaultSkinID {
		return ""
	}
	p := filepath.Join(dir, id+".zip")
	if info, err := os.Stat(p); err != nil || !info.Mode().IsRegular() {
		return ""
	}
	return p
}

func (s *SkinRuntime) OfficialPackages() []map[string]any {
	dir := s.officialDir()
	out := make([]map[string]any, 0, 4)
	if dir == "" {
		return out
	}
	entries, err := os.ReadDir(dir)
	if err != nil {
		return out
	}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".zip") {
			continue
		}
		id := strings.TrimSuffix(e.Name(), ".zip")
		if id == skin.DefaultSkinID || !skin.IDPattern.MatchString(id) {
			continue
		}
		m, err := skin.InspectZipManifest(filepath.Join(dir, e.Name()))
		if err != nil || m.ID != id {
			continue
		}
		compatible, reason := m.Compatible()
		item := map[string]any{
			"id":                  m.ID,
			"name":                m.Name,
			"description":         m.Description,
			"version":             m.Version,
			"author":              m.Author,
			"routes":              m.Routes,
			"capabilities":        m.Capabilities,
			"compatible":          compatible,
			"incompatible_reason": reason,
			"download_url":        "/official-skins/" + m.ID + ".zip",
			"installed":           false,
			"update_available":    false,
		}
		if m.Preview != "" {
			ext := strings.ToLower(filepath.Ext(m.Preview))
			previewFile := filepath.Join(dir, m.ID+ext)
			if info, err := os.Stat(previewFile); err == nil && info.Mode().IsRegular() {
				item["preview_url"] = "/official-skins/" + m.ID + ext
			}
		}
		if inst := s.loadManifest(m.ID); inst != nil {
			setInstalledVersion(item, m.Version, inst.Version)
		}
		out = append(out, item)
	}
	slices.SortFunc(out, func(a, b map[string]any) int {
		return strings.Compare(a["id"].(string), b["id"].(string))
	})
	return out
}

func isAdminRequest(r *http.Request) bool {
	role, ok := r.Context().Value(domain.ContextKeyRole).(domain.UserRole)
	return ok && role == domain.RoleAdmin
}

// resolvePreviewSkin resolves ?preview_skin=<id> (persisting it in a short-lived
// HttpOnly cookie so admin preview survives navigation between skin pages) and
// ?preview_skin= (clearing preview). Only admins can preview skins.
func (s *SkinRuntime) resolvePreviewSkin(w http.ResponseWriter, r *http.Request) (string, bool) {
	if !isAdminRequest(r) {
		return "", false
	}
	if qv, ok := r.URL.Query()["preview_skin"]; ok {
		preview := ""
		if len(qv) > 0 {
			preview = qv[0]
		}
		secure := r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
		if preview != "" && skin.IDPattern.MatchString(preview) {
			http.SetCookie(w, &http.Cookie{
				Name:     previewCookieName,
				Value:    preview,
				Path:     "/",
				MaxAge:   1800,
				HttpOnly: true,
				Secure:   secure,
				SameSite: http.SameSiteLaxMode,
			})
			return preview, true
		}
		http.SetCookie(w, &http.Cookie{
			Name:     previewCookieName,
			Value:    "",
			Path:     "/",
			MaxAge:   -1,
			HttpOnly: true,
			Secure:   secure,
			SameSite: http.SameSiteLaxMode,
		})
		return "", false
	}
	if c, err := r.Cookie(previewCookieName); err == nil && skin.IDPattern.MatchString(c.Value) {
		return c.Value, true
	}
	return "", false
}

func (s *SkinRuntime) configuredSkinID() string {
	_, app := s.cfg.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	id, _ := theme["skin"].(string)
	if id == "" {
		id = skin.DefaultSkinID
	}
	return id
}

func (s *SkinRuntime) activeSkinID(r *http.Request) string {
	if preview, ok := r.Context().Value(previewSkinContextKey{}).(string); ok && preview != "" {
		return preview
	}
	return s.configuredSkinID()
}

type previewSkinContextKey struct{}

func RouteTypeFromPath(path string) string {
	switch path {
	case "/":
		return "home"
	case "/gallery", "/gallery/":
		return "gallery"
	case "/upload", "/upload/":
		return "upload"
	case "/albums", "/albums/":
		return "albums"
	case "/tags", "/tags/":
		return "tags"
	}
	if rest, ok := strings.CutPrefix(path, "/images/"); ok {
		key := strings.TrimSuffix(rest, "/")
		if key != "" && !strings.Contains(key, "/") {
			return "image"
		}
	}
	return ""
}

func (s *SkinRuntime) resolveSkin(r *http.Request, routeType string) (*skin.Manifest, string, []string, string) {
	requested := s.activeSkinID(r)
	var externalRoutes []string
	reason := "unavailable"
	if m := s.loadManifest(requested); m != nil {
		if ok, _ := m.Compatible(); ok {
			if m.SupportsRoute(routeType) {
				return m, requested, nil, ""
			}
			externalRoutes = m.Routes
			reason = "unsupported_route"
		} else {
			reason = "incompatible"
		}
	}
	if requested != skin.DefaultSkinID {
		if d := s.loadManifest(skin.DefaultSkinID); d != nil && d.SupportsRoute(routeType) {
			if ok, _ := d.Compatible(); ok {
				return d, requested, externalRoutes, reason
			}
		}
	}
	return nil, requested, nil, reason
}

func (s *SkinRuntime) ListSkins() []map[string]any {
	seen := map[string]bool{}
	out := make([]map[string]any, 0, 8)

	add := func(m *skin.Manifest, active bool) {
		if m == nil || seen[m.ID] {
			return
		}
		seen[m.ID] = true
		compatible, reason := m.Compatible()
		item := map[string]any{
			"id":                  m.ID,
			"name":                m.Name,
			"description":         m.Description,
			"version":             m.Version,
			"author":              m.Author,
			"homepage":            m.Homepage,
			"min_skin_api":        m.MinSkinAPI,
			"max_skin_api":        m.MaxSkinAPI,
			"routes":              m.Routes,
			"capabilities":        m.Capabilities,
			"settings_schema":     m.Settings,
			"builtin":             m.Builtin,
			"compatible":          compatible,
			"incompatible_reason": reason,
			"active":              active,
			"skin_api":            skin.CurrentAPIVersion,
		}
		if m.Preview != "" {
			if info, err := os.Stat(filepath.Join(m.Dir, m.Preview)); err == nil && info.Mode().IsRegular() {
				item["preview_url"] = "/skins/" + m.ID + "/" + m.Preview
			}
		}
		out = append(out, item)
	}

	activeID := s.configuredSkinID()

	if def := s.loadManifest(skin.DefaultSkinID); def != nil {
		add(def, activeID == skin.DefaultSkinID)
	}
	external := skin.ListExternalDir(s.skinsDir)
	ids := make([]string, 0, len(external))
	for id := range external {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	for _, id := range ids {
		add(external[id], activeID == id)
	}
	return out
}

func (s *SkinRuntime) buildBoot(r *http.Request, skinID string, settingSchemas []skin.SettingSchema, routeType string, preview bool) skin.Boot {
	server, app := s.cfg.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	ambient, exists := theme["ambient_color"].(bool)
	if !exists {
		ambient = true
	}
	mode, _ := theme["mode"].(string)
	if mode == "" {
		mode = "system"
	}
	accent, _ := theme["accent_color"].(string)
	allSettings, _ := theme["skin_settings"].(map[string]any)
	storedSettings, _ := allSettings[skinID].(map[string]any)

	lang := "en-US"
	if al := r.Header.Get("Accept-Language"); strings.HasPrefix(strings.ToLower(al), "zh") {
		lang = "zh-CN"
	}

	rawProviders := s.cfg.OAuthProviderList()
	providers := make([]skin.OAuthProvider, 0, len(rawProviders))
	for _, p := range rawProviders {
		providers = append(providers, skin.OAuthProvider{ID: p["id"], DisplayName: p["display_name"]})
	}

	var interfaceConfig config.InterfaceConfig
	_ = json.Unmarshal(app.InterfaceConfig, &interfaceConfig)
	var experience config.ExperienceConfig
	_ = json.Unmarshal(app.ExperienceConfig, &experience)
	homeRaw, _ := json.Marshal(experience.Home)
	var home map[string]any
	_ = json.Unmarshal(homeRaw, &home)
	toLinks := func(items []config.SiteLink) []skin.Link {
		links := make([]skin.Link, 0, len(items))
		for _, item := range items {
			links = append(links, skin.Link{Label: item.Label, URL: item.URL})
		}
		return links
	}

	return skin.Boot{
		AppName:                   app.Name,
		SiteDescription:           app.SiteDescription,
		FaviconURL:                app.FaviconURL,
		LogoURL:                   app.LogoURL,
		LogoDarkURL:               app.LogoDarkURL,
		LogoAlt:                   app.LogoAlt,
		ShowSiteName:              app.ShowSiteName,
		AllowGuestUpload:          app.AllowGuestUpload,
		GuestCapacityBytes:        app.GuestCapacityBytes,
		GuestImageTTL:             app.GuestImageTTL.String(),
		DefaultImageTTL:           app.DefaultImageTTL.String(),
		AllowRegistration:         app.AllowRegistration,
		AllowOauthRegistration:    app.AllowOauthRegistration,
		RequireEmailVerification:  app.RequireEmailVerification,
		OAuthProviders:            providers,
		HeaderLinks:               toLinks(interfaceConfig.HeaderLinks),
		FooterLinks:               toLinks(interfaceConfig.FooterLinks),
		CopyrightText:             interfaceConfig.CopyrightText,
		FooterText1:               app.FooterText1,
		FooterLink1:               app.FooterLink1,
		FooterText2:               app.FooterText2,
		FooterLink2:               app.FooterLink2,
		ShowPoweredBy:             app.ShowPoweredBy,
		ShowLoginLink:             app.ShowLoginLink,
		GuestUploadNoticeTitle:    app.GuestUploadNoticeTitle,
		GuestUploadNoticeSubtitle: app.GuestUploadNoticeSubtitle,
		BaseURL:                   server.BaseURL,
		Mode:                      mode,
		AccentColor:               accent,
		AmbientColor:              ambient,
		Skin:                      skinID,
		Route:                     routeType,
		SkinAPI:                   skin.CurrentAPIVersion,
		Locale:                    lang,
		SetupRequired:             s.setupRequired(r),
		Preview:                   preview,
		Settings:                  skin.ResolveSettings(settingSchemas, storedSettings),
		Home:                      home,
	}
}

func (s *SkinRuntime) setupRequired(r *http.Request) bool {
	if s.db == nil || s.hasUsers.Load() {
		return false
	}
	count, err := s.db.CountUsers(r.Context())
	if err != nil {
		return false
	}
	if count > 0 {
		s.hasUsers.Store(true)
		return false
	}
	return true
}

func (s *SkinRuntime) ServeKit(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeContent(w, r, "v1.js", time.Time{}, bytes.NewReader(skin.KitV1JS))
}

func (s *SkinRuntime) ServeContractFile(name string) http.HandlerFunc {
	var body []byte
	var contentType string
	switch name {
	case "schema":
		body = skin.ManifestSchemaJSON
		contentType = "application/schema+json; charset=utf-8"
	case "contract":
		body = skin.ContractV1JSON
		contentType = "application/json; charset=utf-8"
	case "skill":
		body = skin.SkillMD
		contentType = "text/markdown; charset=utf-8"
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if body == nil {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", contentType)
		w.Header().Set("Cache-Control", "public, max-age=60")
		http.ServeContent(w, r, name, time.Time{}, bytes.NewReader(body))
	}
}

var officialFilePattern = regexp.MustCompile(`^([a-z0-9][a-z0-9-]{0,63})\.(zip|jpg|jpeg|png|webp|svg)$`)

func (s *SkinRuntime) ServeOfficialFile(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/official-skins/")
	matches := officialFilePattern.FindStringSubmatch(rest)
	if matches == nil {
		http.NotFound(w, r)
		return
	}
	dir := s.officialDir()
	if dir == "" {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(dir, matches[1]+"."+matches[2])
	info, err := os.Lstat(full)
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Cache-Control", "no-cache")
	switch matches[2] {
	case "zip":
		w.Header().Set("Content-Type", "application/zip")
		w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.zip"`, matches[1]))
	case "svg":
		w.Header().Set("Content-Type", "image/svg+xml")
	case "png":
		w.Header().Set("Content-Type", "image/png")
	case "webp":
		w.Header().Set("Content-Type", "image/webp")
	default:
		w.Header().Set("Content-Type", "image/jpeg")
	}
	http.ServeFile(w, r, full)
}

func (s *SkinRuntime) ServeAsset(w http.ResponseWriter, r *http.Request) {
	rest := strings.TrimPrefix(r.URL.Path, "/skins/")
	parts := strings.SplitN(rest, "/", 2)
	if len(parts) != 2 || !skin.IDPattern.MatchString(parts[0]) {
		http.NotFound(w, r)
		return
	}
	id, filePath := parts[0], parts[1]
	clean := filepath.Clean(filepath.FromSlash(filePath))
	if clean == "." || strings.HasPrefix(clean, "..") || filepath.IsAbs(clean) || clean == "skin.yaml" {
		http.NotFound(w, r)
		return
	}
	for _, seg := range strings.Split(clean, string(filepath.Separator)) {
		if strings.HasPrefix(seg, ".") {
			http.NotFound(w, r)
			return
		}
	}

	dir := s.skinDir(id)
	if dir == "" {
		http.NotFound(w, r)
		return
	}
	full := filepath.Join(dir, clean)
	info, err := os.Lstat(full)
	if err != nil || !info.Mode().IsRegular() {
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Cache-Control", "no-cache")
	http.ServeFile(w, r, full)
}

func (s *SkinRuntime) publicBaseURL(r *http.Request) string {
	server := s.cfg.ServerSnapshot()
	if baseURL := strings.TrimRight(server.BaseURL, "/"); baseURL != "" {
		return baseURL
	}
	scheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	return scheme + "://" + r.Host
}

func (s *SkinRuntime) ServePage(w http.ResponseWriter, r *http.Request) {
	routeType := RouteTypeFromPath(r.URL.Path)
	if routeType == "" {
		if s.fallback != nil {
			s.fallback.ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
		return
	}

	if routeType == "home" && s.db != nil {
		if !s.hasUsers.Load() {
			if count, err := s.db.CountUsers(r.Context()); err == nil && count == 0 {
				http.Redirect(w, r, "/setup", http.StatusFound)
				return
			} else if err == nil {
				s.hasUsers.Store(true)
			}
		}
	}

	previewID, previewOK := s.resolvePreviewSkin(w, r)
	ctx := r.Context()
	if previewOK {
		ctx = context.WithValue(ctx, previewSkinContextKey{}, previewID)
		r = r.WithContext(ctx)
	}

	m, requestedID, externalRoutes, reason := s.resolveSkin(r, routeType)
	if !previewOK && reason != "" {
		picmetrics.ObserveSkinFallback(reason)
	}
	if m == nil {
		if s.fallback != nil {
			s.fallback.ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
		return
	}

	raw, err := os.ReadFile(filepath.Join(m.Dir, m.Entry))
	if err != nil || len(raw) == 0 || len(raw) > 5<<20 {
		if !previewOK && reason == "" {
			picmetrics.ObserveSkinFallback("entry_error")
		}
		if s.fallback != nil {
			s.fallback.ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
		return
	}

	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-PicFast-Skin", m.ID)
	if requestedID != m.ID {
		w.Header().Set("X-PicFast-Skin-Fallback", requestedID)
	}

	body := iconLinkTagRe.ReplaceAllString(string(raw), "")
	boot := s.buildBoot(r, m.ID, m.Settings, routeType, previewOK)
	boot.ExternalRoutes = externalRoutes
	bootJSON, _ := json.Marshal(boot)
	_, app := s.cfg.RuntimeSnapshot()
	pageURL := s.publicBaseURL(r) + r.URL.Path

	var head strings.Builder
	head.WriteString(buildSiteMetadataTags(app, pageURL, routeType != "image"))
	head.WriteString(buildFaviconTags(app))
	fmt.Fprintf(&head, `<base href="/skins/%s/">`, html.EscapeString(m.ID))
	head.WriteString(`<script>window.__PF_BOOT__=`)
	head.Write(bootJSON)
	head.WriteString(`;</script>`)
	head.WriteString(`<script src="/_skin-kit/v1.js"></script>`)

	title := siteDisplayName(app)
	if routeType == "image" && s.db != nil {
		key := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/images/"), "/")
		title = s.injectImageOG(w, &head, r, key)
	}

	inject := head.String()
	if idx := strings.Index(strings.ToLower(body), "<head>"); idx >= 0 {
		pos := idx + len("<head>")
		body = body[:pos] + inject + body[pos:]
	} else {
		body = inject + body
	}
	if themeTags := buildThemeHeadTags(app.ThemeConfig); themeTags != "" {
		body = strings.Replace(body, "</head>", themeTags+"</head>", 1)
	}
	if title != "" {
		titleTag := "<title>" + html.EscapeString(title) + "</title>"
		if titleTagRe.MatchString(body) {
			body = titleTagRe.ReplaceAllString(body, titleTag)
		} else {
			body = strings.Replace(body, "</head>", titleTag+"</head>", 1)
		}
	}
	if previewOK {
		body = injectPreviewBanner(body, previewID, m.ID, r.URL.Path)
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = io.Copy(w, strings.NewReader(body))
	}
}

func injectPreviewBanner(body, previewID, resolvedID, currentPath string) string {
	exitHref := html.EscapeString(currentPath) + "?preview_skin="
	label := "Previewing skin: " + html.EscapeString(previewID)
	if resolvedID != previewID {
		label += " (route fallback: " + html.EscapeString(resolvedID) + ")"
	}
	bar := `<div id="pf-preview-bar" style="position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483000;display:flex;align-items:center;gap:12px;padding:8px 14px;border-radius:999px;background:#1c1917;color:#fafaf9;font:12px/1.4 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.25)"><span>` + label + `</span><a href="` + exitHref + `" style="color:#fde68a;text-decoration:underline;white-space:nowrap">Exit preview</a></div>`
	if idx := strings.LastIndex(strings.ToLower(body), "</body>"); idx >= 0 {
		return body[:idx] + bar + body[idx:]
	}
	return body + bar
}

func (s *SkinRuntime) injectImageOG(w http.ResponseWriter, head *strings.Builder, r *http.Request, key string) string {
	_, app := s.cfg.RuntimeSnapshot()
	baseURL := s.publicBaseURL(r)

	siteName := siteDisplayName(app)

	img, err := s.db.GetImageByKey(r.Context(), key)
	if err != nil {
		head.WriteString(`<meta name="robots" content="noindex">`)
		return siteName
	}

	userID, hasUser := r.Context().Value(domain.ContextKeyUserID).(int64)
	role, _ := r.Context().Value(domain.ContextKeyRole).(domain.UserRole)
	isOwner := hasUser && img.UserID.Valid && img.UserID.Int64 == userID
	isPublicApproved := img.Permission == int16(domain.PermissionPublic) &&
		(img.ModerationStatus == "" || img.ModerationStatus == "approved")

	if !isPublicApproved && !isOwner && role != domain.RoleAdmin {
		head.WriteString(`<meta name="robots" content="noindex, noimageindex">`)
		w.Header().Set("X-Robots-Tag", "noindex, noimageindex")
		return siteName
	}

	imgURL := baseURL + "/i/" + key + "." + img.Extension
	extLower := strings.ToLower(img.Extension)
	if img.Md5 != "" && extLower != "svg" && extLower != "ico" {
		imgURL = baseURL + "/t/" + img.Md5 + ".png"
	}
	title := img.OriginName
	if title == "" {
		title = key
	}
	desc := fmt.Sprintf("%d × %d · %s", img.Width, img.Height, img.Extension)
	if app.SiteDescription != "" {
		desc = app.SiteDescription
	}
	fmt.Fprintf(head, `<meta property="og:site_name" content="%s">`, html.EscapeString(siteName))
	fmt.Fprintf(head, `<meta property="og:url" content="%s">`, html.EscapeString(baseURL+r.URL.Path))
	fmt.Fprintf(head, `<meta property="og:type" content="website">`)
	fmt.Fprintf(head, `<meta property="og:title" content="%s">`, html.EscapeString(title))
	fmt.Fprintf(head, `<meta property="og:description" content="%s">`, html.EscapeString(desc))
	fmt.Fprintf(head, `<meta property="og:image" content="%s">`, html.EscapeString(imgURL))
	fmt.Fprintf(head, `<meta name="twitter:card" content="summary_large_image">`)
	fmt.Fprintf(head, `<meta name="twitter:image" content="%s">`, html.EscapeString(imgURL))
	return title + " · " + siteName
}

func (s *SkinRuntime) ServeLegacyConsoleRedirect(w http.ResponseWriter, r *http.Request) {
	target := legacyConsoleTarget(r.URL.Path)
	if target == "" {
		target = "/gallery"
	}
	if r.URL.RawQuery != "" {
		target += "?" + r.URL.RawQuery
	}
	http.Redirect(w, r, target, http.StatusFound)
}

func legacyConsoleTarget(path string) string {
	switch strings.TrimSuffix(path, "/") {
	case "/console":
		return "/gallery"
	case "/console/upload":
		return "/upload"
	case "/console/images":
		return "/gallery"
	case "/console/albums":
		return "/albums"
	case "/console/tags":
		return "/tags"
	case "/console/account", "/console/settings":
		return "/settings/account"
	case "/console/api-tokens":
		return "/settings/api-tokens"
	case "/console/integrations":
		return "/settings/integrations"
	case "/console/webhooks":
		return "/settings/webhooks"
	case "/console/admin":
		return "/admin"
	case "/console/admin/appearance":
		return "/admin/appearance"
	case "/console/admin/seo", "/console/admin/compliance", "/console/admin/analytics", "/console/admin/settings":
		return "/admin/site"
	}
	if rest, ok := strings.CutPrefix(path, "/console/webhooks/"); ok && rest != "" {
		return "/settings/webhooks/" + rest
	}
	if rest, ok := strings.CutPrefix(path, "/console/admin/"); ok && rest != "" {
		return "/admin/" + rest
	}
	return ""
}
