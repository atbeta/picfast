package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"reflect"
	"regexp"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/service/moderation"
	"github.com/atbeta/picfast/internal/sitesettings"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AdminSettingHandler struct {
	config    *config.Config
	queries   *sqlc.Queries
	mailReady bool
	pool      *pgxpool.Pool
	emitter   events.Emitter
}

func NewAdminSettingHandler(cfg *config.Config, queries *sqlc.Queries, pool *pgxpool.Pool, emitter events.Emitter, mailReady bool) *AdminSettingHandler {
	return &AdminSettingHandler{config: cfg, queries: queries, pool: pool, emitter: emitter, mailReady: mailReady}
}

func (h *AdminSettingHandler) emailVerificationEnabled() bool {
	return h.config.AppSnapshot().RequireEmailVerification && h.mailReady
}

func (h *AdminSettingHandler) Get(w http.ResponseWriter, r *http.Request) {
	Success(w, h.settingsResponse(true))
}

type updateSettingsRequest struct {
	AppName                   *string          `json:"app_name"`
	AppURL                    *string          `json:"app_url"`
	SiteDescription           *string          `json:"site_description"`
	FaviconURL                *string          `json:"favicon_url"`
	LogoURL                   *string          `json:"logo_url"`
	LogoDarkURL               *string          `json:"logo_dark_url"`
	LogoAlt                   *string          `json:"logo_alt"`
	ShowSiteName              *bool            `json:"show_site_name"`
	AllowGuestUpload          *bool            `json:"allow_guest_upload"`
	GuestCapacityBytes        *int64           `json:"guest_capacity_bytes"`
	AllowRegistration         *bool            `json:"allow_registration"`
	AllowOauthRegistration    *bool            `json:"allow_oauth_registration"`
	AllowUserImageProcessing  *bool            `json:"allow_user_image_processing"`
	SkipImageProcessing       *bool            `json:"skip_image_processing"`
	RequireEmailVerification  *bool            `json:"require_email_verification"`
	UserInitialCapacity       *int64           `json:"user_initial_capacity"`
	DefaultImageTTL           *string          `json:"default_image_ttl"`
	GuestImageTTL             *string          `json:"guest_image_ttl"`
	ModerationMode            *string          `json:"moderation_mode"`
	FooterText1               *string          `json:"footer_text_1"`
	FooterLink1               *string          `json:"footer_link_1"`
	FooterText2               *string          `json:"footer_text_2"`
	FooterLink2               *string          `json:"footer_link_2"`
	ShowPoweredBy             *bool            `json:"show_powered_by"`
	GuestUploadNoticeTitle    *string          `json:"guest_upload_notice_title"`
	GuestUploadNoticeSubtitle *string          `json:"guest_upload_notice_subtitle"`
	ShowLoginLink             *bool            `json:"show_login_link"`
	AnalyticsProvider         *string          `json:"analytics_provider"`
	AnalyticsConfig           *json.RawMessage `json:"analytics_config"`
	ThemeConfig               *json.RawMessage `json:"theme_config"`
	InterfaceConfig           *json.RawMessage `json:"interface_config"`
	ExperienceConfig          *json.RawMessage `json:"experience_config"`
}

