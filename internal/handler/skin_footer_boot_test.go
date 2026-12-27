package handler_test

import (
	"encoding/json"
	"net/http"
	"regexp"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestSkinBootIncludesSiteFooterFields(t *testing.T) {
	env, _, _ := newSkinWebEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := seedAdminUser(t, env, group.ID)

	saveReq := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]any{
		"site_description": "Footer Site Description E2E",
		"footer_text_1":    "Doc Link",
		"footer_link_1":    "https://example.com/doc",
		"footer_text_2":    "Plain Footer Note",
		"show_powered_by":  false,
	}, admin, domain.RoleAdmin, group.ID)
	if rec := doReq(env.Router, saveReq); rec.Code != http.StatusOK {
		t.Fatalf("save settings status = %d body = %s", rec.Code, rec.Body.String())
	}

	pageRec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/gallery", nil))
	if pageRec.Code != http.StatusOK {
		t.Fatalf("GET /gallery status = %d", pageRec.Code)
	}
	re := regexp.MustCompile(`window\.__PF_BOOT__=(\{.*?\});`)
	m := re.FindStringSubmatch(pageRec.Body.String())
	if len(m) != 2 {
		t.Fatal("boot JSON not found in skin HTML")
	}
	var boot map[string]any
	if err := json.Unmarshal([]byte(m[1]), &boot); err != nil {
		t.Fatalf("parse boot JSON: %v", err)
	}
	if boot["site_description"] != "Footer Site Description E2E" ||
		boot["footer_text_1"] != "Doc Link" ||
		boot["footer_link_1"] != "https://example.com/doc" ||
		boot["footer_text_2"] != "Plain Footer Note" ||
		boot["show_powered_by"] != false {
		t.Fatalf("boot footer fields mismatch: %v", boot)
	}

	kitRec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/_skin-kit/v1.js", nil))
	if kitRec.Code != http.StatusOK || !regexp.MustCompile(`renderFooter\s*:`).MatchString(kitRec.Body.String()) {
		t.Fatal("served kit script missing renderFooter")
	}
}

func seedAdminUser(t *testing.T, env *testEnv, groupID int64) int64 {
	t.Helper()
	u := testutil.SeedUser(t, env.DB, groupID, "footer-admin@example.com", "password123", string(domain.RoleUser))
	makeAdmin(t, env, u.ID)
	return u.ID
}
