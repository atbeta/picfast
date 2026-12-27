package handler

import (
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"github.com/atbeta/picfast/internal/skin"
	"github.com/go-chi/chi/v5"
)

type SkinAdminHandler struct {
	runtime  *SkinRuntime
	settings *AdminSettingHandler
}

func NewSkinAdminHandler(rt *SkinRuntime, settings *AdminSettingHandler) *SkinAdminHandler {
	return &SkinAdminHandler{runtime: rt, settings: settings}
}

func (h *SkinAdminHandler) activeSkin() string {
	_, app := h.settings.config.RuntimeSnapshot()
	theme := parseThemeConfigMap(app.ThemeConfig)
	id, _ := theme["skin"].(string)
	if id == "" {
		return skin.DefaultSkinID
	}
	return id
}

func (h *SkinAdminHandler) listPayload() map[string]any {
	return map[string]any{
		"items":       h.runtime.ListSkins(),
		"official":    h.runtime.OfficialPackages(),
		"active_skin": h.activeSkin(),
		"skin_api":    skin.CurrentAPIVersion,
	}
}

func (h *SkinAdminHandler) List(w http.ResponseWriter, r *http.Request) {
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

	wasActive := h.activeSkin() == id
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
