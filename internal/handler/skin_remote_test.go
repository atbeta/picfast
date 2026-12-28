package handler_test

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestRemoteSkinInstallAndOfflineFallback(t *testing.T) {
	zipBuf := buildSkinZip(t, map[string]string{
		"skin.yaml":   "id: pop\nname: Pop\nversion: 1.0.0\nroutes: [home]\npreview: preview.jpg\n",
		"index.html":  "<html><body>remote-pop</body></html>",
		"preview.jpg": "fake-jpeg",
	})
	sha := fmt.Sprintf("%x", sha256.Sum256(zipBuf.Bytes()))
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/registry.json" {
			_ = json.NewEncoder(w).Encode(map[string]any{
				"schema_version": 1,
				"skins": []map[string]any{{
					"id": "pop", "name": "Pop", "version": "1.0.0", "min_skin_api": 1, "max_skin_api": 1,
					"routes": []string{"home"}, "capabilities": []string{"member-upload"},
					"preview_url": "/skins/pop/preview.jpg", "download_url": "/packages/pop.zip",
					"latest_download_url": "/packages/pop-latest.zip", "manifest_url": "/skins/pop/manifest.json",
					"detail_url": "/skins/pop/", "source_url": "https://example.com/pop", "sha256": sha,
				}},
			})
			return
		}
		if r.URL.Path == "/packages/pop.zip" {
			_, _ = w.Write(zipBuf.Bytes())
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()
	t.Setenv("PICFAST_THEME_REGISTRY_URL", server.URL+"/registry.json")
	t.Setenv("PICFAST_THEME_REGISTRY_HOSTS", "127.0.0.1")

	env, _, _ := newSkinWebEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "remote-admin@example.com", "password123", string(domain.RoleUser))
	makeAdmin(t, env, admin.ID)

	req := env.authReq(t, http.MethodGet, "/api/v1/admin/skins", nil, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("list skins status %d", rec.Code)
	}
	var list struct {
		Data struct {
			Registry struct {
				Available bool             `json:"available"`
				Items     []map[string]any `json:"items"`
			} `json:"registry"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &list); err != nil {
		t.Fatal(err)
	}
	if !list.Data.Registry.Available || len(list.Data.Registry.Items) != 1 {
		t.Fatalf("registry metadata missing: %+v", list.Data.Registry)
	}
	if list.Data.Registry.Items[0]["download_url"] != server.URL+"/packages/pop.zip" {
		t.Fatalf("download URL not resolved: %+v", list.Data.Registry.Items[0])
	}

	install := env.authReq(t, http.MethodPost, "/api/v1/admin/skins/install-remote", map[string]any{"id": "pop"}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, install); rec.Code != http.StatusOK {
		t.Fatalf("remote install failed: %d %s", rec.Code, rec.Body.String())
	}
	missing := env.authReq(t, http.MethodPost, "/api/v1/admin/skins/install-remote", map[string]any{"id": "missing"}, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, missing); rec.Code != http.StatusNotFound {
		t.Fatalf("missing registry skin should return 404: %d", rec.Code)
	}
	server.Close()
	refresh := env.authReq(t, http.MethodPost, "/api/v1/admin/skins/registry/refresh", nil, admin.ID, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, refresh); rec.Code != http.StatusOK {
		t.Fatalf("stale refresh should succeed: %d %s", rec.Code, rec.Body.String())
	}
	cached := doReq(env.Router, env.authReq(t, http.MethodGet, "/api/v1/admin/skins", nil, admin.ID, domain.RoleAdmin, group.ID))
	if cached.Code != http.StatusOK {
		t.Fatalf("cached list failed: %d", cached.Code)
	}
	var offline struct {
		Data struct {
			Registry struct {
				Available bool `json:"available"`
				Stale     bool `json:"stale"`
			} `json:"registry"`
		} `json:"data"`
	}
	if err := json.Unmarshal(cached.Body.Bytes(), &offline); err != nil {
		t.Fatal(err)
	}
	if !offline.Data.Registry.Available || !offline.Data.Registry.Stale {
		t.Fatalf("expected stale registry fallback: %+v", offline.Data.Registry)
	}
}
