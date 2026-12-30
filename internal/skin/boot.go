package skin

// OAuthProvider describes one enabled OAuth provider exposed to skins.
type OAuthProvider struct {
	ID          string `json:"id"`
	DisplayName string `json:"display_name"`
}

// Boot is the single source of truth for window.__PF_BOOT__ (pf.boot) injected
// into every skin HTML shell by the server.
type Boot struct {
	AppName                   string          `json:"app_name"`
	SiteDescription           string          `json:"site_description"`
	FaviconURL                string          `json:"favicon_url"`
	AllowGuestUpload          bool            `json:"allow_guest_upload"`
	GuestCapacityBytes        int64           `json:"guest_capacity_bytes"`
	GuestImageTTL             string          `json:"guest_image_ttl"`
	DefaultImageTTL           string          `json:"default_image_ttl"`
	AllowRegistration         bool            `json:"allow_registration"`
	AllowOauthRegistration    bool            `json:"allow_oauth_registration"`
	RequireEmailVerification  bool            `json:"require_email_verification"`
	OAuthProviders            []OAuthProvider `json:"oauth_providers"`
	FooterText1               string          `json:"footer_text_1"`
	FooterLink1               string          `json:"footer_link_1"`
	FooterText2               string          `json:"footer_text_2"`
	FooterLink2               string          `json:"footer_link_2"`
	ShowPoweredBy             bool            `json:"show_powered_by"`
	ShowLoginLink             bool            `json:"show_login_link"`
	GuestUploadNoticeTitle    string          `json:"guest_upload_notice_title"`
	GuestUploadNoticeSubtitle string          `json:"guest_upload_notice_subtitle"`
	BaseURL                   string          `json:"base_url"`
	Mode                      string          `json:"mode"`
	AccentColor               string          `json:"accent_color"`
	AmbientColor              bool            `json:"ambient_color"`
	Skin                      string          `json:"skin"`
	ExternalRoutes            []string        `json:"external_routes,omitempty"`
	Route                     string          `json:"route"`
	SkinAPI                   int             `json:"skin_api"`
	Locale                    string          `json:"locale"`
	SetupRequired             bool            `json:"setup_required"`
	Preview                   bool            `json:"preview"`
}