func (h *AdminSettingHandler) Update(w http.ResponseWriter, r *http.Request) {
	before := h.settingsResponse(false)
	var req updateSettingsRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}

	// Apply only the committed row to the live config. A failed bulk review
	// must also roll back other settings submitted in the same request.
	server, current := h.config.RuntimeSnapshot()
	draft := &config.Config{Server: server, App: current}
	setter := config.NewSetter(draft)
	if req.AppName != nil {
		setter.SetAppName(*req.AppName)
	}
	if req.AppURL != nil {
		if err := validateOptionalURL(*req.AppURL); err != nil {
			Fail(w, http.StatusBadRequest, "invalid app_url")
			return
		}
		setter.SetBaseURL(*req.AppURL)
	}
	if req.SiteDescription != nil {
		setter.SetSiteDescription(*req.SiteDescription)
	}
	if req.FaviconURL != nil {
		if err := validateExperienceURL(*req.FaviconURL, true); err != nil {
			Fail(w, http.StatusBadRequest, "invalid favicon_url")
			return
		}
		setter.SetFaviconURL(*req.FaviconURL)
	}
	if req.LogoURL != nil || req.LogoDarkURL != nil || req.LogoAlt != nil || req.ShowSiteName != nil {
		_, app := h.config.RuntimeSnapshot()
		logoURL, logoDarkURL, logoAlt, showSiteName := app.LogoURL, app.LogoDarkURL, app.LogoAlt, app.ShowSiteName
		if req.LogoURL != nil {
			if err := validateExperienceURL(*req.LogoURL, true); err != nil {
				Fail(w, http.StatusBadRequest, "invalid logo_url")
				return
			}
			logoURL = *req.LogoURL
		}
		if req.LogoDarkURL != nil {
			if err := validateExperienceURL(*req.LogoDarkURL, true); err != nil {
				Fail(w, http.StatusBadRequest, "invalid logo_dark_url")
				return
			}
			logoDarkURL = *req.LogoDarkURL
		}
		if req.LogoAlt != nil {
			logoAlt = *req.LogoAlt
		}
		if req.ShowSiteName != nil {
			showSiteName = *req.ShowSiteName
		}
		setter.SetBrand(logoURL, logoDarkURL, logoAlt, showSiteName)
	}
	if req.AllowGuestUpload != nil {
		setter.SetAllowGuestUpload(*req.AllowGuestUpload)
	}
	if req.GuestCapacityBytes != nil {
		if *req.GuestCapacityBytes < 0 {
			Fail(w, http.StatusBadRequest, "guest_capacity_bytes must be >= 0")
			return
		}
		setter.SetGuestCapacityBytes(*req.GuestCapacityBytes)
	}
	if req.AllowRegistration != nil {
		setter.SetAllowRegistration(*req.AllowRegistration)
	}
	if req.AllowOauthRegistration != nil {
		setter.SetAllowOauthRegistration(*req.AllowOauthRegistration)
	}
	if req.AllowUserImageProcessing != nil {
		setter.SetAllowUserImageProcessing(*req.AllowUserImageProcessing)
	}
	if req.SkipImageProcessing != nil {
		setter.SetSkipImageProcessing(*req.SkipImageProcessing)
	}
	if req.RequireEmailVerification != nil {
		if *req.RequireEmailVerification && !h.mailReady {
			Fail(w, http.StatusBadRequest, "email verification requires a configured SMTP sender")
			return
		}
		setter.SetRequireEmailVerification(*req.RequireEmailVerification)
	}
	if req.UserInitialCapacity != nil {
		setter.SetUserInitialCapacity(*req.UserInitialCapacity)
	}
	if req.DefaultImageTTL != nil {
		if *req.DefaultImageTTL == "0" || *req.DefaultImageTTL == "" {
			setter.SetDefaultImageTTL(0)
		} else {
			d, err := time.ParseDuration(*req.DefaultImageTTL)
			if err != nil {
				Fail(w, http.StatusBadRequest, "invalid default_image_ttl format")
				return
			}
			setter.SetDefaultImageTTL(d)
		}
	}
	if req.GuestImageTTL != nil {
		if *req.GuestImageTTL == "0" || *req.GuestImageTTL == "" {
			setter.SetGuestImageTTL(0)
		} else {
			d, err := time.ParseDuration(*req.GuestImageTTL)
			if err != nil {
				Fail(w, http.StatusBadRequest, "invalid guest_image_ttl format")
				return
			}
			setter.SetGuestImageTTL(d)
		}
	}
	if req.FooterLink1 != nil {
		if err := validateOptionalURL(*req.FooterLink1); err != nil {
			Fail(w, http.StatusBadRequest, "invalid footer_link_1")
			return
		}
	}
	if req.FooterLink2 != nil {
		if err := validateOptionalURL(*req.FooterLink2); err != nil {
			Fail(w, http.StatusBadRequest, "invalid footer_link_2")
			return
		}
	}
	if req.FooterText1 != nil || req.FooterLink1 != nil || req.FooterText2 != nil || req.FooterLink2 != nil {
		app := current
		text1 := app.FooterText1
		link1 := app.FooterLink1
		text2 := app.FooterText2
		link2 := app.FooterLink2
		if req.FooterText1 != nil {
			text1 = *req.FooterText1
		}
		if req.FooterLink1 != nil {
			link1 = *req.FooterLink1
		}
		if req.FooterText2 != nil {
			text2 = *req.FooterText2
		}
		if req.FooterLink2 != nil {
			link2 = *req.FooterLink2
		}
		setter.SetFooterItems(text1, link1, text2, link2)
	}
	if req.ShowPoweredBy != nil {
		setter.SetShowPoweredBy(*req.ShowPoweredBy)
	}
	if req.GuestUploadNoticeTitle != nil || req.GuestUploadNoticeSubtitle != nil {
		app := current
		title := app.GuestUploadNoticeTitle
		subtitle := app.GuestUploadNoticeSubtitle
		if req.GuestUploadNoticeTitle != nil {
			title = *req.GuestUploadNoticeTitle
		}
		if req.GuestUploadNoticeSubtitle != nil {
			subtitle = *req.GuestUploadNoticeSubtitle
		}
		setter.SetGuestUploadNotice(title, subtitle)
	}
	if req.ShowLoginLink != nil {
		setter.SetShowLoginLink(*req.ShowLoginLink)
	}
	if req.AnalyticsProvider != nil || req.AnalyticsConfig != nil {
		app := current
		provider := app.AnalyticsProvider
		analyticsConfig := cloneRawMessage(app.AnalyticsConfig)
		if req.AnalyticsProvider != nil {
			provider = strings.TrimSpace(*req.AnalyticsProvider)
		}
		if req.AnalyticsConfig != nil {
			analyticsConfig = cloneRawMessage(*req.AnalyticsConfig)
		}
		if len(analyticsConfig) == 0 {
			analyticsConfig = json.RawMessage(`{}`)
		}
		if err := validateAnalytics(provider, analyticsConfig); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		setter.SetAnalytics(provider, analyticsConfig)
	}
	if req.ThemeConfig != nil {
		themeConfig := cloneRawMessage(*req.ThemeConfig)
		if len(themeConfig) == 0 {
			themeConfig = json.RawMessage(`{}`)
		}
		if err := validateThemeConfig(themeConfig); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		setter.SetThemeConfig(themeConfig)
	}
	if req.InterfaceConfig != nil {
		interfaceConfig := cloneRawMessage(*req.InterfaceConfig)
		if len(interfaceConfig) == 0 {
			interfaceConfig = json.RawMessage(`{}`)
		}
		if err := validateInterfaceConfig(interfaceConfig); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		setter.SetInterfaceConfig(interfaceConfig)
	}
	if req.ExperienceConfig != nil {
		experienceConfig := cloneRawMessage(*req.ExperienceConfig)
		if len(experienceConfig) == 0 {
			experienceConfig = json.RawMessage(`{}`)
		}
		if err := validateExperienceConfig(experienceConfig); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		setter.SetExperienceConfig(experienceConfig)
	}
	if err := h.persist(r.Context(), draft.Server, draft.App, req.ModerationMode); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to persist settings")
		return
	}
	after := h.settingsResponse(false)
	_, app := h.config.RuntimeSnapshot()
	writeAuditLog(h.queries, r, "admin.settings.update", "site_settings", "1", app.Name, map[string]any{
		"changes": settingsDiff(before, after),
	})

	Success(w, h.settingsResponse(true))
}

