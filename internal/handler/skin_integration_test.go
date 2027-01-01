package handler_test

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/handler"
	"github.com/atbeta/picfast/internal/router"
	"github.com/atbeta/picfast/internal/testutil"
	"github.com/prometheus/client_golang/prometheus"
)

func buildSkinZip(t *testing.T, files map[string]string) *bytes.Buffer {
	t.Helper()
	buf := &bytes.Buffer{}
	zw := zip.NewWriter(buf)
	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf
}

func uploadSkinZip(t *testing.T, env *testEnv, adminID, groupID int64, zipBuf *bytes.Buffer, token string) *httptestResponse {
	t.Helper()
	var body bytes.Buffer
	mw := multipart.NewWriter(&body)
	part, err := mw.CreateFormFile("file", "skin.zip")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := io.Copy(part, zipBuf); err != nil {
		t.Fatal(err)
	}
	_ = mw.Close()

	req, err := http.NewRequest(http.MethodPost, "/api/v1/admin/skins/install", &body)
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Content-Type", mw.FormDataContentType())
	if token == "" {
		token = env.generateToken(t, adminID, domain.RoleAdmin, groupID)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	rec := doReq(env.Router, req)
	return &httptestResponse{code: rec.Code, body: rec.Body.String()}
}

type httptestResponse struct {
	code int
	body string
}

func newSkinWebEnv(t *testing.T) (*testEnv, string, string) {
	t.Helper()
	env := newTestEnv(t)
	skinsDir := t.TempDir()
	env.Config.Server.SkinsDir = skinsDir

	webDir := t.TempDir()
	officialHTML := `<!doctype html><html><head><title>PicFast</title></head><body><div id="root"></div><script type="module" src="/assets/main-official.js"></script></body></html>`
	if err := os.WriteFile(filepath.Join(webDir, "index.html"), []byte(officialHTML), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Join(webDir, "assets"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(webDir, "assets", "main-official.js"), []byte("console.log('official')"), 0o644); err != nil {
		t.Fatal(err)
	}

	defaultDir := filepath.Join(webDir, "skins", "default")
	if err := os.MkdirAll(defaultDir, 0o755); err != nil {
		t.Fatal(err)
	}
	defaultManifest := "id: default\nname: Default\nmin_skin_api: 1\nroutes: [home, gallery, upload, albums, tags, image]\n"
	if err := os.WriteFile(filepath.Join(defaultDir, "skin.yaml"), []byte(defaultManifest), 0o644); err != nil {
		t.Fatal(err)
	}
	defaultHTML := `<!doctype html><html><head><title>DefaultSkin</title></head><body><div id="skin-root">default-marker</div><script type="module" src="/assets/defaultSkin-hash.js"></script></body></html>`
	if err := os.WriteFile(filepath.Join(defaultDir, "index.html"), []byte(defaultHTML), 0o644); err != nil {
		t.Fatal(err)
	}

	env.Router, _ = router.New(env.DB, env.Pool, env.Config, env.JWT, handler.NewSPAHandler(os.DirFS(webDir), webDir, env.Config), env.MailSender, nil)
	return env, webDir, skinsDir
}

func TestSkinSetupRedirectsHomeWhenNoUsers(t *testing.T) {
	env, _, _ := newSkinWebEnv(t)
	rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "/setup" {
		t.Fatalf("expected 302 to /setup, got %d %s", rec.Code, rec.Header().Get("Location"))
	}
}

func skinFallbackCount(t *testing.T, reason string) float64 {
	t.Helper()
	families, err := prometheus.DefaultGatherer.Gather()
	if err != nil {
		t.Fatal(err)
	}
	for _, family := range families {
		if family.GetName() != "picfast_skin_fallbacks_total" {
			continue
		}
		for _, m := range family.Metric {
			if len(m.Label) == 1 && m.Label[0].GetValue() == reason {
				return m.GetCounter().GetValue()
			}
		}
	}
	return 0
}

func TestSkinDispatchFallbackPreviewAndOfficialExemptions(t *testing.T) {
	env, _, skinsDir := newSkinWebEnv(t)
	group, _, user := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin2@example.com", "password123", string(domain.RoleUser))
	makeAdmin(t, env, admin.ID)

	// Set custom_css + dark mode first; skin switching must preserve them.
	saveTheme := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]any{
		"app_name":         "Brand Site",
		"site_description": "A fully branded image library.",
		"favicon_url":      "https://cdn.example.com/favicon.svg",
		"logo_url":         "https://cdn.example.com/logo.svg",
		"logo_dark_url":    "https://cdn.example.com/logo-dark.svg",
		"logo_alt":         "Brand Site logo",
		"show_site_name":   false,
		"interface_config": map[string]any{
			"header_links":   []map[string]any{{"label": "Docs", "url": "/docs"}},
			"footer_links":   []map[string]any{{"label": "Terms", "url": "/terms"}},
			"copyright_text": "© Brand Site",
		},
		"experience_config": map[string]any{
			"home": map[string]any{
				"title":  map[string]string{"en-US": "Welcome Home"},
				"blocks": []map[string]any{{"title": "Block", "body": "Body"}},
			},
		},
		"theme_config": map[string]any{
			"custom_css":    ".pf-marker { color: rgb(1, 2, 3); }",
			"mode":          "dark",
			"accent_color":  "#112233",
			"font_family":   "serif",
			"border_radius": "1rem",
			"content_width": "wide",
			"density":       "compact",
			"motion":        "reduced",
		},
	}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, saveTheme); rec.Code != http.StatusOK {
		t.Fatalf("save theme status = %d body=%s", rec.Code, rec.Body.String())
	}

	// Default skin at / with boot, base and kit injected.
	rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("GET / status = %d", rec.Code)
	}
	body := rec.Body.String()
	for _, want := range []string{"default-marker", `<base href="/skins/default/">`, "window.__PF_BOOT__=", `<script src="/_skin-kit/v1.js"></script>`, "picfast-site-theme", `pf-marker`} {
		if !strings.Contains(body, want) {
			t.Fatalf("GET / missing %q; body: %s", want, body)
		}
	}
	if rec.Header().Get("X-PicFast-Skin") != "default" || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("unexpected headers: %v", rec.Header())
	}

	// Non-skinned official routes always serve official SPA index.
	for _, p := range []string{"/login", "/register", "/settings/account", "/admin", "/reset-password", "/verify-email", "/setup"} {
		r := doReq(env.Router, newJSONReq(t, http.MethodGet, p, nil))
		if r.Code != http.StatusOK || !strings.Contains(r.Body.String(), `id="root"`) || strings.Contains(r.Body.String(), `id="skin-root"`) {
			t.Fatalf("official path %s not served by official SPA: code=%d body=%s", p, r.Code, r.Body.String())
		}
		if r.Header().Get("X-PicFast-Skin") != "" {
			t.Fatalf("official path %s must not have X-PicFast-Skin header", p)
		}
	}

	// Legacy /console/* 302 redirects.
	redirects := map[string]string{
		"/console/images":              "/gallery",
		"/console/upload":              "/upload",
		"/console/webhooks/42?tab=log": "/settings/webhooks/42?tab=log",
		"/console/admin/users":         "/admin/users",
		"/console/admin/appearance":    "/admin/appearance",
	}
	for from, wantLoc := range redirects {
		r := doReq(env.Router, newJSONReq(t, http.MethodGet, from, nil))
		if r.Code != http.StatusFound || r.Header().Get("Location") != wantLoc {
			t.Fatalf("redirect %s = %d %q, want %q", from, r.Code, r.Header().Get("Location"), wantLoc)
		}
	}

	// kit and skin asset serving.
	kitRec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/_skin-kit/v1.js", nil))
	if kitRec.Code != http.StatusOK || !strings.Contains(kitRec.Body.String(), "window.PicFastKit") {
		t.Fatalf("kit script not served: %d", kitRec.Code)
	}

	// Install a third-party skin implementing only `home`.
	zipBuf := buildSkinZip(t, map[string]string{
		"skin.yaml":  "id: stained\nname: Stained\nmin_skin_api: 1\nroutes: [home]\nsettings:\n  - {key: tagline, label: Tagline, type: text, default: Hello}\n  - {key: compact, label: Compact, type: boolean, default: false}\n",
		"index.html": `<!doctype html><html><head></head><body><div id="skin-root">stained-skin-marker</div></body></html>`,
		"style.css":  "body { background: #123456; }",
	})
	inst := uploadSkinZip(t, env, admin.ID, group.ID, zipBuf, "")
	if inst.code != http.StatusOK {
		t.Fatalf("install skin failed: code=%d body=%s", inst.code, inst.body)
	}

	actReq := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/active", map[string]any{"skin": "stained"}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, actReq); rec.Code != http.StatusOK {
		t.Fatalf("activate skin failed: %d %s", rec.Code, rec.Body.String())
	}

	settingsReq := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/settings", map[string]any{"settings": map[string]any{"tagline": "Custom", "compact": true}}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, settingsReq); rec.Code != http.StatusOK {
		t.Fatalf("save skin settings failed: %d %s", rec.Code, rec.Body.String())
	}
	badSettings := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/settings", map[string]any{"settings": map[string]any{"unknown": true}}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, badSettings); rec.Code != http.StatusBadRequest {
		t.Fatalf("unknown skin setting status = %d, want 400", rec.Code)
	}

	// Home served by third-party skin with the same site theme controls as default.
	rec = doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	body = rec.Body.String()
	if rec.Header().Get("X-PicFast-Skin") != "stained" || !strings.Contains(body, "stained-skin-marker") || !strings.Contains(body, "pf-marker") {
		t.Fatalf("third-party skin dispatch/custom_css scope wrong: %s", body)
	}
	for _, want := range []string{
		`<title>Brand Site</title>`,
		`<meta name="description" content="A fully branded image library.">`,
		`<meta property="og:title" content="Brand Site">`,
		`<link rel="canonical" href="http://localhost:0/">`,
		`<link rel="icon" href="https://cdn.example.com/favicon.svg">`,
		`"logo_url":"https://cdn.example.com/logo.svg"`,
		`"logo_dark_url":"https://cdn.example.com/logo-dark.svg"`,
		`"show_site_name":false`,
		`"header_links":[{"label":"Docs","url":"/docs"}]`,
		`"footer_links":[{"label":"Terms","url":"/terms"}]`,
		`"copyright_text":"© Brand Site"`,
		`"tagline":"Custom"`,
		`"compact":true`,
		`--accent: #112233`,
		`--pink: #112233`,
		`--pf-content-max: 1680px`,
		`font-family: Georgia`,
		`"title":{"en-US":"Welcome Home"}`,
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("third-party branded page missing %q; body: %s", want, body)
		}
	}

	// Unimplemented route falls back to default skin.
	before := skinFallbackCount(t, "unsupported_route")
	rec = doReq(env.Router, newJSONReq(t, http.MethodGet, "/gallery", nil))
	if skinFallbackCount(t, "unsupported_route") != before+1 {
		t.Fatal("missing unsupported route metric")
	}
	preview := env.authReq(t, http.MethodGet, "/gallery?preview_skin=stained", nil, admin.ID, domain.RoleAdmin, group.ID)
	if r := doReq(env.Router, preview); r.Header().Get("X-PicFast-Skin-Fallback") != "stained" || skinFallbackCount(t, "unsupported_route") != before+1 {
		t.Fatal("preview must not affect live fallback count")
	}
	if rec.Header().Get("X-PicFast-Skin") != "default" || rec.Header().Get("X-PicFast-Skin-Fallback") != "stained" || !strings.Contains(rec.Body.String(), "default-marker") {
		t.Fatalf("expected fallback to default on /gallery, headers=%v body=%s", rec.Header(), rec.Body.String())
	}

	if !strings.Contains(rec.Body.String(), `"external_routes":["home"]`) {
		t.Fatalf("fallback must send navigation for declared routes back to the server")
	}

	// Skin assets work and skin.yaml / dotfiles are blocked.
	assetRec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/skins/stained/style.css", nil))
	if assetRec.Code != http.StatusOK || !strings.Contains(assetRec.Body.String(), "#123456") || assetRec.Header().Get("Cache-Control") != "no-cache" {
		t.Fatalf("asset serve failed: code=%d headers=%v body=%s", assetRec.Code, assetRec.Header(), assetRec.Body.String())
	}
	if r := doReq(env.Router, newJSONReq(t, http.MethodGet, "/skins/stained/skin.yaml", nil)); r.Code != http.StatusNotFound {
		t.Fatalf("skin.yaml should not be served over HTTP: %d", r.Code)
	}

	// Switch back to default and verify custom_css + mode preserved on default skin.
	resetReq := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/active", map[string]any{"skin": "default"}, admin.ID, domain.RoleAdmin, group.ID)
	doReq(env.Router, resetReq)
	rec = doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if !strings.Contains(rec.Body.String(), "pf-marker") || rec.Header().Get("X-PicFast-Skin") != "default" {
		t.Fatalf("default skin custom_css lost or not applied: %s", rec.Body.String())
	}

	// Guest preview_skin is ignored; admin preview_skin works.
	prevGuest := doReq(env.Router, newJSONReq(t, http.MethodGet, "/?preview_skin=stained", nil))
	if prevGuest.Header().Get("X-PicFast-Skin") != "default" {
		t.Fatalf("guest must not preview skins without auth")
	}
	prevAdminReq := newJSONReq(t, http.MethodGet, "/?preview_skin=stained", nil)
	prevAdminReq.Header.Set("Authorization", "Bearer "+env.generateToken(t, admin.ID, domain.RoleAdmin, group.ID))
	prevAdmin := doReq(env.Router, prevAdminReq)
	if prevAdmin.Header().Get("X-PicFast-Skin") != "stained" {
		t.Fatalf("admin preview_skin should serve previewed skin, got %s", prevAdmin.Header().Get("X-PicFast-Skin"))
	}

	// Incompatible skin automatically falls back to default.
	badDir := filepath.Join(skinsDir, "future-skin")
	if err := os.MkdirAll(badDir, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(badDir, "skin.yaml"), []byte("id: future-skin\nname: Future\nmin_skin_api: 99\nroutes: [home]\n"), 0o644)
	_ = os.WriteFile(filepath.Join(badDir, "index.html"), []byte("<html><body>future</body></html>"), 0o644)
	actFuture := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/active", map[string]any{"skin": "future-skin"}, admin.ID, domain.RoleAdmin, group.ID)
	if r := doReq(env.Router, actFuture); r.Code != http.StatusOK {
		t.Fatalf("activate future skin status=%d body=%s", r.Code, r.Body.String())
	}
	before = skinFallbackCount(t, "incompatible")
	fut := doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if skinFallbackCount(t, "incompatible") != before+1 {
		t.Fatal("missing incompatible skin metric")
	}
	if fut.Header().Get("X-PicFast-Skin") != "default" || fut.Header().Get("X-PicFast-Skin-Fallback") != "future-skin" {
		t.Fatalf("incompatible skin should fall back to default, headers=%v", fut.Header())
	}

	// Malicious zip rejected (zip slip and default overwrite).
	slipZip := buildSkinZip(t, map[string]string{
		"../evil.txt": "x",
		"skin.yaml":   "id: slip\nroutes: [home]\n",
	})
	if res := uploadSkinZip(t, env, admin.ID, group.ID, slipZip, ""); res.code != http.StatusBadRequest {
		t.Fatalf("zip slip must be rejected, got %d", res.code)
	}
	overwriteDefault := buildSkinZip(t, map[string]string{
		"skin.yaml":  "id: default\nroutes: [home]\n",
		"index.html": "<html>evil</html>",
	})
	if res := uploadSkinZip(t, env, admin.ID, group.ID, overwriteDefault, ""); res.code != http.StatusBadRequest {
		t.Fatalf("overwriting default must be rejected, got %d", res.code)
	}

	// Non-admin cannot call skin admin APIs.
	nonAdminReq := env.authReq(t, http.MethodGet, "/api/v1/admin/skins", nil, user.ID, domain.RoleUser, group.ID)
	if r := doReq(env.Router, nonAdminReq); r.Code != http.StatusForbidden {
		t.Fatalf("non-admin skins list status = %d, want 403", r.Code)
	}
}

