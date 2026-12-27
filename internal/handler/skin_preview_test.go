package handler_test

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestSkinPreviewCookiePersistenceAndContractEndpoints(t *testing.T) {
	env, _, skinsDir := newSkinWebEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "preview-admin@example.com", "password123", string(domain.RoleAdmin))

	// Contract, schema and SKILL.md endpoints are public and machine-readable.
	for _, ep := range []string{"/_skin-kit/skin.schema.json", "/_skin-kit/contract.json", "/_skin-kit/SKILL.md"} {
		r := doReq(env.Router, newJSONReq(t, http.MethodGet, ep, nil))
		if r.Code != http.StatusOK {
			t.Fatalf("%s status = %d, want 200", ep, r.Code)
		}
	}
	contractReq := doReq(env.Router, newJSONReq(t, http.MethodGet, "/_skin-kit/contract.json", nil))
	var cBody map[string]any
	if err := json.Unmarshal(contractReq.Body.Bytes(), &cBody); err != nil || cBody["skin_api"].(float64) != 1 {
		t.Fatalf("contract.json unexpected body: %v", err)
	}
	skillReq := doReq(env.Router, newJSONReq(t, http.MethodGet, "/_skin-kit/SKILL.md", nil))
	if !strings.Contains(skillReq.Header().Get("Content-Type"), "text/markdown") || !strings.Contains(skillReq.Body.String(), "PicFast Skin Authoring Skill") {
		t.Fatal("SKILL.md not served as markdown with expected content")
	}

	// Create a skin supporting both home and gallery with distinctive markers.
	skinDir := filepath.Join(skinsDir, "aurora")
	if err := os.MkdirAll(skinDir, 0o755); err != nil {
		t.Fatal(err)
	}
	manifest := "id: aurora\nname: Aurora\nversion: 1.2.0\ncapabilities: [guest-upload, library-write]\nroutes: [home, gallery]\n"
	if err := os.WriteFile(filepath.Join(skinDir, "skin.yaml"), []byte(manifest), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(skinDir, "index.html"), []byte(`<!doctype html><html><head></head><body>aurora-page</body></html>`), 0o644); err != nil {
		t.Fatal(err)
	}

	// Non-admin forging preview cookie cannot preview and gets no preview banner.
	forged := newJSONReq(t, http.MethodGet, "/", nil)
	forged.AddCookie(&http.Cookie{Name: "pf_preview_skin", Value: "aurora"})
	if r := doReq(env.Router, forged); r.Header().Get("X-PicFast-Skin") != "default" || strings.Contains(r.Body.String(), "pf-preview-bar") {
		t.Fatalf("forged non-admin preview cookie must be ignored, headers=%v", r.Header())
	}

	token := env.generateToken(t, admin.ID, domain.RoleAdmin, group.ID)
	adminCookie := &http.Cookie{Name: "picfast_token", Value: token}

	// Step 1: admin opens /?preview_skin=aurora via cookie auth (real browser style).
	req1 := newJSONReq(t, http.MethodGet, "/?preview_skin=aurora", nil)
	req1.AddCookie(adminCookie)
	res1 := doReq(env.Router, req1)
	if res1.Code != http.StatusOK || res1.Header().Get("X-PicFast-Skin") != "aurora" {
		t.Fatalf("preview request 1 should serve aurora: code=%d hdr=%v", res1.Code, res1.Header())
	}
	if !strings.Contains(res1.Body.String(), "pf-preview-bar") || !strings.Contains(res1.Body.String(), `"preview":true`) {
		t.Fatalf("preview response missing preview banner or boot.preview: %s", res1.Body.String())
	}
	var previewCookie *http.Cookie
	for _, c := range res1.Result().Cookies() {
		if c.Name == "pf_preview_skin" {
			previewCookie = c
		}
	}
	if previewCookie == nil || previewCookie.Value != "aurora" || !previewCookie.HttpOnly {
		t.Fatalf("expected HttpOnly pf_preview_skin=aurora cookie, got %+v", previewCookie)
	}

	// Step 2: navigating to /gallery without ?preview_skin keeps preview via cookie.
	req2 := newJSONReq(t, http.MethodGet, "/gallery", nil)
	req2.AddCookie(adminCookie)
	req2.AddCookie(previewCookie)
	res2 := doReq(env.Router, req2)
	if res2.Header().Get("X-PicFast-Skin") != "aurora" || !strings.Contains(res2.Body.String(), "aurora-page") {
		t.Fatalf("expected /gallery to keep aurora preview via cookie, got skin=%s", res2.Header().Get("X-PicFast-Skin"))
	}

	// Step 3: ?preview_skin= clears preview cookie and returns to active skin.
	req3 := newJSONReq(t, http.MethodGet, "/?preview_skin=", nil)
	req3.AddCookie(adminCookie)
	req3.AddCookie(previewCookie)
	res3 := doReq(env.Router, req3)
	if res3.Header().Get("X-PicFast-Skin") != "default" {
		t.Fatalf("expected exit preview to return default skin, got %s", res3.Header().Get("X-PicFast-Skin"))
	}
	cleared := false
	for _, c := range res3.Result().Cookies() {
		if c.Name == "pf_preview_skin" && c.MaxAge < 0 {
			cleared = true
		}
	}
	if !cleared {
		t.Fatal("expected pf_preview_skin cookie to be cleared on ?preview_skin=")
	}

	// ListSkins reports capabilities and normalized empty slice for unlisted capabilities.
	listReq := env.authReq(t, http.MethodGet, "/api/v1/admin/skins", nil, admin.ID, domain.RoleAdmin, group.ID)
	listRes := doReq(env.Router, listReq)
	if listRes.Code != http.StatusOK {
		t.Fatalf("list skins status %d", listRes.Code)
	}
	var listBody struct {
		Data struct {
			Items []struct {
				ID           string   `json:"id"`
				Capabilities []string `json:"capabilities"`
			} `json:"items"`
		} `json:"data"`
	}
	if err := json.Unmarshal(listRes.Body.Bytes(), &listBody); err != nil {
		t.Fatal(err)
	}
	foundCaps := false
	for _, it := range listBody.Data.Items {
		if it.ID == "aurora" {
			if len(it.Capabilities) != 2 || it.Capabilities[0] != "guest-upload" {
				t.Fatalf("unexpected aurora capabilities: %v", it.Capabilities)
			}
			foundCaps = true
		}
		if it.Capabilities == nil {
			t.Fatalf("capabilities must serialize as [] not null for %s", it.ID)
		}
	}
	if !foundCaps {
		t.Fatal("aurora missing from admin skins list")
	}
}