// settingsDiff 计算 before/after 的顶层字段级差异，避免在审计日志中写入全量快照
// （全量快照会携带 analytics_config 等敏感配置的完整内容）。
// 嵌套 JSON 字段（analytics_config、theme_config）发生变更时整体记录 before/after 值。
func settingsDiff(before, after map[string]interface{}) map[string]any {
	changes := make(map[string]any, len(after))
	for k, afterV := range after {
		if beforeV, ok := before[k]; !ok || !reflect.DeepEqual(beforeV, afterV) {
			changes[k] = map[string]any{"before": before[k], "after": afterV}
		}
	}
	return changes
}

func (h *AdminSettingHandler) SaveThemeConfig(r *http.Request, themeConfig json.RawMessage) error {
	if len(themeConfig) == 0 {
		themeConfig = json.RawMessage(`{}`)
	}
	if err := validateThemeConfig(themeConfig); err != nil {
		return err
	}
	before := h.settingsResponse(false)
	server, draft := h.config.RuntimeSnapshot()
	draft.ThemeConfig = cloneRawMessage(themeConfig)
	if err := h.persist(r.Context(), server, draft, nil); err != nil {
		return err
	}
	after := h.settingsResponse(false)
	_, app := h.config.RuntimeSnapshot()
	writeAuditLog(h.queries, r, "admin.settings.update", "site_settings", "1", app.Name, map[string]any{
		"changes": settingsDiff(before, after),
	})
	return nil
}

