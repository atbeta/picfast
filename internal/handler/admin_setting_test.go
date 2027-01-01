package handler_test

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/migrations"
)

func TestAdminSettingsEmailVerificationState(t *testing.T) {
	env := newTestEnv(t)
	env.Config.App.RequireEmailVerification = true
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	req := env.authReq(t, http.MethodGet, "/api/v1/admin/settings", nil, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	data := respDataMap(t, parseResp(t, rec))
	if data["require_email_verification"] != false {
		t.Fatalf("require_email_verification = %v, want false when mail is not ready", data["require_email_verification"])
	}
	if data["email_verification_ready"] != false {
		t.Fatalf("email_verification_ready = %v, want false", data["email_verification_ready"])
	}
}

func TestAdminSettingsUpdateEmailVerificationFlag(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]bool{
		"require_email_verification": true,
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
	if env.Config.App.RequireEmailVerification {
		t.Fatal("expected config require_email_verification to stay disabled without mail support")
	}
}

func TestAdminSettingsUpdateEmailVerificationFlagWhenMailReady(t *testing.T) {
	env := newTestEnv(t)
	env.MailSender.ready = true
	env.rebuildRouter()
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]bool{
		"require_email_verification": true,
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	if !env.Config.App.RequireEmailVerification {
		t.Fatal("expected config require_email_verification to be updated")
	}

	data := respDataMap(t, parseResp(t, rec))
	if data["require_email_verification"] != true {
		t.Fatalf("require_email_verification = %v, want true", data["require_email_verification"])
	}
}

func TestAdminSettingsPersistSiteSettings(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"allow_guest_upload":          true,
		"guest_capacity_bytes":        int64(2048),
		"allow_registration":          true,
		"allow_user_image_processing": false,
		"user_initial_capacity":       int64(1024),
		"moderation_mode":             "manual",
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	settings, err := env.DB.GetSiteSettings(req.Context())
	if err != nil {
		t.Fatalf("get persisted site settings: %v", err)
	}
	if !settings.AllowGuestUpload || !settings.AllowRegistration {
		t.Fatalf("persisted toggles = guest:%v registration:%v, want true/true", settings.AllowGuestUpload, settings.AllowRegistration)
	}
	if settings.UserInitialCapacity != 1024 {
		t.Fatalf("persisted user_initial_capacity = %d, want 1024", settings.UserInitialCapacity)
	}
	if settings.GuestCapacityBytes != 2048 {
		t.Fatalf("persisted guest_capacity_bytes = %d, want 2048", settings.GuestCapacityBytes)
	}
	if settings.AllowUserImageProcessing {
		t.Fatalf("persisted allow_user_image_processing = %v, want false", settings.AllowUserImageProcessing)
	}
	if settings.ModerationMode != "manual" {
		t.Fatalf("persisted moderation_mode = %q, want manual", settings.ModerationMode)
	}
}

func TestAdminSettingsRejectsNegativeGuestCapacity(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"guest_capacity_bytes": int64(-1),
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminSettingsRejectsInvalidInterfaceConfig(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	cases := []map[string]any{
		{"unexpected": true},
		{"header_links": []map[string]any{{"label": "Bad", "url": "javascript:alert(1)"}}},
		{"header_links": []map[string]any{{"label": "Missing URL"}}},
		{"footer_links": []map[string]any{{"label": "", "url": ""}}},
	}
	for _, config := range cases {
		req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]any{"interface_config": config}, admin.ID, domain.RoleAdmin, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("config %v: status = %d, want 400; body: %s", config, rec.Code, rec.Body.String())
		}
	}
}

func TestAdminSettingsRejectsInvalidExperienceConfig(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)
	cases := []map[string]any{
		{"unexpected": true},
		{"home": map[string]any{"blocks": []map[string]any{{"body": "missing title"}}}},
	}
	for _, config := range cases {
		req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]any{"experience_config": config}, admin.ID, domain.RoleAdmin, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("config %v: status = %d, want 400; body: %s", config, rec.Code, rec.Body.String())
		}
	}
}

