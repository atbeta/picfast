package handler

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"

	"github.com/atbeta/picfast/internal/skin"
	"github.com/go-chi/chi/v5"
	"golang.org/x/mod/semver"
)

type SkinAdminHandler struct {
	runtime     *SkinRuntime
	settings    *AdminSettingHandler
	registry    *skin.RegistryClient
	registryErr string
	registryURL string
}

func NewSkinAdminHandler(rt *SkinRuntime, settings *AdminSettingHandler) *SkinAdminHandler {
	rawURL := os.Getenv("PICFAST_THEME_REGISTRY_URL")
	var hosts []string
	if raw := os.Getenv("PICFAST_THEME_REGISTRY_HOSTS"); raw != "" {
		hosts = strings.Split(raw, ",")
	}
	registry, err := skin.NewRegistryClient(rawURL, hosts)
	h := &SkinAdminHandler{runtime: rt, settings: settings, registry: registry, registryURL: rawURL}
	if err != nil {
		h.registryErr = err.Error()
	}
	return h
}

// Match both "1.2.3" and "v1.2.3". Legacy manifests may have arbitrary labels.
func compareSkinVersions(a, b string) (int, bool) {
	a = "v" + strings.TrimPrefix(a, "v")
	b = "v" + strings.TrimPrefix(b, "v")
	if !semver.IsValid(a) || !semver.IsValid(b) {
		return 0, false
	}
	return semver.Compare(a, b), true
}

func setInstalledVersion(item map[string]any, available, installed string) {
	cmp, valid := compareSkinVersions(available, installed)
	item["installed"] = true
	item["installed_version"] = installed
	item["installed_newer"] = cmp < 0
	item["update_available"] = cmp > 0 || (!valid && installed != available)
}

func (h *SkinAdminHandler) registryPayload(official []map[string]any) map[string]any {
	source := h.registryURL
	if source == "" {
		source = skin.DefaultRegistryURL
	}
	payload := map[string]any{
		"available": false,
		"source":    source,
		"items":     []map[string]any{},
	}
	if h.registryErr != "" {
		payload["error"] = h.registryErr
		return payload
	}
	doc, stale, err := h.registry.Get(context.Background())
	if err != nil {
		payload["error"] = err.Error()
	}
	if doc == nil {
		return payload
	}
	payload["available"] = true
	payload["stale"] = stale
	// Keep custom catalogs independent. The official site may lag a new build.
	bundled := make(map[string]string)
	if source == skin.DefaultRegistryURL {
		for _, pkg := range official {
			if pkg["compatible"] == true && (pkg["installed"] == false || pkg["update_available"] == true) {
				bundled[pkg["id"].(string)] = pkg["version"].(string)
			}
		}
	}
	items := make([]map[string]any, 0, len(doc.Skins))
	for _, item := range doc.Skins {
		compatible := item.MinSkinAPI <= skin.CurrentAPIVersion && item.MaxSkinAPI >= skin.CurrentAPIVersion
		entry := map[string]any{
			"id": item.ID, "name": item.Name, "description": item.Description,
			"version": item.Version, "min_skin_api": item.MinSkinAPI, "max_skin_api": item.MaxSkinAPI,
			"routes": item.Routes, "capabilities": item.Capabilities, "preview_url": item.PreviewURL,
			"download_url": item.DownloadURL, "manifest_url": item.ManifestURL, "detail_url": item.DetailURL,
			"source_url": item.SourceURL, "sha256": item.SHA256, "style": item.Style, "tagline": item.Tagline,
			"featured": item.Featured, "tags": item.Tags, "compatible": compatible,
			"installed": false, "update_available": false,
		}
		if !compatible {
			entry["incompatible_reason"] = "requires a different skin API version"
		}
		if installed := h.runtime.loadManifest(item.ID); installed != nil {
			setInstalledVersion(entry, item.Version, installed.Version)
		}
		if cmp, _ := compareSkinVersions(bundled[item.ID], item.Version); cmp > 0 {
			entry["newer_bundled_version"] = bundled[item.ID]
		}
		items = append(items, entry)
	}
	payload["items"] = items
	return payload
}

func (h *SkinAdminHandler) listPayload() map[string]any {
	official := h.runtime.OfficialPackages()
	_, app := h.settings.config.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	skinSettings := theme["skin_settings"]
	if skinSettings == nil {
		skinSettings = map[string]any{}
	}
	return map[string]any{
		"items":         h.runtime.ListSkins(),
		"official":      official,
		"registry":      h.registryPayload(official),
		"active_skin":   h.runtime.configuredSkinID(),
		"skin_settings": skinSettings,
		"skin_api":      skin.CurrentAPIVersion,
	}
}