func (h *AdminSettingHandler) persist(ctx context.Context, server config.ServerConfig, app config.AppConfig, mode *string) error {
	params := sqlc.UpsertSiteSettingsParams{
		AppName:                   app.Name,
		AppUrl:                    server.BaseURL,
		AllowGuestUpload:          app.AllowGuestUpload,
		GuestCapacityBytes:        app.GuestCapacityBytes,
		AllowRegistration:         app.AllowRegistration,
		AllowOauthRegistration:    app.AllowOauthRegistration,
		AllowUserImageProcessing:  app.AllowUserImageProcessing,
		SkipImageProcessing:       app.SkipImageProcessing,
		RequireEmailVerification:  app.RequireEmailVerification,
		UserInitialCapacity:       app.UserInitialCapacity,
		DefaultImageTtl:           app.DefaultImageTTL.String(),
		GuestImageTtl:             app.GuestImageTTL.String(),
		SiteDescription:           app.SiteDescription,
		FaviconUrl:                app.FaviconURL,
		LogoUrl:                   app.LogoURL,
		LogoDarkUrl:               app.LogoDarkURL,
		LogoAlt:                   app.LogoAlt,
		ShowSiteName:              app.ShowSiteName,
		FooterText1:               app.FooterText1,
		FooterLink1:               app.FooterLink1,
		FooterText2:               app.FooterText2,
		FooterLink2:               app.FooterLink2,
		ShowPoweredBy:             app.ShowPoweredBy,
		GuestUploadNoticeTitle:    app.GuestUploadNoticeTitle,
		GuestUploadNoticeSubtitle: app.GuestUploadNoticeSubtitle,
		ShowLoginLink:             app.ShowLoginLink,
		AnalyticsProvider:         app.AnalyticsProvider,
		AnalyticsConfig:           normalizedRawMessage(app.AnalyticsConfig),
		ThemeConfig:               normalizedRawMessage(app.ThemeConfig),
		InterfaceConfig:           normalizedRawMessage(app.InterfaceConfig),
		ExperienceConfig:          normalizedRawMessage(app.ExperienceConfig),
	}
	var saved sqlc.SiteSetting
	batch := events.NewBatch(h.emitter)
	err := sqlc.RunInTx(ctx, h.pool, func(q *sqlc.Queries) error {
		// Another instance may have changed the mode since our last refresh.
		// An unrelated edit must not silently undo that change.
		previous, err := q.GetModerationModeForUpdate(ctx)
		if errors.Is(err, pgx.ErrNoRows) {
			previous = app.ModerationMode
		} else if err != nil {
			return err
		}
		params.ModerationMode = previous
		if mode != nil {
			params.ModerationMode = strings.TrimSpace(*mode)
		}
		saved, err = q.UpsertSiteSettings(ctx, params)
		if err != nil {
			return err
		}
		if isModerationActive(previous) && !isModerationActive(params.ModerationMode) {
			adminID, _ := ctx.Value(domain.ContextKeyUserID).(int64)
			return moderation.ApprovePending(ctx, q, batch, adminID)
		}
		return nil
	})
	if err != nil {
		return err
	}
	batch.AfterCommit(ctx)
	return sitesettings.Apply(h.config, saved)
}