func TestAdminSettingsPersistSiteMetadata(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"site_description": "A private image hosting service for the team.",
		"favicon_url":      "https://img.example.com/favicon.ico",
		"logo_url":         "https://img.example.com/logo.svg",
		"logo_dark_url":    "https://img.example.com/logo-dark.svg",
		"logo_alt":         "Team image library",
		"show_site_name":   false,
		"interface_config": map[string]any{
			"header_links":   []map[string]any{{"label": "Docs", "url": "/docs"}},
			"footer_links":   []map[string]any{{"label": "Terms", "url": "https://example.com/terms"}, {"label": "Plain note"}},
			"copyright_text": "© ACME",
		},
		"experience_config": map[string]any{
			"home": map[string]any{
				"title":  map[string]string{"en-US": "Welcome", "zh-CN": "欢迎"},
				"blocks": []map[string]any{{"title": "Fast", "body": "Image hosting", "link_label": "Docs", "link_url": "/docs"}},
			},
		},
		"footer_text_1":      "京ICP备12345678号-1",
		"footer_link_1":      "https://beian.miit.gov.cn/",
		"footer_text_2":      "京公网安备11000002000001号",
		"footer_link_2":      "https://www.beian.gov.cn/",
		"analytics_provider": "umami",
		"analytics_config": map[string]interface{}{
			"script_url": "https://analytics.example.com/script.js",
			"website_id": "site-123",
		},
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	data := respDataMap(t, parseResp(t, rec))
	if data["site_description"] != "A private image hosting service for the team." {
		t.Fatalf("site_description = %v", data["site_description"])
	}
	if data["favicon_url"] != "https://img.example.com/favicon.ico" {
		t.Fatalf("favicon_url = %v", data["favicon_url"])
	}
	if data["logo_url"] != "https://img.example.com/logo.svg" || data["logo_dark_url"] != "https://img.example.com/logo-dark.svg" || data["logo_alt"] != "Team image library" || data["show_site_name"] != false {
		t.Fatalf("brand fields were not returned correctly: %v", data)
	}
	interfaceData, ok := data["interface_config"].(map[string]interface{})
	if !ok || interfaceData["copyright_text"] != "© ACME" {
		t.Fatalf("interface_config = %v", data["interface_config"])
	}
	experienceData, ok := data["experience_config"].(map[string]interface{})
	if !ok || experienceData["home"].(map[string]interface{})["title"].(map[string]interface{})["en-US"] != "Welcome" {
		t.Fatalf("experience_config = %v", data["experience_config"])
	}
	if data["footer_text_1"] != "京ICP备12345678号-1" {
		t.Fatalf("footer_text_1 = %v", data["footer_text_1"])
	}
	if data["analytics_provider"] != "umami" {
		t.Fatalf("analytics_provider = %v", data["analytics_provider"])
	}

	settings, err := env.DB.GetSiteSettings(req.Context())
	if err != nil {
		t.Fatalf("get persisted site settings: %v", err)
	}
	if settings.SiteDescription != "A private image hosting service for the team." {
		t.Fatalf("persisted site_description = %q", settings.SiteDescription)
	}
	if settings.FaviconUrl != "https://img.example.com/favicon.ico" {
		t.Fatalf("persisted favicon_url = %q", settings.FaviconUrl)
	}
	if settings.LogoUrl != "https://img.example.com/logo.svg" || settings.LogoDarkUrl != "https://img.example.com/logo-dark.svg" || settings.LogoAlt != "Team image library" || settings.ShowSiteName {
		t.Fatalf("persisted brand fields are incorrect: %+v", settings)
	}
	var persistedInterface config.InterfaceConfig
	if err := json.Unmarshal(settings.InterfaceConfig, &persistedInterface); err != nil {
		t.Fatalf("unmarshal persisted interface_config: %v", err)
	}
	if persistedInterface.CopyrightText != "© ACME" || len(persistedInterface.HeaderLinks) != 1 || persistedInterface.HeaderLinks[0].Label != "Docs" {
		t.Fatalf("persisted interface_config = %s", settings.InterfaceConfig)
	}
	var persistedExperience config.ExperienceConfig
	if err := json.Unmarshal(settings.ExperienceConfig, &persistedExperience); err != nil {
		t.Fatalf("unmarshal persisted experience_config: %v", err)
	}
	if persistedExperience.Home.Title["en-US"] != "Welcome" || len(persistedExperience.Home.Blocks) != 1 {
		t.Fatalf("persisted experience_config = %s", settings.ExperienceConfig)
	}
	var analytics map[string]string
	if err := json.Unmarshal(settings.AnalyticsConfig, &analytics); err != nil {
		t.Fatalf("unmarshal analytics config: %v", err)
	}
	if analytics["website_id"] != "site-123" {
		t.Fatalf("analytics website_id = %q", analytics["website_id"])
	}
}

func TestAdminSettingsPersistThemeConfig(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"theme_config": map[string]interface{}{
			"custom_css": ".pf-custom { color: var(--primary); }",
		},
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	data := respDataMap(t, parseResp(t, rec))
	theme, ok := data["theme_config"].(map[string]interface{})
	if !ok {
		t.Fatalf("theme_config = %T, want object", data["theme_config"])
	}
	if theme["custom_css"] != ".pf-custom { color: var(--primary); }" {
		t.Fatalf("theme custom_css = %v", theme["custom_css"])
	}

	settings, err := env.DB.GetSiteSettings(req.Context())
	if err != nil {
		t.Fatalf("get persisted site settings: %v", err)
	}
	var persisted map[string]interface{}
	if err := json.Unmarshal(settings.ThemeConfig, &persisted); err != nil {
		t.Fatalf("unmarshal theme config: %v", err)
	}
	if persisted["custom_css"] != ".pf-custom { color: var(--primary); }" {
		t.Fatalf("persisted theme custom_css = %v", persisted["custom_css"])
	}
}

