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

func (h *SkinAdminHandler) List(w http.ResponseWriter, r *http.Request) {
	Success(w, map[string]any{
		"items":       h.runtime.ListSkins(),
		"active_skin": h.activeSkin(),
		"skin_api":    skin.CurrentAPIVersion,
	})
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
	Success(w, map[string]any{"active_skin": id, "skins": h.runtime.ListSkins()})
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
	defer file.Close()

	tmp, err := os.CreateTemp("", "picfast-skin-upload-*.zip")
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to create temp file")
		return
	}
	tmpPath := tmp.Name()
	defer os.Remove(tmpPath)

	if _, err := io.Copy(tmp, file); err != nil {
		tmp.Close()
		Fail(w, http.StatusInternalServerError, "failed to store uploaded zip")
		return
	}
	tmp.Close()

	m, err := skin.InstallZip(tmpPath, h.runtime.skinsDir, h.runtime.bundledSkinIDs()...)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	writeAuditLog(h.settings.queries, r, "admin.skin.install", "skin", m.ID, m.Name, map[string]any{
		"version": m.Version,
	})
	Success(w, map[string]any{"skin": m, "items": h.runtime.ListSkins()})
}

func (h *SkinAdminHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if id == "" || h.runtime.isBundledSkin(id) || !skin.IDPattern.MatchString(id) {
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
	Success(w, map[string]any{
		"items":       h.runtime.ListSkins(),
		"active_skin": h.activeSkin(),
	})
}