func (h *AdminSettingHandler) settingsResponse(includeMailReady bool) map[string]interface{} {
	server, app := h.config.RuntimeSnapshot()
	resp := map[string]interface{}{
		"app_name":                     app.Name,
		"app_url":                      server.BaseURL,
		"site_description":             app.SiteDescription,
		"favicon_url":                  app.FaviconURL,
		"logo_url":                     app.LogoURL,
		"logo_dark_url":                app.LogoDarkURL,
		"logo_alt":                     app.LogoAlt,
		"show_site_name":               app.ShowSiteName,
		"allow_guest_upload":           app.AllowGuestUpload,
		"guest_capacity_bytes":         app.GuestCapacityBytes,
		"allow_registration":           app.AllowRegistration,
		"allow_oauth_registration":     app.AllowOauthRegistration,
		"allow_user_image_processing":  app.AllowUserImageProcessing,
		"skip_image_processing":        app.SkipImageProcessing,
		"require_email_verification":   app.RequireEmailVerification,
		"user_initial_capacity":        app.UserInitialCapacity,
		"default_image_ttl":            app.DefaultImageTTL.String(),
		"guest_image_ttl":              app.GuestImageTTL.String(),
		"moderation_mode":              app.ModerationMode,
		"footer_text_1":                app.FooterText1,
		"footer_link_1":                app.FooterLink1,
		"footer_text_2":                app.FooterText2,
		"footer_link_2":                app.FooterLink2,
		"show_powered_by":              app.ShowPoweredBy,
		"guest_upload_notice_title":    app.GuestUploadNoticeTitle,
		"guest_upload_notice_subtitle": app.GuestUploadNoticeSubtitle,
		"show_login_link":              app.ShowLoginLink,
		"analytics_provider":           app.AnalyticsProvider,
		"analytics_config":             normalizedRawMessage(app.AnalyticsConfig),
		"theme_config":                 normalizedRawMessage(app.ThemeConfig),
		"interface_config":             normalizedRawMessage(app.InterfaceConfig),
		"experience_config":            normalizedRawMessage(app.ExperienceConfig),
	}
	if includeMailReady {
		resp["require_email_verification"] = app.RequireEmailVerification && h.mailReady
		resp["email_verification_ready"] = h.mailReady
	}
	return resp
}

var skinIDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

func validateThemeConfig(raw json.RawMessage) error {
	if len(normalizedRawMessage(raw)) == 0 {
		return nil
	}
	var cfg map[string]any
	if err := json.Unmarshal(normalizedRawMessage(raw), &cfg); err != nil {
		return &badRequestError{"invalid theme_config"}
	}
	for key := range cfg {
		switch key {
		case "custom_css", "mode", "accent_color", "skin", "ambient_color", "skin_settings", "font_family", "border_radius", "content_width", "density", "motion":
		default:
			return &badRequestError{"theme_config contains unknown field"}
		}
	}
	if v, exists := cfg["custom_css"]; exists {
		css, ok := v.(string)
		if !ok || len(css) > 20000 || strings.Contains(strings.ToLower(css), "</style") {
			return &badRequestError{"theme_config custom_css is invalid or too large"}
		}
	}
	if v, exists := cfg["mode"]; exists {
		mode, ok := v.(string)
		if !ok || (mode != "light" && mode != "dark" && mode != "system") {
			return &badRequestError{"theme_config mode must be light, dark or system"}
		}
	}
	if v, exists := cfg["accent_color"]; exists {
		color, ok := v.(string)
		if !ok || (strings.TrimSpace(color) != "" && !isSafeCSSColor(color)) {
			return &badRequestError{"theme_config accent_color is not a safe color"}
		}
	}
	if v, exists := cfg["skin"]; exists {
		skin, ok := v.(string)
		if !ok || (skin != "" && !skinIDPattern.MatchString(skin)) {
			return &badRequestError{"theme_config skin id is invalid"}
		}
	}
	if v, exists := cfg["ambient_color"]; exists {
		if _, ok := v.(bool); !ok {
			return &badRequestError{"theme_config ambient_color must be a boolean"}
		}
	}
	if v, exists := cfg["font_family"]; exists {
		value, ok := v.(string)
		if !ok || (value != "" && value != "system" && value != "sans" && value != "serif" && value != "mono" && value != "rounded") {
			return &badRequestError{"theme_config font_family is invalid"}
		}
	}
	if v, exists := cfg["border_radius"]; exists {
		value, ok := v.(string)
		if !ok || (strings.TrimSpace(value) != "" && !isSafeCSSLength(value)) {
			return &badRequestError{"theme_config border_radius is invalid"}
		}
	}
	if v, exists := cfg["content_width"]; exists {
		value, ok := v.(string)
		if !ok || (value != "" && value != "standard" && value != "wide" && value != "full") {
			return &badRequestError{"theme_config content_width is invalid"}
		}
	}
	if v, exists := cfg["density"]; exists {
		value, ok := v.(string)
		if !ok || (value != "" && value != "comfortable" && value != "compact") {
			return &badRequestError{"theme_config density is invalid"}
		}
	}
	if v, exists := cfg["motion"]; exists {
		value, ok := v.(string)
		if !ok || (value != "" && value != "full" && value != "reduced" && value != "none") {
			return &badRequestError{"theme_config motion is invalid"}
		}
	}
	if v, exists := cfg["skin_settings"]; exists {
		settings, ok := v.(map[string]any)
		if !ok || len(settings) > 64 || len(normalizedRawMessage(raw)) > 65536 {
			return &badRequestError{"theme_config skin_settings is invalid or too large"}
		}
		for id, value := range settings {
			if !skinIDPattern.MatchString(id) {
				return &badRequestError{"theme_config skin_settings contains an invalid skin id"}
			}
			if _, ok := value.(map[string]any); !ok {
				return &badRequestError{"theme_config skin_settings values must be objects"}
			}
		}
	}
	return nil
}

