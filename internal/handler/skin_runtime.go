package handler

import (
	"bytes"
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
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/skin"
	"github.com/atbeta/picfast/internal/sqlc"
)

type SkinRuntime struct {
	cfg      *config.Config
	db       *sqlc.Queries
	webDir   string
	skinsDir string
	fallback http.Handler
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
			item["installed"] = true
			item["installed_version"] = inst.Version
			item["update_available"] = inst.Version != m.Version
		}
		out = append(out, item)
	}
	slices.SortFunc(out, func(a, b map[string]any) int {
		return strings.Compare(a["id"].(string), b["id"].(string))
	})
	return out
}

func (s *SkinRuntime) activeSkinID(r *http.Request) string {
	_, app := s.cfg.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	id, _ := theme["skin"].(string)
	if id == "" {
		id = skin.DefaultSkinID
	}

	if preview := r.URL.Query().Get("preview_skin"); preview != "" && skin.IDPattern.MatchString(preview) {
		if role, ok := r.Context().Value(domain.ContextKeyRole).(domain.UserRole); ok && role == domain.RoleAdmin {
			return preview
		}
	}
	return id
}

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

func (s *SkinRuntime) resolveSkin(r *http.Request, routeType string) (*skin.Manifest, string) {
	requested := s.activeSkinID(r)
	if m := s.loadManifest(requested); m != nil && m.SupportsRoute(routeType) {
		if ok, _ := m.Compatible(); ok {
			return m, requested
		}
	}
	if requested != skin.DefaultSkinID {
		if d := s.loadManifest(skin.DefaultSkinID); d != nil && d.SupportsRoute(routeType) {
			if ok, _ := d.Compatible(); ok {
				return d, requested
			}
		}
	}
	return nil, requested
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

	_, app := s.cfg.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	activeID, _ := theme["skin"].(string)
	if activeID == "" {
		activeID = skin.DefaultSkinID
	}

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

func (s *SkinRuntime) buildBoot(r *http.Request, skinID string, routeType string) map[string]any {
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

	lang := "en-US"
	if al := r.Header.Get("Accept-Language"); strings.HasPrefix(strings.ToLower(al), "zh") {
		lang = "zh-CN"
	}

	return map[string]any{
		"app_name":                     app.Name,
		"site_description":             app.SiteDescription,
		"favicon_url":                  app.FaviconURL,
		"allow_guest_upload":           app.AllowGuestUpload,
		"guest_capacity_bytes":         app.GuestCapacityBytes,
		"guest_image_ttl":              app.GuestImageTTL.String(),
		"default_image_ttl":            app.DefaultImageTTL.String(),
		"allow_registration":           app.AllowRegistration,
		"allow_oauth_registration":     app.AllowOauthRegistration,
		"require_email_verification":   app.RequireEmailVerification,
		"oauth_providers":              s.cfg.OAuthProviderList(),
		"footer_text_1":                app.FooterText1,
		"footer_link_1":                app.FooterLink1,
		"footer_text_2":                app.FooterText2,
		"footer_link_2":                app.FooterLink2,
		"show_powered_by":              app.ShowPoweredBy,
		"show_login_link":              app.ShowLoginLink,
		"guest_upload_notice_title":    app.GuestUploadNoticeTitle,
		"guest_upload_notice_subtitle": app.GuestUploadNoticeSubtitle,
		"base_url":                     server.BaseURL,
		"mode":                         mode,
		"accent_color":                 accent,
		"ambient_color":                ambient,
		"skin":                         skinID,
		"route":                        routeType,
		"skin_api":                     skin.CurrentAPIVersion,
		"locale":                       lang,
		"setup_required":               s.setupRequired(r),
	}
}

func (s *SkinRuntime) setupRequired(r *http.Request) bool {
	if s.db == nil {
		return false
	}
	count, err := s.db.CountUsers(r.Context())
	return err == nil && count == 0
}

func (s *SkinRuntime) ServeKit(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/javascript; charset=utf-8")
	w.Header().Set("Cache-Control", "no-cache")
	http.ServeContent(w, r, "v1.js", time.Time{}, bytes.NewReader(skin.KitV1JS))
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
		if count, err := s.db.CountUsers(r.Context()); err == nil && count == 0 {
			http.Redirect(w, r, "/setup", http.StatusFound)
			return
		}
	}

	m, requestedID := s.resolveSkin(r, routeType)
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

	body := string(raw)
	bootJSON, _ := json.Marshal(s.buildBoot(r, m.ID, routeType))

	var head strings.Builder
	fmt.Fprintf(&head, `<base href="/skins/%s/">`, html.EscapeString(m.ID))
	head.WriteString(`<script>window.__PF_BOOT__=`)
	head.Write(bootJSON)
	head.WriteString(`;</script>`)
	if m.ID == skin.DefaultSkinID {
		_, app := s.cfg.RuntimeSnapshot()
		head.WriteString(buildThemeHeadTags(app.ThemeConfig))
	}
	head.WriteString(`<script src="/_skin-kit/v1.js"></script>`)

	title := ""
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
	if title != "" {
		titleTag := "<title>" + html.EscapeString(title) + "</title>"
		if titleTagRe.MatchString(body) {
			body = titleTagRe.ReplaceAllString(body, titleTag)
		} else {
			body = strings.Replace(body, "</head>", titleTag+"</head>", 1)
		}
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(http.StatusOK)
	if r.Method != http.MethodHead {
		_, _ = io.Copy(w, strings.NewReader(body))
	}
}

func (s *SkinRuntime) injectImageOG(w http.ResponseWriter, head *strings.Builder, r *http.Request, key string) string {
	_, app := s.cfg.RuntimeSnapshot()
	server := s.cfg.ServerSnapshot()
	baseURL := strings.TrimRight(server.BaseURL, "/")
	if baseURL == "" {
		scheme := "http"
		if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
			scheme = "https"
		}
		baseURL = scheme + "://" + r.Host
	}

	siteName := app.Name
	if siteName == "" {
		siteName = "PicFast"
	}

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
	title := img.OriginName
	if title == "" {
		title = key
	}
	desc := fmt.Sprintf("%d × %d · %s", img.Width, img.Height, img.Extension)
	if app.SiteDescription != "" {
		desc = app.SiteDescription
	}
	fmt.Fprintf(head, `<meta property="og:site_name" content="%s">`, html.EscapeString(siteName))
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