func TestPersonalizationRollbackPreservesLegacyTheme(t *testing.T) {
	env := newTestEnv(t)
	ctx := t.Context()
	tx, err := env.Pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = tx.Rollback(ctx) }()
	const original = `{"skin":"pop","mode":"dark","accent_color":"#abc","custom_css":"body{}","ambient_color":false}`
	_, err = tx.Exec(ctx, `INSERT INTO site_settings(id, app_name, app_url, theme_config)
		VALUES (1, 'Legacy', '', $1::jsonb || '{"skin_settings":{"pop":{"confetti":false}},
			"font_family":"serif","border_radius":"1rem","content_width":"wide","density":"compact","motion":"none"}'::jsonb)
		ON CONFLICT (id) DO UPDATE SET theme_config = EXCLUDED.theme_config`, original)
	if err != nil {
		t.Fatal(err)
	}
	for _, file := range []string{"043_add_experience_config.down.sql", "042_add_interface_config.down.sql", "041_add_site_branding.down.sql"} {
		raw, err := migrations.FS.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := tx.Exec(ctx, string(raw)); err != nil {
			t.Fatal(err)
		}
	}
	var matches bool
	if err := tx.QueryRow(ctx, "SELECT theme_config = $1::jsonb FROM site_settings WHERE id = 1", original).Scan(&matches); err != nil || !matches {
		t.Fatalf("expected only legacy theme settings after rollback, matches=%v err=%v", matches, err)
	}
}

func TestAdminSettingsRejectsOversizedThemeCSS(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"theme_config": map[string]interface{}{
			"custom_css": strings.Repeat("x", 20001),
		},
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminSettingsRejectsUnknownThemeField(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"theme_config": map[string]interface{}{
			"app_name": "evil",
		},
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
}

func TestAdminSettingsRejectsInvalidAnalyticsProvider(t *testing.T) {
	env := newTestEnv(t)
	_, group, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"analytics_provider": "unsupported",
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("status = %d, want 400; body: %s", rec.Code, rec.Body.String())
	}
}