func validateInterfaceConfig(raw json.RawMessage) error {
	normalized := normalizedRawMessage(raw)
	if len(normalized) == 0 {
		return nil
	}
	decoder := json.NewDecoder(bytes.NewReader(normalized))
	decoder.DisallowUnknownFields()
	var cfg config.InterfaceConfig
	if err := decoder.Decode(&cfg); err != nil {
		return &badRequestError{"invalid interface_config"}
	}
	if len(cfg.CopyrightText) > 200 {
		return &badRequestError{"interface_config copyright_text is too long"}
	}
	if err := validateInterfaceLinks("header_links", cfg.HeaderLinks, true); err != nil {
		return err
	}
	return validateInterfaceLinks("footer_links", cfg.FooterLinks, false)
}

func validateInterfaceLinks(field string, links []config.SiteLink, requireURL bool) error {
	if len(links) > 12 {
		return &badRequestError{"interface_config " + field + " has too many items"}
	}
	for _, link := range links {
		if strings.TrimSpace(link.Label) == "" || len(link.Label) > 80 || len(link.URL) > 2048 {
			return &badRequestError{"interface_config " + field + " contains an invalid item"}
		}
		value := strings.TrimSpace(link.URL)
		if value == "" {
			if requireURL {
				return &badRequestError{"interface_config " + field + " requires a URL"}
			}
			continue
		}
		if strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") {
			continue
		}
		if err := validateOptionalURL(value); err != nil {
			return &badRequestError{"interface_config " + field + " contains an invalid URL"}
		}
	}
	return nil
}

func validateExperienceConfig(raw json.RawMessage) error {
	normalized := normalizedRawMessage(raw)
	if len(normalized) == 0 {
		return nil
	}
	decoder := json.NewDecoder(bytes.NewReader(normalized))
	decoder.DisallowUnknownFields()
	var cfg config.ExperienceConfig
	if err := decoder.Decode(&cfg); err != nil {
		return &badRequestError{"invalid experience_config"}
	}
	for field, localized := range map[string]config.LocalizedText{
		"eyebrow": cfg.Home.Eyebrow, "title": cfg.Home.Title, "subtitle": cfg.Home.Subtitle, "announcement": cfg.Home.Announcement,
	} {
		limit := 500
		if field == "subtitle" {
			limit = 1000
		}
		if len(localized) > 10 {
			return &badRequestError{"experience_config " + field + " has too many locales"}
		}
		for locale, text := range localized {
			if strings.TrimSpace(locale) == "" || len(locale) > 20 || len(text) > limit {
				return &badRequestError{"experience_config " + field + " contains invalid localized text"}
			}
		}
	}
	if err := validateExperienceURL(cfg.Home.AnnouncementURL, true); err != nil {
		return &badRequestError{"experience_config announcement_url is invalid"}
	}
	if len(cfg.Home.Blocks) > 6 {
		return &badRequestError{"experience_config has too many home blocks"}
	}
	for _, block := range cfg.Home.Blocks {
		if strings.TrimSpace(block.Title) == "" || len(block.Title) > 200 || len(block.Body) > 4000 || len(block.LinkLabel) > 80 || validateExperienceURL(block.LinkURL, true) != nil {
			return &badRequestError{"experience_config contains an invalid home block"}
		}
	}
	return nil
}