func TestOfficialSkinPackageParityWithThirdParty(t *testing.T) {
	env, webDir, _ := newSkinWebEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "official-admin@example.com", "password123", string(domain.RoleUser))
	makeAdmin(t, env, admin.ID)

	officialDir := filepath.Join(webDir, "official-skins")
	if err := os.MkdirAll(officialDir, 0o755); err != nil {
		t.Fatal(err)
	}
	pkgZip := buildSkinZip(t, map[string]string{
		"skin.yaml":   "id: pop\nname: Pop\nversion: 1.0.0\nmin_skin_api: 1\nroutes: [home, gallery]\npreview: preview.jpg\n",
		"index.html":  "<html><body>pop-official-marker</body></html>",
		"preview.jpg": "fake-jpeg-bytes",
	})
	if err := os.WriteFile(filepath.Join(officialDir, "pop.zip"), pkgZip.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(officialDir, "pop.jpg"), []byte("fake-jpeg-bytes"), 0o644)

	type listSnap struct {
		itemCount     int
		popItem       map[string]any
		officialCount int
		popPkg        map[string]any
	}
	parseList := func() listSnap {
		t.Helper()
		req := env.authReq(t, http.MethodGet, "/api/v1/admin/skins", nil, admin.ID, domain.RoleAdmin, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("list skins status %d", rec.Code)
		}
		var body struct {
			Data struct {
				Items    []map[string]any `json:"items"`
				Official []map[string]any `json:"official"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
			t.Fatal(err)
		}
		find := func(list []map[string]any, id string) map[string]any {
			for _, m := range list {
				if m["id"] == id {
					return m
				}
			}
			return nil
		}
		return listSnap{itemCount: len(body.Data.Items), popItem: find(body.Data.Items, "pop"), officialCount: len(body.Data.Official), popPkg: find(body.Data.Official, "pop")}
	}

	// Only default preinstalled; pop offered as downloadable/installable package.
	s := parseList()
	if s.itemCount != 1 || s.popItem != nil {
		t.Fatalf("official skin must NOT be preinstalled: %+v", s.popItem)
	}
	popPkg := s.popPkg
	if popPkg == nil || popPkg["installed"] != false || popPkg["download_url"] != "/official-skins/pop.zip" || popPkg["preview_url"] != "/official-skins/pop.jpg" {
		t.Fatalf("official package metadata wrong: %+v", popPkg)
	}

	// Public download of zip and preview image works.
	zipDl := doReq(env.Router, newJSONReq(t, http.MethodGet, "/official-skins/pop.zip", nil))
	if zipDl.Code != http.StatusOK || zipDl.Header().Get("Content-Type") != "application/zip" {
		t.Fatalf("official zip download failed: %d %s", zipDl.Code, zipDl.Header().Get("Content-Type"))
	}
	pv := doReq(env.Router, newJSONReq(t, http.MethodGet, "/official-skins/pop.jpg", nil))
	if pv.Code != http.StatusOK || pv.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("official preview download failed: %d", pv.Code)
	}
	if bad := doReq(env.Router, newJSONReq(t, http.MethodGet, "/official-skins/pop.txt", nil)); bad.Code != http.StatusNotFound {
		t.Fatalf("unexpected official file extension must 404: %d", bad.Code)
	}

	// Quick install via official package endpoint.
	qi := env.authReq(t, http.MethodPost, "/api/v1/admin/skins/install-official", map[string]any{"id": "pop"}, admin.ID, domain.RoleAdmin, group.ID)
	if r := doReq(env.Router, qi); r.Code != http.StatusOK {
		t.Fatalf("quick install official failed: %d %s", r.Code, r.Body.String())
	}
	s = parseList()
	popItem := s.popItem
	if popItem == nil || popItem["builtin"] != false {
		t.Fatalf("installed official skin must have builtin=false like third-party: %+v", popItem)
	}
	if s.popPkg["installed"] != true {
		t.Fatalf("official package should now show installed=true")
	}

	// Bad ids rejected.
	for _, badID := range []string{"../evil", "default", "missing-skin"} {
		b := env.authReq(t, http.MethodPost, "/api/v1/admin/skins/install-official", map[string]any{"id": badID}, admin.ID, domain.RoleAdmin, group.ID)
		if r := doReq(env.Router, b); r.Code == http.StatusOK {
			t.Fatalf("install-official %q must not succeed", badID)
		}
	}

	// Activate and serve from skins_dir.
	act := env.authReq(t, http.MethodPut, "/api/v1/admin/skins/active", map[string]any{"skin": "pop"}, admin.ID, domain.RoleAdmin, group.ID)
	doReq(env.Router, act)
	home := doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if !strings.Contains(home.Body.String(), "pop-official-marker") || home.Header().Get("X-Picfast-Skin") != "pop" {
		t.Fatalf("installed official skin not served: %s", home.Body.String())
	}

	// Reinstall/overwrite via regular third-party zip upload works (update parity).
	updateZip := buildSkinZip(t, map[string]string{
		"skin.yaml":  "id: pop\nname: Pop\nversion: 1.0.1\nroutes: [home]\n",
		"index.html": "<html><body>pop-v101</body></html>",
	})
	if res := uploadSkinZip(t, env, admin.ID, group.ID, updateZip, ""); res.code != http.StatusOK {
		t.Fatalf("reinstalling official skin via zip must succeed: %d %s", res.code, res.body)
	}
	s = parseList()
	if s.popPkg["update_available"] != false || s.popPkg["installed_newer"] != true {
		t.Fatalf("older official package offered as an update: %+v", s.popPkg)
	}

	// Delete installed official skin just like third-party, auto-reset active skin.
	del := env.authReq(t, http.MethodDelete, "/api/v1/admin/skins/pop", nil, admin.ID, domain.RoleAdmin, group.ID)
	delRec := doReq(env.Router, del)
	if delRec.Code != http.StatusOK {
		t.Fatalf("uninstalling installed official skin failed: %d %s", delRec.Code, delRec.Body.String())
	}
	s = parseList()
	if s.popItem != nil || s.itemCount != 1 || s.popPkg["installed"] != false {
		t.Fatalf("official skin not cleanly uninstalled: %+v", s.popItem)
	}
	afterDelHome := doReq(env.Router, newJSONReq(t, http.MethodGet, "/", nil))
	if afterDelHome.Header().Get("X-Picfast-Skin") != "default" {
		t.Fatalf("after uninstall active skin must fall back to default")
	}
}

func TestSkinOGInjectionRespectsPrivacy(t *testing.T) {
	env, _, _ := newSkinWebEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)

	upPub := uploadReqWithFields(t, "/api/v1/images", "public-og.png", pngBytes(), map[string]string{"permission": "1"})
	upPub.Header.Set("Authorization", "Bearer "+token)
	pubRec := doReq(env.Router, upPub)
	if pubRec.Code != http.StatusCreated && pubRec.Code != http.StatusOK {
		t.Fatalf("public upload failed: %d %s", pubRec.Code, pubRec.Body.String())
	}
	var pubBody struct {
		Data struct {
			Key string `json:"key"`
		} `json:"data"`
	}
	if err := json.Unmarshal(pubRec.Body.Bytes(), &pubBody); err != nil {
		t.Fatal(err)
	}

	upPriv := uploadReqWithFields(t, "/api/v1/images", "secret-private-name.png", pngBytes(), map[string]string{"permission": "0"})
	upPriv.Header.Set("Authorization", "Bearer "+token)
	privRec := doReq(env.Router, upPriv)
	if privRec.Code != http.StatusCreated && privRec.Code != http.StatusOK {
		t.Fatalf("private upload failed: %d %s", privRec.Code, privRec.Body.String())
	}
	var privBody struct {
		Data struct {
			Key string `json:"key"`
		} `json:"data"`
	}
	if err := json.Unmarshal(privRec.Body.Bytes(), &privBody); err != nil {
		t.Fatal(err)
	}

	// Public image gets OG meta for anonymous crawlers, using lightweight thumbnail rather than original.
	pubPage := doReq(env.Router, newJSONReq(t, http.MethodGet, "/images/"+pubBody.Data.Key, nil))
	if !strings.Contains(pubPage.Body.String(), `<meta property="og:image" content="`) || !strings.Contains(pubPage.Body.String(), "/t/") || strings.Contains(pubPage.Body.String(), `content="`+strings.TrimRight(env.Config.Server.BaseURL, "/")+"/i/"+pubBody.Data.Key+".png\"") {
		t.Fatalf("public image page missing thumbnail og:image: %s", pubPage.Body.String())
	}

	// Private image does not leak og:image or origin name to anonymous.
	privPage := doReq(env.Router, newJSONReq(t, http.MethodGet, "/images/"+privBody.Data.Key, nil))
	privHTML := privPage.Body.String()
	if strings.Contains(privHTML, "og:image") || strings.Contains(privHTML, "secret-private-name") || !strings.Contains(privHTML, "noindex") {
		t.Fatalf("private image OG leaked data: %s", privHTML)
	}

	// Owner sees OG meta on their own private image.
	ownerReq := newJSONReq(t, http.MethodGet, "/images/"+privBody.Data.Key, nil)
	ownerReq.Header.Set("Authorization", "Bearer "+token)
	ownerPage := doReq(env.Router, ownerReq)
	if !strings.Contains(ownerPage.Body.String(), "og:image") {
		t.Fatalf("owner should see OG meta for own image")
	}

	// Public API endpoint works anonymously for public image, 404 for private.
	pubAPI := doReq(env.Router, newJSONReq(t, http.MethodGet, "/api/v1/public/images/"+pubBody.Data.Key, nil))
	if pubAPI.Code != http.StatusOK {
		t.Fatalf("public image API anonymous status = %d", pubAPI.Code)
	}
	privAPI := doReq(env.Router, newJSONReq(t, http.MethodGet, "/api/v1/public/images/"+privBody.Data.Key, nil))
	if privAPI.Code != http.StatusNotFound {
		t.Fatalf("private image API anonymous status = %d, want 404", privAPI.Code)
	}
}

func TestMissingOfficialSkinStaysUninstalledOnStartup(t *testing.T) {
	env, webDir, skinsDir := newSkinWebEnv(t)
	env.Config.App.ThemeConfig = json.RawMessage(`{"skin":"pixel"}`)
	packages := filepath.Join(webDir, "official-skins")
	if err := os.Mkdir(packages, 0o755); err != nil {
		t.Fatal(err)
	}
	pkg := buildSkinZip(t, map[string]string{
		"skin.yaml":  "id: pixel\nroutes: [gallery]\n",
		"index.html": "<html><head></head><body>pixel</body></html>",
	})
	if err := os.WriteFile(filepath.Join(packages, "pixel.zip"), pkg.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}

	rt := handler.NewSkinRuntime(env.Config, nil, webDir, nil)
	rec := doReq(http.HandlerFunc(rt.ServePage), newJSONReq(t, http.MethodGet, "/gallery", nil))
	if rec.Header().Get("X-PicFast-Skin") != "default" || rec.Header().Get("X-PicFast-Skin-Fallback") != "pixel" {
		t.Fatalf("expected temporary fallback from pixel to default, got %v", rec.Header())
	}
	if items := rt.OfficialPackages(); len(items) != 1 || items[0]["id"] != "pixel" || items[0]["installed"] != false {
		t.Fatalf("pixel should still be available for manual installation: %+v", items)
	}
	if entries, err := os.ReadDir(skinsDir); err != nil || len(entries) != 0 {
		t.Fatalf("unexpected change to skins directory: %v, %v", entries, err)
	}
}
