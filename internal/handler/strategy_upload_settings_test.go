package handler_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
)

func strategyRoot(t *testing.T, s sqlc.Strategy) string {
	t.Helper()
	var cfg domain.LocalStrategyConfig
	if err := json.Unmarshal(s.Configs, &cfg); err != nil {
		t.Fatalf("decode strategy configs: %v", err)
	}
	return cfg.Root
}

func setGroupDefaultStrategy(t *testing.T, env *testEnv, group sqlc.Group, strategyID int64) {
	t.Helper()
	var cfg domain.GroupConfig
	if err := json.Unmarshal(group.Configs, &cfg); err != nil {
		t.Fatalf("decode group config: %v", err)
	}
	cfg.DefaultStrategyID = strategyID
	raw, err := json.Marshal(cfg)
	if err != nil {
		t.Fatalf("encode group config: %v", err)
	}
	if _, err := env.DB.UpdateGroup(t.Context(), sqlc.UpdateGroupParams{
		ID:        group.ID,
		Name:      group.Name,
		IsDefault: group.IsDefault,
		IsGuest:   group.IsGuest,
		Configs:   raw,
	}); err != nil {
		t.Fatalf("set default strategy: %v", err)
	}
}

func uploadImage(t *testing.T, env *testEnv, userID, groupID int64, name string) string {
	t.Helper()
	token := env.generateToken(t, userID, domain.RoleUser, groupID)
	req := uploadReq(t, "/api/v1/images", name, validPNG(t), token)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("upload status = %d, want 201; body: %s", rec.Code, rec.Body.String())
	}
	var resp struct {
		Data struct {
			Key string `json:"key"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("decode upload response: %v; body: %s", err, rec.Body.String())
	}
	return resp.Data.Key
}

func createStrategyWithSettings(t *testing.T, env *testEnv, group sqlc.Group, settings json.RawMessage) sqlc.Strategy {
	t.Helper()
	cfg := domain.LocalStrategyConfig{Root: filepath.Join(t.TempDir(), "uploads"), URL: "/i"}
	configs, _ := json.Marshal(cfg)
	strategy, err := env.DB.CreateStrategy(t.Context(), sqlc.CreateStrategyParams{
		Name:           "Override Local",
		StrategyType:   "local",
		Configs:        configs,
		UploadSettings: settings,
	})
	if err != nil {
		t.Fatalf("create strategy: %v", err)
	}
	if err := env.DB.AddGroupStrategy(t.Context(), sqlc.AddGroupStrategyParams{
		GroupID:    group.ID,
		StrategyID: strategy.ID,
	}); err != nil {
		t.Fatalf("add group strategy: %v", err)
	}
	setGroupDefaultStrategy(t, env, group, strategy.ID)
	return strategy
}

// TestStrategyUploadSettingsCompat pins the backwards-compatibility contract:
// rows created without upload_settings behave exactly as before — the group
// naming rules apply and a thumbnail object is written.
func TestStrategyUploadSettingsCompat(t *testing.T) {
	env := newTestEnv(t)
	group, strategy, user := env.seedSetup(t)

	stored, err := env.DB.GetStrategyByID(t.Context(), strategy.ID)
	if err != nil {
		t.Fatalf("get strategy: %v", err)
	}
	if got := strings.TrimSpace(string(stored.UploadSettings)); got != "{}" {
		t.Fatalf("upload_settings = %q, want '{}' for a row created without it", got)
	}

	key := uploadImage(t, env, user.ID, group.ID, "compat.png")
	img, err := env.DB.GetImageByKey(t.Context(), key)
	if err != nil {
		t.Fatalf("get image: %v", err)
	}
	now := time.Now()
	wantDir := fmt.Sprintf("%04d/%02d/%02d", now.Year(), int(now.Month()), now.Day())
	if img.Path != wantDir {
		t.Fatalf("image path = %q, want group rule dir %q", img.Path, wantDir)
	}
	thumbPath := filepath.Join(strategyRoot(t, strategy), "_picfast", "thumbnails", img.Md5+".png")
	if _, err := os.Stat(thumbPath); err != nil {
		t.Fatalf("thumbnail object should be written at %s: %v", thumbPath, err)
	}
}

func TestAdminStrategyUploadSettingsAPI(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	makeAdmin(t, env, user.ID)

	localCfg, _ := json.Marshal(domain.LocalStrategyConfig{Root: filepath.Join(t.TempDir(), "uploads"), URL: "/i"})

	t.Run("create with settings stores canonical json", func(t *testing.T) {
		rec := doReq(env.Router, env.authReq(t, http.MethodPost, "/api/v1/admin/strategies", map[string]interface{}{
			"name":          "with settings",
			"strategy_type": "local",
			"configs":       json.RawMessage(localCfg),
			"upload_settings": map[string]interface{}{
				"disable_thumbnails": true,
				"path_naming_rule":   "custom/{uid}",
			},
		}, user.ID, domain.RoleAdmin, group.ID))
		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want 201; body: %s", rec.Code, rec.Body.String())
		}
		if !strings.Contains(rec.Body.String(), `"upload_settings"`) {
			t.Fatalf("response should include upload_settings; body: %s", rec.Body.String())
		}
		var resp struct {
			Data struct {
				ID             int64           `json:"id"`
				UploadSettings json.RawMessage `json:"upload_settings"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode: %v", err)
		}
		wantSettings := domain.StrategyUploadSettings{PathNamingRule: "custom/{uid}", DisableThumbnails: true}
		if got := domain.ParseStrategyUploadSettings(resp.Data.UploadSettings); got != wantSettings {
			t.Fatalf("canonical upload_settings = %s, want %+v", resp.Data.UploadSettings, wantSettings)
		}

		// Update without upload_settings keeps the stored value (older API
		// clients must not wipe it).
		rec = doReq(env.Router, env.authReq(t, http.MethodPut, fmt.Sprintf("/api/v1/admin/strategies/%d", resp.Data.ID), map[string]interface{}{
			"name": "renamed",
		}, user.ID, domain.RoleAdmin, group.ID))
		if rec.Code != http.StatusOK {
			t.Fatalf("update status = %d, want 200; body: %s", rec.Code, rec.Body.String())
		}
		stored, err := env.DB.GetStrategyByID(t.Context(), resp.Data.ID)
		if err != nil {
			t.Fatalf("get strategy: %v", err)
		}
		if got := domain.ParseStrategyUploadSettings(stored.UploadSettings); got != wantSettings {
			t.Fatalf("after update without upload_settings: %s, want kept %+v", stored.UploadSettings, wantSettings)
		}
	})

	t.Run("create without settings yields empty object", func(t *testing.T) {
		rec := doReq(env.Router, env.authReq(t, http.MethodPost, "/api/v1/admin/strategies", map[string]interface{}{
			"name":          "no settings",
			"strategy_type": "local",
			"configs":       json.RawMessage(localCfg),
		}, user.ID, domain.RoleAdmin, group.ID))
		if rec.Code != http.StatusCreated {
			t.Fatalf("status = %d, want 201; body: %s", rec.Code, rec.Body.String())
		}
		var resp struct {
			Data struct {
				UploadSettings json.RawMessage `json:"upload_settings"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if string(resp.Data.UploadSettings) != "{}" {
			t.Fatalf("upload_settings = %s, want {}", resp.Data.UploadSettings)
		}
	})

	for _, tc := range []struct {
		name     string
		settings map[string]interface{}
	}{
		{name: "dotdot", settings: map[string]interface{}{"path_naming_rule": "../x"}},
		{name: "leading slash", settings: map[string]interface{}{"path_naming_rule": "/abs"}},
		{name: "unknown key", settings: map[string]interface{}{"surprise": "x"}},
	} {
		t.Run("rejects "+tc.name, func(t *testing.T) {
			rec := doReq(env.Router, env.authReq(t, http.MethodPost, "/api/v1/admin/strategies", map[string]interface{}{
				"name":            "bad",
				"strategy_type":   "local",
				"configs":         json.RawMessage(localCfg),
				"upload_settings": tc.settings,
			}, user.ID, domain.RoleAdmin, group.ID))
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
			}
		})
	}

	t.Run("list available never exposes upload_settings", func(t *testing.T) {
		rec := doReq(env.Router, env.authReq(t, http.MethodGet, "/api/v1/strategies", nil, user.ID, domain.RoleUser, group.ID))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
		}
		if strings.Contains(rec.Body.String(), "upload_settings") {
			t.Fatalf("user-facing list leaks upload_settings: %s", rec.Body.String())
		}
	})
}

func TestStrategyUploadSettingsNamingOverride(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	createStrategyWithSettings(t, env, group, json.RawMessage(`{"path_naming_rule":"custom/{uid}"}`))

	key := uploadImage(t, env, user.ID, group.ID, "override.png")
	img, err := env.DB.GetImageByKey(t.Context(), key)
	if err != nil {
		t.Fatalf("get image: %v", err)
	}
	want := fmt.Sprintf("custom/%d", user.ID)
	if img.Path != want {
		t.Fatalf("image path = %q, want %q", img.Path, want)
	}
}

func TestStrategyDisableThumbnails(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	strategy := createStrategyWithSettings(t, env, group, json.RawMessage(`{"disable_thumbnails":true}`))

	key := uploadImage(t, env, user.ID, group.ID, "nothumb.png")
	img, err := env.DB.GetImageByKey(t.Context(), key)
	if err != nil {
		t.Fatalf("get image: %v", err)
	}
	thumbPath := filepath.Join(strategyRoot(t, strategy), "_picfast", "thumbnails", img.Md5+".png")

	t.Run("upload writes no thumbnail object", func(t *testing.T) {
		if _, err := os.Stat(thumbPath); !os.IsNotExist(err) {
			t.Fatalf("thumbnail object should not exist at %s, stat err = %v", thumbPath, err)
		}
	})

	t.Run("pipeline reports skipped when missing", func(t *testing.T) {
		rec := doReq(env.Router, env.authReq(t, http.MethodGet, "/api/v1/images/"+key+"/pipeline", nil, user.ID, domain.RoleUser, group.ID))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
		}
		var resp struct {
			Data struct {
				Thumbnail string `json:"thumbnail"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if resp.Data.Thumbnail != "skipped" {
			t.Fatalf("thumbnail status = %q, want skipped", resp.Data.Thumbnail)
		}
	})

	t.Run("serve renders on demand without persisting", func(t *testing.T) {
		rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/t/"+img.Md5+".png", nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
		}
		if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "image/png") {
			t.Fatalf("Content-Type = %q, want image/png", ct)
		}
		if _, err := os.Stat(thumbPath); !os.IsNotExist(err) {
			t.Fatalf("regenerated thumbnail must not be written back, stat err = %v", err)
		}
	})

	t.Run("pre-written thumbnail still served and completed", func(t *testing.T) {
		if err := os.MkdirAll(filepath.Dir(thumbPath), 0o755); err != nil {
			t.Fatalf("mkdir: %v", err)
		}
		if err := os.WriteFile(thumbPath, validPNG(t), 0o644); err != nil {
			t.Fatalf("write thumbnail: %v", err)
		}
		rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/t/"+img.Md5+".png", nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
		}
		rec = doReq(env.Router, env.authReq(t, http.MethodGet, "/api/v1/images/"+key+"/pipeline", nil, user.ID, domain.RoleUser, group.ID))
		var resp struct {
			Data struct {
				Thumbnail string `json:"thumbnail"`
			} `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatalf("decode: %v", err)
		}
		if resp.Data.Thumbnail != "completed" {
			t.Fatalf("thumbnail status = %q, want completed for a pre-written object", resp.Data.Thumbnail)
		}
	})
}