func validateExperienceURL(value string, allowEmpty bool) error {
	value = strings.TrimSpace(value)
	if value == "" {
		if allowEmpty {
			return nil
		}
		return errors.New("empty URL")
	}
	if strings.HasPrefix(value, "/") && !strings.HasPrefix(value, "//") {
		return nil
	}
	return validateOptionalURL(value)
}

var (
	themeHexColorRe  = regexp.MustCompile(`^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$`)
	themeFuncColorRe = regexp.MustCompile(`^(?:rgb|rgba|hsl|hsla|oklch|oklab|lch|lab|color)\([0-9a-zA-Z\s.,%/+_-]+\)$`)
	themeLengthRe    = regexp.MustCompile(`^(?:0|[0-9]+(?:\.[0-9]+)?(?:px|rem|em|%|vh|vw|vmin|vmax|ch|ex))$`)
	themeNamedColors = map[string]bool{
		"transparent": true, "currentcolor": true, "black": true, "white": true,
		"red": true, "orange": true, "yellow": true, "green": true, "blue": true,
		"purple": true, "pink": true, "gray": true, "grey": true, "slate": true,
		"cyan": true, "teal": true, "lime": true, "indigo": true, "violet": true,
	}
)

func isSafeCSSColor(value string) bool {
	value = strings.TrimSpace(value)
	if value == "" || strings.ContainsAny(value, ";{}<>") || len(value) > 160 {
		return false
	}
	return themeHexColorRe.MatchString(value) || themeFuncColorRe.MatchString(value) || themeNamedColors[strings.ToLower(value)]
}

func isSafeCSSLength(value string) bool {
	value = strings.TrimSpace(value)
	if value == "" || strings.ContainsAny(value, ";{}<>") || len(value) > 48 {
		return false
	}
	return themeLengthRe.MatchString(value)
}

func validateOptionalURL(value string) error {
	if strings.TrimSpace(value) == "" {
		return nil
	}
	u, err := url.ParseRequestURI(value)
	if err != nil {
		return err
	}
	if u.Scheme != "http" && u.Scheme != "https" {
		return errors.New("unsupported url scheme")
	}
	return nil
}

func validateAnalytics(provider string, raw json.RawMessage) error {
	switch provider {
	case "", "plausible", "umami", "ga4", "baidu", "custom":
	default:
		return &badRequestError{"invalid analytics_provider"}
	}
	if provider == "" {
		return nil
	}
	var cfg map[string]any
	if err := json.Unmarshal(normalizedRawMessage(raw), &cfg); err != nil {
		return &badRequestError{"invalid analytics_config"}
	}
	required := map[string][]string{
		"plausible": {"domain"},
		"umami":     {"script_url", "website_id"},
		"ga4":       {"measurement_id"},
		"baidu":     {"site_id"},
		"custom":    {"script"},
	}
	for _, key := range required[provider] {
		if strings.TrimSpace(stringValue(cfg[key])) == "" {
			return &badRequestError{"analytics_config missing " + key}
		}
	}
	if scriptURL := stringValue(cfg["script_url"]); scriptURL != "" {
		if err := validateOptionalURL(scriptURL); err != nil {
			return &badRequestError{"invalid analytics_config script_url"}
		}
	}
	return nil
}

func stringValue(v any) string {
	s, _ := v.(string)
	return s
}

func normalizedRawMessage(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || strings.TrimSpace(string(raw)) == "" || string(raw) == "null" {
		return json.RawMessage(`{}`)
	}
	return raw
}

func cloneRawMessage(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 {
		return nil
	}
	cp := make([]byte, len(raw))
	copy(cp, raw)
	return cp
}

type badRequestError struct {
	message string
}

func (e *badRequestError) Error() string {
	return e.message
}

func isModerationActive(mode string) bool {
	// Only an explicit disabled value may release the review queue. This
	// also preserves the reserved "auto" mode while its engine is unavailable.
	parsed, _ := moderation.ParseMode(mode)
	return mode != "" && parsed != moderation.ModeDisabled
}