func TestPublicConfigIncludesSiteMetadata(t *testing.T) {
	env := newTestEnv(t)
	group, _, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	body := map[string]interface{}{
		"site_description":   "Public description",
		"favicon_url":        "https://img.example.com/site.ico",
		"footer_text_1":      "沪ICP备12345678号",
		"analytics_provider": "plausible",
		"analytics_config": map[string]interface{}{
			"domain":     "img.example.com",
			"script_url": "https://plausible.io/js/script.js",
		},
	}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("settings status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	cfgReq := env.authReq(t, http.MethodGet, "/api/v1/config", nil, admin.ID, domain.RoleAdmin, group.ID)
	cfgRec := doReq(env.Router, cfgReq)
	if cfgRec.Code != http.StatusOK {
		t.Fatalf("config status = %d, want 200; body: %s", cfgRec.Code, cfgRec.Body.String())
	}
	data := respDataMap(t, parseResp(t, cfgRec))
	if data["site_description"] != "Public description" {
		t.Fatalf("site_description = %v", data["site_description"])
	}
	if data["favicon_url"] != "https://img.example.com/site.ico" {
		t.Fatalf("favicon_url = %v", data["favicon_url"])
	}
	if data["footer_text_1"] != "沪ICP备12345678号" {
		t.Fatalf("footer_text_1 = %v", data["footer_text_1"])
	}
	if data["analytics_provider"] != "plausible" {
		t.Fatalf("analytics_provider = %v", data["analytics_provider"])
	}
	if _, ok := data["theme_config"].(map[string]interface{}); !ok {
		t.Fatalf("theme_config = %T, want object", data["theme_config"])
	}
	if data["github_url"] != "https://github.com/atbeta/picfast" {
		t.Fatalf("github_url = %v", data["github_url"])
	}
}

func TestAdminSettingsInterfaceCustomization(t *testing.T) {
	env := newTestEnv(t)
	group, _, admin := env.seedSetup(t)
	makeAdmin(t, env, admin.ID)

	// First PUT creates the row in the DB; the response is the
	// effective settings after the call, which uses runtime config
	// defaults for any field the request did not include. The
	// show_powered_by, guest_upload_notice_*, and show_login_link
	// fields should all reflect those defaults.
	first := map[string]interface{}{}
	req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", first, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("seed PUT status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	var (
		settings sqlc.SiteSetting
		err      error
	)
	seedData := respDataMap(t, parseResp(t, rec))
	if seedData["show_powered_by"] != true {
		t.Fatalf("default show_powered_by = %v, want true", seedData["show_powered_by"])
	}
	if seedData["guest_upload_notice_title"] != "游客上传" {
		t.Fatalf("default guest_upload_notice_title = %v", seedData["guest_upload_notice_title"])
	}
	if seedData["guest_upload_notice_subtitle"] == "" {
		t.Fatalf("default guest_upload_notice_subtitle is empty")
	}
	if seedData["show_login_link"] != true {
		t.Fatalf("default show_login_link = %v, want true", seedData["show_login_link"])
	}

	// Persist a customised set: turn the footer off, replace the
	// notice, hide the login link.
	body := map[string]interface{}{
		"show_powered_by":              false,
		"guest_upload_notice_title":    "Anonymous upload",
		"guest_upload_notice_subtitle": "Anonymous upload has no follow-up management. Please register for full features.",
		"show_login_link":              false,
	}
	req = env.authReq(t, http.MethodPut, "/api/v1/admin/settings", body, admin.ID, domain.RoleAdmin, group.ID)
	rec = doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("settings status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	if data["show_powered_by"] != false {
		t.Fatalf("show_powered_by = %v, want false", data["show_powered_by"])
	}
	if data["guest_upload_notice_title"] != "Anonymous upload" {
		t.Fatalf("guest_upload_notice_title = %v", data["guest_upload_notice_title"])
	}
	if data["guest_upload_notice_subtitle"] != "Anonymous upload has no follow-up management. Please register for full features." {
		t.Fatalf("guest_upload_notice_subtitle = %v", data["guest_upload_notice_subtitle"])
	}
	if data["show_login_link"] != false {
		t.Fatalf("show_login_link = %v, want false", data["show_login_link"])
	}

	// Confirm the values are persisted to the DB.
	settings, err = env.DB.GetSiteSettings(context.Background())
	if err != nil {
		t.Fatalf("get persisted: %v", err)
	}
	if settings.ShowPoweredBy {
		t.Fatalf("persisted show_powered_by = true, want false")
	}
	if settings.GuestUploadNoticeTitle != "Anonymous upload" {
		t.Fatalf("persisted guest_upload_notice_title = %q", settings.GuestUploadNoticeTitle)
	}
	if settings.GuestUploadNoticeSubtitle != "Anonymous upload has no follow-up management. Please register for full features." {
		t.Fatalf("persisted guest_upload_notice_subtitle = %q", settings.GuestUploadNoticeSubtitle)
	}
	if settings.ShowLoginLink {
		t.Fatalf("persisted show_login_link = true, want false")
	}

	// The /api/v1/config endpoint (used by the public web) should
	// also surface the customised values.
	cfgReq := env.authReq(t, http.MethodGet, "/api/v1/config", nil, admin.ID, domain.RoleAdmin, group.ID)
	cfgRec := doReq(env.Router, cfgReq)
	if cfgRec.Code != http.StatusOK {
		t.Fatalf("config status = %d, want 200; body: %s", cfgRec.Code, cfgRec.Body.String())
	}
	cfgData := respDataMap(t, parseResp(t, cfgRec))
	if cfgData["show_powered_by"] != false {
		t.Fatalf("public config show_powered_by = %v", cfgData["show_powered_by"])
	}
	if cfgData["guest_upload_notice_title"] != "Anonymous upload" {
		t.Fatalf("public config guest_upload_notice_title = %v", cfgData["guest_upload_notice_title"])
	}
	if cfgData["show_login_link"] != false {
		t.Fatalf("public config show_login_link = %v", cfgData["show_login_link"])
	}

	// Empty notice fields = disabled (the web layer treats empty
	// title AND subtitle as "hide the notice entirely").
	reset := map[string]interface{}{
		"guest_upload_notice_title":    "",
		"guest_upload_notice_subtitle": "",
	}
	req = env.authReq(t, http.MethodPut, "/api/v1/admin/settings", reset, admin.ID, domain.RoleAdmin, group.ID)
	rec = doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("reset status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	settings, err = env.DB.GetSiteSettings(context.Background())
	if err != nil {
		t.Fatalf("get after reset: %v", err)
	}
	if settings.GuestUploadNoticeTitle != "" || settings.GuestUploadNoticeSubtitle != "" {
		t.Fatalf("reset notice strings not empty: title=%q subtitle=%q",
			settings.GuestUploadNoticeTitle, settings.GuestUploadNoticeSubtitle)
	}
}