func (h *SkinAdminHandler) List(w http.ResponseWriter, r *http.Request) {
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) UpdateSettings(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Settings json.RawMessage `json:"settings"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	id := h.runtime.configuredSkinID()
	manifest := h.runtime.loadManifest(id)
	if manifest == nil {
		Fail(w, http.StatusNotFound, "active skin not found")
		return
	}
	values, err := skin.ValidateSettings(manifest.Settings, req.Settings)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	_, app := h.settings.config.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	all, _ := theme["skin_settings"].(map[string]any)
	if all == nil {
		all = map[string]any{}
	}
	all[id] = values
	theme["skin_settings"] = all
	raw, _ := json.Marshal(theme)
	server, draft := h.settings.config.RuntimeSnapshot()
	draft.ThemeConfig = raw
	if err := h.settings.persist(r.Context(), server, draft, nil); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to persist settings")
		return
	}
	writeAuditLog(h.settings.queries, r, "admin.skin.settings", "skin", id, manifest.Name, map[string]any{"settings": values})
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) RefreshRegistry(w http.ResponseWriter, r *http.Request) {
	doc, _, err := h.registry.Refresh(r.Context())
	if doc == nil && err != nil {
		Fail(w, http.StatusBadGateway, err.Error())
		return
	}
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) InstallOfficial(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || !skin.IDPattern.MatchString(req.ID) || req.ID == skin.DefaultSkinID {
		Fail(w, http.StatusBadRequest, "invalid official skin id")
		return
	}
	zipPath := h.runtime.officialZipPath(req.ID)
	if zipPath == "" {
		Fail(w, http.StatusNotFound, "official skin package not found")
		return
	}
	m, err := skin.InstallZip(zipPath, h.runtime.skinsDir)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeAuditLog(h.settings.queries, r, "admin.skin.install_official", "skin", m.ID, m.Name, map[string]any{
		"version": m.Version,
	})
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) InstallRemote(w http.ResponseWriter, r *http.Request) {
	var req struct {
		ID string `json:"id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || !skin.IDPattern.MatchString(req.ID) || req.ID == skin.DefaultSkinID {
		Fail(w, http.StatusBadRequest, "invalid registry skin id")
		return
	}
	if h.registryErr != "" {
		Fail(w, http.StatusBadGateway, h.registryErr)
		return
	}
	doc, _, err := h.registry.Get(r.Context())
	if err != nil && doc == nil {
		Fail(w, http.StatusBadGateway, "theme registry unavailable: "+err.Error())
		return
	}
	var selected *skin.RegistryItem
	for i := range doc.Skins {
		if doc.Skins[i].ID == req.ID {
			selected = &doc.Skins[i]
			break
		}
	}
	if selected == nil {
		Fail(w, http.StatusNotFound, "registry skin not found")
		return
	}
	if selected.MinSkinAPI > skin.CurrentAPIVersion || selected.MaxSkinAPI < skin.CurrentAPIVersion {
		Fail(w, http.StatusBadRequest, "registry skin requires a different skin API version")
		return
	}
	zipPath, err := h.registry.Download(r.Context(), *selected)
	if err != nil {
		Fail(w, http.StatusBadGateway, err.Error())
		return
	}
	defer func() { _ = os.Remove(zipPath) }()
	m, err := skin.InstallZip(zipPath, h.runtime.skinsDir)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeAuditLog(h.settings.queries, r, "admin.skin.install_remote", "skin", m.ID, m.Name, map[string]any{
		"version": m.Version, "registry": h.registry.SourceURL(), "sha256": selected.SHA256,
	})
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) Activate(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Skin string `json:"skin"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	id := req.Skin
	if id == "" {
		id = skin.DefaultSkinID
	}
	if !skin.IDPattern.MatchString(id) {
		Fail(w, http.StatusBadRequest, "invalid skin id")
		return
	}
	if id != skin.DefaultSkinID && h.runtime.loadManifest(id) == nil {
		Fail(w, http.StatusNotFound, "skin not found")
		return
	}

	_, app := h.settings.config.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	theme["skin"] = id
	raw, _ := json.Marshal(theme)
	if err := h.settings.SaveThemeConfig(r, raw); err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) Install(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, 120<<20)
	if err := r.ParseMultipartForm(32 << 20); err != nil {
		Fail(w, http.StatusBadRequest, "invalid multipart upload or file too large (max 120MB)")
		return
	}
	file, _, err := r.FormFile("file")
	if err != nil {
		Fail(w, http.StatusBadRequest, "zip file field 'file' is required")
		return
	}
	defer func() { _ = file.Close() }()

	tmp, err := os.CreateTemp("", "picfast-skin-upload-*.zip")
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to create temp file")
		return
	}
	tmpPath := tmp.Name()
	defer func() { _ = os.Remove(tmpPath) }()

	if _, err := io.Copy(tmp, file); err != nil {
		_ = tmp.Close()
		Fail(w, http.StatusInternalServerError, "failed to store uploaded zip")
		return
	}
	_ = tmp.Close()

	m, err := skin.InstallZip(tmpPath, h.runtime.skinsDir)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeAuditLog(h.settings.queries, r, "admin.skin.install", "skin", m.ID, m.Name, map[string]any{
		"version": m.Version,
	})
	Success(w, h.listPayload())
}

func (h *SkinAdminHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" || id == skin.DefaultSkinID || !skin.IDPattern.MatchString(id) {
		Fail(w, http.StatusBadRequest, "cannot delete this skin")
		return
	}
	cleanSkinsDir, err := filepath.Abs(h.runtime.skinsDir)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "invalid skins directory")
		return
	}
	target := filepath.Join(cleanSkinsDir, id)
	if filepath.Dir(target) != cleanSkinsDir {
		Fail(w, http.StatusBadRequest, "invalid skin path")
		return
	}
	if info, err := os.Stat(target); err != nil || !info.IsDir() {
		Fail(w, http.StatusNotFound, "skin not found")
		return
	}
	if err := os.RemoveAll(target); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to remove skin")
		return
	}

	wasActive := h.runtime.configuredSkinID() == id
	if wasActive {
		_, app := h.settings.config.RuntimeSnapshot()
		theme := parseThemeConfigMap(app.ThemeConfig)
		theme["skin"] = skin.DefaultSkinID
		raw, _ := json.Marshal(theme)
		if err := h.settings.SaveThemeConfig(r, raw); err != nil {
			Fail(w, http.StatusInternalServerError, "skin removed but failed to reset active skin")
			return
		}
	}

	writeAuditLog(h.settings.queries, r, "admin.skin.delete", "skin", id, id, map[string]any{
		"reset_to_default": wasActive,
	})
	Success(w, h.listPayload())
}
