package router

import (
	"bytes"
	"context"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/pprof"
	"os"
	"strings"
	"time"

	"github.com/atbeta/picfast/api"
	"github.com/atbeta/picfast/internal/clientip"
	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/docsui"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/handler"
	"github.com/atbeta/picfast/internal/handler/middleware"
	"github.com/atbeta/picfast/internal/jobs"
	"github.com/atbeta/picfast/internal/service"
	mailservice "github.com/atbeta/picfast/internal/service/mail"
	"github.com/atbeta/picfast/internal/service/moderation"
	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/service/webhook"
	"github.com/atbeta/picfast/internal/sitesettings"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/version"
	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
	"github.com/jackc/pgx/v5/pgxpool"
	"go.yaml.in/yaml/v3"
)

func New(
	queries *sqlc.Queries,
	pool *pgxpool.Pool,
	cfg *config.Config,
	jwtSvc *handler.JWTService,
	spaHandler *handler.SPAHandler,
	mailSender mailservice.Sender,
	refresher *sitesettings.Refresher,
) (http.Handler, *jobs.Runner) {
	r := chi.NewRouter()

	r.Use(middleware.StructuredLogger)
	r.Use(middleware.SecurityHeaders(cfg))
	r.Use(chimw.Recoverer)
	// Re-read site_settings saved by another instance at most once per
	// refresh interval; local writes already update this process.
	if refresher != nil {
		r.Use(refresher.Middleware)
	}
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx := context.WithValue(r.Context(), domain.ContextKeyOriginalAddr, r.RemoteAddr)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	})
	r.Use(func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if clientip.IsTrustedProxy(r.RemoteAddr) {
				chimw.RealIP(next).ServeHTTP(w, r)
			} else {
				next.ServeHTTP(w, r)
			}
		})
	})
	r.Use(chimw.RequestID)
	if cfg.Server.ReadTimeout > 0 {
		r.Use(chimw.Timeout(cfg.Server.ReadTimeout))
	}
	r.Use(middleware.Metrics)
	r.Use(middleware.RequireSetupCompleteForWrites(queries))

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		status := map[string]interface{}{
			"status":    "ok",
			"database":  "ok",
			"storage":   "ok",
			"timestamp": time.Now().UTC().Format(time.RFC3339),
		}
		code := http.StatusOK

		if err := pool.Ping(r.Context()); err != nil {
			status["status"] = "degraded"
			status["database"] = err.Error()
			code = http.StatusServiceUnavailable
		}

		for _, dir := range []string{cfg.Storage.LocalRoot} {
			if dir == "" {
				continue
			}
			if _, err := os.Stat(dir); err != nil {
				if os.IsNotExist(err) {
					if mkErr := os.MkdirAll(dir, 0755); mkErr != nil {
						status["status"] = "degraded"
						status["storage"] = "cannot create " + dir + ": " + mkErr.Error()
						code = http.StatusServiceUnavailable
					}
				} else {
					status["status"] = "degraded"
					status["storage"] = "cannot access " + dir + ": " + err.Error()
					code = http.StatusServiceUnavailable
				}
			}
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		if err := json.NewEncoder(w).Encode(status); err != nil {
			slog.Warn("failed to write health response", "error", err)
		}
	})

	// Liveness probe: no DB or disk access; safe for PaaS health checks.
	r.Get("/healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		if err := json.NewEncoder(w).Encode(map[string]string{"status": "ok"}); err != nil {
			slog.Warn("failed to write healthz response", "error", err)
		}
	})

	// Readiness probe: database ping only.
	r.Get("/readyz", func(w http.ResponseWriter, r *http.Request) {
		status := map[string]string{"status": "ok"}
		code := http.StatusOK

		if err := pool.Ping(r.Context()); err != nil {
			status["status"] = "unavailable"
			status["database"] = err.Error()
			code = http.StatusServiceUnavailable
		}

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		if err := json.NewEncoder(w).Encode(status); err != nil {
			slog.Warn("failed to write readyz response", "error", err)
		}
	})

	serveOpenAPISpec := func(format string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Access-Control-Allow-Origin", "*")
			w.Header().Set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
			if r.Method == http.MethodOptions {
				w.WriteHeader(http.StatusNoContent)
				return
			}
			raw := bytes.Clone(api.OpenAPISpec)
			if len(raw) == 0 {
				http.Error(w, "openapi spec not found", http.StatusNotFound)
				return
			}
			server := cfg.ServerSnapshot()
			baseURL := strings.TrimRight(server.BaseURL, "/")
			if baseURL != "" {
				raw = []byte(strings.Replace(string(raw), "http://localhost:8080/api/v1", baseURL+"/api/v1", 1))
			}
			if v := strings.TrimSpace(version.Version); v != "" {
				raw = []byte(strings.ReplaceAll(string(raw), `version: "1.0"`, fmt.Sprintf(`version: "%s"`, v)))
			}

			if format == "json" {
				var spec any
				if err := yaml.Unmarshal(raw, &spec); err != nil {
					http.Error(w, "failed to parse openapi spec", http.StatusInternalServerError)
					return
				}
				w.Header().Set("Content-Type", "application/json; charset=utf-8")
				enc := json.NewEncoder(w)
				enc.SetIndent("", "  ")
				if err := enc.Encode(spec); err != nil {
					slog.Warn("failed to write openapi json spec", "error", err)
				}
				return
			}

			w.Header().Set("Content-Type", "application/yaml; charset=utf-8")
			if _, err := w.Write(raw); err != nil {
				slog.Warn("failed to write openapi spec", "error", err)
			}
		}
	}
	r.Get("/openapi.yaml", serveOpenAPISpec("yaml"))
	r.Head("/openapi.yaml", serveOpenAPISpec("yaml"))
	r.Options("/openapi.yaml", serveOpenAPISpec("yaml"))
	r.Get("/openapi.json", serveOpenAPISpec("json"))
	r.Head("/openapi.json", serveOpenAPISpec("json"))
	r.Options("/openapi.json", serveOpenAPISpec("json"))
	r.Get("/docs", func(w http.ResponseWriter, r *http.Request) {
		server := cfg.ServerSnapshot()
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if _, err := w.Write([]byte(fmt.Sprintf(`<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>PicFast API Docs</title>
  </head>
  <body>
    <script id="api-reference" data-url="%s"></script>
    <script src="/docs/assets/scalar-api-reference.js"></script>
  </body>
</html>`, server.BaseURL+"/openapi.yaml"))); err != nil {
			slog.Warn("failed to write docs page", "error", err)
		}
	})
	docsAssets, err := fs.Sub(docsui.Assets, "static")
	if err != nil {
		slog.Error("failed to load embedded docs assets", "error", err)
	} else {
		docsFS := http.StripPrefix("/docs/assets/", http.FileServerFS(docsAssets))
		r.Get("/docs/assets/*", func(w http.ResponseWriter, r *http.Request) {
			docsFS.ServeHTTP(w, r)
		})
	}

	// Services
	eventEmitter := events.NewOutboxEmitter(queries)
	uploadSvc := service.NewUploadService(queries, pool, cfg, eventEmitter)
	deleteSvc := service.NewDeleteService(queries, pool, cfg.Storage.ThumbnailDir, eventEmitter)

	webhookSvc := webhook.NewService(queries, cfg.Webhook.MaxPerUser, cfg.SecretKeyBytes())
	runner := jobs.NewRunner(queries, pool, cfg)
	whHandler := handler.NewWebhookHandler(queries, webhookSvc, runner.Delivery())

	// Handlers
	authHandler := handler.NewAuthHandler(queries, pool, jwtSvc, cfg, mailSender, eventEmitter)
	oauthHandler := handler.NewOAuthHandler(queries, pool, jwtSvc, cfg)
	setupHandler := handler.NewSetupHandler(queries, pool, jwtSvc, cfg)
	userHandler := handler.NewUserHandler(queries)
	imageHandler := handler.NewImageHandler(queries, pool, uploadSvc, deleteSvc, cfg.Server.BaseURL, cfg.Storage.ThumbnailDir, cfg, cfg.App.AuditUploadLogs, cfg.App.MaxUploadBytes)
	tagHandler := handler.NewTagHandler(queries)
	albumHandler := handler.NewAlbumHandler(queries, pool)
	fileHandler := handler.NewFileHandler(queries, cfg.Server.BaseURL, cfg.Storage.ThumbnailDir)
	adminGroupHandler := handler.NewAdminGroupHandler(queries, pool)
	adminStrategyHandler := handler.NewAdminStrategyHandler(queries)
	adminUserHandler := handler.NewAdminUserHandler(queries)
	adminImageHandler := handler.NewAdminImageHandler(queries, deleteSvc, cfg.Server.BaseURL)
	adminSettingHandler := handler.NewAdminSettingHandler(cfg, queries, pool, eventEmitter, mailSender != nil && mailSender.Ready())
	adminAuditHandler := handler.NewAdminAuditHandler(queries)
	adminObservabilityHandler := handler.NewAdminObservabilityHandler(queries, pool, cfg, mailSender != nil && mailSender.Ready())
	adminMaintenanceHandler := handler.NewAdminMaintenanceHandler(queries, pool, cfg, adminObservabilityHandler, deleteSvc)

	var webDir string
	var spaFallback http.Handler
	if spaHandler != nil {
		webDir = spaHandler.WebDir()
		spaFallback = spaHandler
	}
	skinRuntime := handler.NewSkinRuntime(cfg, queries, webDir, spaFallback)
	skinAdminHandler := handler.NewSkinAdminHandler(skinRuntime, adminSettingHandler)

	// Content Moderation — resolved per request so admin setting changes take
	// effect without a restart. The initial For call preserves the startup
	// warning for a misconfigured mode.
	modResolver := moderation.NewResolver(queries)
	modResolver.For(cfg.AppSnapshot().ModerationMode)
	modMiddleware := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			moderator := modResolver.For(cfg.AppSnapshot().ModerationMode)
			next.ServeHTTP(w, r.WithContext(moderation.WithModerator(r.Context(), moderator)))
		})
	}

	loginLimiter := middleware.NewRateLimiter(5, time.Minute)
	mailActionLimiter := middleware.NewRateLimiter(3, 10*time.Minute)
	oauthStartLimiter := middleware.NewRateLimiter(10, time.Minute)
	oauthCallbackLimiter := middleware.NewRateLimiter(5, time.Minute)
	oauthLinkLimiter := middleware.NewRateLimiter(10, time.Minute)
	jobsLimiter := middleware.NewRateLimiter(10, time.Minute)
	totpManageLimiter := middleware.NewRateLimiter(10, time.Minute)
	clientIPKey := func(r *http.Request) string {
		return clientip.FromRequest(r)
	}

	// External trigger for the background jobs, for deployments where the
	// embedded scheduler is disabled (jobs.embedded=false). Guarded by a
	// bearer token; when jobs.token is empty the route is not registered.
	// Rate limiting runs before the token check so token guessing is also
	// throttled.
	if cfg.Jobs.Token != "" {
		r.With(middleware.RateLimit("jobs", jobsLimiter, clientIPKey)).
			Post("/internal/jobs/run", jobsRunHandler(runner, cfg.Jobs.Token))
	}

	// Image file serving: /i/{key}.{ext} — with OptionalAuth so private images can be accessed by owner
	r.With(middleware.OptionalAuth(middleware.NewJWTAuthenticator(jwtSvc))).Get("/i/{key}.{ext}", fileHandler.ServeImage)

	// Thumbnail serving: /t/{hash}.png
	r.With(middleware.OptionalAuth(middleware.NewJWTAuthenticator(jwtSvc))).Get("/t/{hash}.png", fileHandler.ServeThumbnail)

	r.Route("/api/v1", func(r chi.Router) {
		// Public site config
		r.Get("/config", func(w http.ResponseWriter, r *http.Request) {
			server, app := cfg.RuntimeSnapshot()
			setupRequired := false
			if count, err := queries.CountUsers(r.Context()); err != nil {
				handler.Fail(w, http.StatusServiceUnavailable, "failed to read setup status")
				return
			} else {
				setupRequired = count == 0
			}
			providerList := cfg.OAuthProviderList()
			handler.Success(w, map[string]interface{}{
				"app_name":                     app.Name,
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
				"require_email_verification":   app.RequireEmailVerification && mailSender != nil && mailSender.Ready(),
				"base_url":                     server.BaseURL,
				"default_image_ttl":            app.DefaultImageTTL.String(),
				"guest_image_ttl":              app.GuestImageTTL.String(),
				"footer_text_1":                app.FooterText1,
				"footer_link_1":                app.FooterLink1,
				"footer_text_2":                app.FooterText2,
				"footer_link_2":                app.FooterLink2,
				"show_powered_by":              app.ShowPoweredBy,
				"guest_upload_notice_title":    app.GuestUploadNoticeTitle,
				"guest_upload_notice_subtitle": app.GuestUploadNoticeSubtitle,
				"show_login_link":              app.ShowLoginLink,
				"analytics_provider":           app.AnalyticsProvider,
				"analytics_config":             normalizeJSON(app.AnalyticsConfig),
				"theme_config":                 normalizeJSON(app.ThemeConfig),
				"interface_config":             normalizeJSON(app.InterfaceConfig),
				"experience_config":            normalizeJSON(app.ExperienceConfig),
				"github_url":                   version.DefaultGitHubURL(),
				"setup_required":               setupRequired,
				"oauth_providers":              providerList,
				"image_capabilities":           service.Capabilities(),
			})
		})
		r.Get("/version", func(w http.ResponseWriter, r *http.Request) {
			handler.Success(w, version.Info())
		})
		r.Get("/events/types", whHandler.ListEventTypes)

		// First-run setup
		r.Route("/setup", func(r chi.Router) {
			r.Get("/status", setupHandler.Status)
			r.Post("/admin", setupHandler.CreateAdmin)
		})

		// Auth
		r.Route("/auth", func(r chi.Router) {
			r.Post("/register", authHandler.Register)
			r.Post("/verify-email", authHandler.VerifyEmail)
			r.With(middleware.RateLimit("mail", mailActionLimiter, clientIPKey)).Post("/resend-verification", authHandler.ResendVerification)
			r.With(middleware.RateLimit("mail", mailActionLimiter, clientIPKey)).Post("/forgot-password", authHandler.ForgotPassword)
			r.Post("/reset-password", authHandler.ResetPassword)
			r.With(middleware.RateLimit("login", loginLimiter, clientIPKey)).
				Post("/login", authHandler.Login)
			r.With(middleware.RateLimit("login", loginLimiter, clientIPKey)).
				Post("/login/totp", authHandler.LoginTOTP)
			r.Post("/refresh", authHandler.Refresh)

			// OAuth
			r.Route("/oauth", func(r chi.Router) {
				r.Get("/providers", oauthHandler.Providers)
				r.With(middleware.RateLimit("oauth", oauthStartLimiter, clientIPKey)).
					Get("/{provider}", oauthHandler.Start)
				r.With(middleware.RateLimit("oauth", oauthCallbackLimiter, clientIPKey)).
					Get("/{provider}/callback", oauthHandler.Callback)
			})
		})

		// Authenticated user routes: MCP-accessible routes accept both JWT and API Token;
		// other user routes only accept JWT (e.g. logout, profile update, tokens CRUD).
		// Write operations within the dual-auth group require "write" scope when
		// authenticated via API token; JWT sessions have no scope restriction.
		dualAuth := middleware.DualAuth(middleware.NewJWTAuthenticator(jwtSvc), queries)

		r.Group(func(r chi.Router) {
			r.Use(dualAuth)

			r.Get("/users/me", userHandler.GetProfile)

			// Images — write operations require "write" scope for API tokens
			r.With(modMiddleware, middleware.RequireScope("write")).Post("/images", imageHandler.Upload)
			r.Get("/images", imageHandler.List)
			r.Get("/images/{key}", imageHandler.Get)
			r.With(middleware.RequireScope("write")).Delete("/images/{key}", imageHandler.Delete)
			r.With(middleware.RequireScope("write")).Post("/images/batch-delete", imageHandler.BatchDelete)
			r.With(middleware.RequireScope("write")).Post("/images/batch-move", imageHandler.BatchMove)
			r.With(middleware.RequireScope("write")).Patch("/images/{key}", imageHandler.Update)

			r.Get("/images/{key}/pipeline", imageHandler.Pipeline)

			r.Get("/images/{id}/tags", tagHandler.GetImageTags)
			r.Post("/images/{id}/tags", tagHandler.AddToImage)
			r.Delete("/images/{id}/tags/{tagId}", tagHandler.RemoveFromImage)

			r.Route("/tags", func(r chi.Router) {
				r.Get("/", tagHandler.List)
				r.Post("/", tagHandler.Create)
			})

			// Albums — write operations require "write" scope for API tokens
			r.Get("/albums", albumHandler.List)
			r.With(middleware.RequireScope("write")).Post("/albums", albumHandler.Create)
			r.With(middleware.RequireScope("write")).Put("/albums/{id}", albumHandler.Update)
			r.With(middleware.RequireScope("write")).Delete("/albums/{id}", albumHandler.Delete)

			// Strategies the caller may upload to. Configs stay admin-only:
			// they hold bucket credentials and WebDAV passwords.
			r.Get("/strategies", adminStrategyHandler.ListAvailable)
		})

		r.Group(func(r chi.Router) {
			r.Use(middleware.Auth(middleware.NewJWTAuthenticator(jwtSvc)))

			r.Post("/auth/logout", authHandler.Logout)
			r.Put("/users/me", userHandler.UpdateProfile)

			// Two-factor authentication (TOTP)
			r.Get("/auth/totp", authHandler.GetTOTPStatus)
			r.With(middleware.Admin, middleware.RateLimit("totp", totpManageLimiter, clientIPKey)).
				Post("/auth/totp/setup", authHandler.SetupTOTP)
			r.With(middleware.Admin, middleware.RateLimit("totp", totpManageLimiter, clientIPKey)).
				Post("/auth/totp/enable", authHandler.EnableTOTP)
			r.With(middleware.RateLimit("totp", totpManageLimiter, clientIPKey)).
				Post("/auth/totp/disable", authHandler.DisableTOTP)
			r.With(middleware.RateLimit("totp", totpManageLimiter, clientIPKey)).
				Post("/auth/totp/recovery-codes", authHandler.RegenerateRecoveryCodes)

			// OAuth link/unlink
			r.With(middleware.RateLimit("oauth", oauthLinkLimiter, clientIPKey)).
				Post("/auth/oauth/{provider}/link/prepare", oauthHandler.PrepareLink)
			r.With(middleware.RateLimit("oauth", oauthLinkLimiter, clientIPKey)).
				Get("/auth/oauth/{provider}/link", oauthHandler.Link)
			r.With(middleware.RateLimit("oauth", oauthLinkLimiter, clientIPKey)).
				Delete("/auth/oauth/{provider}", oauthHandler.Unlink)
			r.Get("/auth/oauth/identities", oauthHandler.Identities)

			// API Tokens (for API / MCP integration)
			apiTokenHandler := handler.NewAPITokenHandler(queries)
			r.Post("/api-tokens", apiTokenHandler.Create)
			r.Get("/api-tokens", apiTokenHandler.List)
			r.Delete("/api-tokens/{id}", apiTokenHandler.Delete)

			// Webhooks
			r.Route("/webhooks", func(r chi.Router) {
				r.Get("/", whHandler.List)
				r.Post("/", whHandler.Create)
				r.Get("/{id}", whHandler.Get)
				r.Put("/{id}", whHandler.Update)
				r.Delete("/{id}", whHandler.Delete)
				r.Post("/{id}/rotate-secret", whHandler.RotateSecret)
				r.Post("/{id}/test", whHandler.TestWebhook)
				r.Get("/{id}/deliveries", whHandler.ListDeliveries)
			})
			r.Get("/webhook-deliveries/{id}", whHandler.GetDelivery)
			r.Post("/webhook-deliveries/{id}/replay", whHandler.ReplayDelivery)
		})

		// Optional auth for guest upload (also accepts API tokens). Tokens must
		// carry the "write" scope: the JWT and guest paths have no scopes, so
		// RequireScope only filters read-only API tokens.
		r.With(middleware.OptionalDualAuth(middleware.NewJWTAuthenticator(jwtSvc), queries), middleware.RequireScope("write")).
			Post("/upload", imageHandler.Upload)
		r.With(middleware.OptionalDualAuth(middleware.NewJWTAuthenticator(jwtSvc), queries)).
			Get("/public/images/{key}", imageHandler.Get)

			// ShareX endpoints
		sharexHandler := handler.NewShareXHandler(uploadSvc, cfg.Server.BaseURL, cfg.App.MaxUploadBytes, queries, cfg.App.AuditUploadLogs)
		r.With(middleware.OptionalDualAuth(middleware.NewJWTAuthenticator(jwtSvc), queries), middleware.RequireScope("write"), modMiddleware).Post("/sharex/upload", sharexHandler.Upload)
		r.Get("/sharex/config", sharexHandler.Config)

		// Flat upload endpoints (PicGo, uPic, Dropshare, etc.)
		flatHandler := handler.NewFlatUploadHandler(uploadSvc, cfg.Server.BaseURL, cfg.App.MaxUploadBytes, queries, cfg.App.AuditUploadLogs)
		r.With(middleware.OptionalDualAuth(middleware.NewJWTAuthenticator(jwtSvc), queries), middleware.RequireScope("write"), modMiddleware).Post("/flat/upload", flatHandler.Upload)

		// Admin routes
		r.Route("/admin", func(r chi.Router) {
			r.Use(middleware.Auth(middleware.NewJWTAuthenticator(jwtSvc)))

			r.Use(middleware.Admin)

			r.Get("/users", adminUserHandler.List)
			r.Get("/users/{id}", adminUserHandler.Get)
			r.Put("/users/{id}", adminUserHandler.Update)
			r.Delete("/users/{id}", adminUserHandler.Delete)

			r.Get("/groups", adminGroupHandler.List)
			r.Get("/groups/{id}", adminGroupHandler.Get)
			r.Post("/groups", adminGroupHandler.Create)
			r.Put("/groups/{id}", adminGroupHandler.Update)
			r.Delete("/groups/{id}", adminGroupHandler.Delete)
			r.Put("/groups/{id}/strategies", adminGroupHandler.SetStrategies)

			r.Get("/strategies", adminStrategyHandler.List)
			r.Get("/strategies/{id}", adminStrategyHandler.Get)
			r.Post("/strategies", adminStrategyHandler.Create)
			r.Put("/strategies/{id}", adminStrategyHandler.Update)
			r.Delete("/strategies/{id}", adminStrategyHandler.Delete)

			// Strategy health check
			r.Get("/strategies/health", func(w http.ResponseWriter, r *http.Request) {
				strategies, err := queries.ListStrategies(r.Context())
				if err != nil {
					slog.Warn("failed to list strategies for health check", "error", err)
					handler.Fail(w, http.StatusInternalServerError, "failed to list strategies")
					return
				}
				results := make([]map[string]interface{}, 0, len(strategies))
				for _, st := range strategies {
					store, err := service.GetStorageForStrategy(st)
					item := map[string]interface{}{
						"id":      st.ID,
						"name":    st.Name,
						"type":    st.StrategyType,
						"healthy": false,
					}
					if err != nil {
						item["error"] = "failed to init: " + err.Error()
					} else {
						defer store.Close()
						health := storage.Probe(r.Context(), store)
						item["healthy"] = health.Healthy
						if health.Error != "" {
							item["error"] = health.Error
						}
						if health.Warning != "" {
							item["warning"] = health.Warning
						}
					}
					results = append(results, item)
				}
				handler.Success(w, results)
			})

			r.Get("/images", adminImageHandler.List)
			r.Delete("/images/{id}", adminImageHandler.Delete)

			// Content moderation (admin only)
			modHandler := handler.NewModerationHandler(queries, pool, cfg.ServerSnapshot().BaseURL, eventEmitter)
			r.Get("/moderation/pending", modHandler.ListPending)
			r.Post("/moderation/{id}/approve", modHandler.Approve)
			r.Post("/moderation/{id}/reject", modHandler.Reject)

			r.Get("/settings", adminSettingHandler.Get)
			r.Put("/settings", adminSettingHandler.Update)
			r.Get("/skins", skinAdminHandler.List)
			r.Post("/skins/registry/refresh", skinAdminHandler.RefreshRegistry)
			r.Put("/skins/active", skinAdminHandler.Activate)
			r.Put("/skins/settings", skinAdminHandler.UpdateSettings)
			r.Post("/skins/install", skinAdminHandler.Install)
			r.Post("/skins/install-official", skinAdminHandler.InstallOfficial)
			r.Post("/skins/install-remote", skinAdminHandler.InstallRemote)
			r.Delete("/skins/{id}", skinAdminHandler.Delete)
			r.Get("/audit-logs", adminAuditHandler.List)
			r.Get("/observability/summary", adminObservabilityHandler.Summary)
			r.Get("/maintenance/summary", adminMaintenanceHandler.Summary)
			r.Post("/maintenance/check-consistency", adminMaintenanceHandler.CheckConsistency)
			r.Post("/maintenance/cleanup-expired", adminMaintenanceHandler.CleanupExpired)
			r.Post("/maintenance/recalc-phash", adminMaintenanceHandler.RecalcPHash)

			if cfg.ServerSnapshot().EnablePprof {
				// Debug / pprof (admin only)
				r.Route("/debug", func(r chi.Router) {
					r.Get("/pprof/", func(w http.ResponseWriter, req *http.Request) {
						pprof.Index(w, req)
					})
					r.Get("/pprof/cmdline", func(w http.ResponseWriter, req *http.Request) {
						pprof.Cmdline(w, req)
					})
					r.Get("/pprof/profile", func(w http.ResponseWriter, req *http.Request) {
						pprof.Profile(w, req)
					})
					r.Get("/pprof/symbol", func(w http.ResponseWriter, req *http.Request) {
						pprof.Symbol(w, req)
					})
					r.Get("/pprof/trace", func(w http.ResponseWriter, req *http.Request) {
						pprof.Trace(w, req)
					})
					r.Get("/pprof/goroutine", pprof.Handler("goroutine").ServeHTTP)
					r.Get("/pprof/heap", pprof.Handler("heap").ServeHTTP)
					r.Get("/pprof/allocs", pprof.Handler("allocs").ServeHTTP)
					r.Get("/pprof/threadcreate", pprof.Handler("threadcreate").ServeHTTP)
					r.Get("/pprof/block", pprof.Handler("block").ServeHTTP)
					r.Get("/pprof/mutex", pprof.Handler("mutex").ServeHTTP)
				})
			}
		})
	})

	// Skin runtime assets and kit (always served directly, never via SPA fallback)
	r.Get("/_skin-kit/v1.js", skinRuntime.ServeKit)
	r.Head("/_skin-kit/v1.js", skinRuntime.ServeKit)
	r.Get("/_skin-kit/skin.schema.json", skinRuntime.ServeContractFile("schema"))
	r.Get("/_skin-kit/contract.json", skinRuntime.ServeContractFile("contract"))
	r.Get("/_skin-kit/SKILL.md", skinRuntime.ServeContractFile("skill"))
	r.Get("/skins/*", skinRuntime.ServeAsset)
	r.Head("/skins/*", skinRuntime.ServeAsset)
	r.Get("/official-skins/*", skinRuntime.ServeOfficialFile)
	r.Head("/official-skins/*", skinRuntime.ServeOfficialFile)

	// SPA frontend and skin page dispatch — must be last so API routes take priority
	if spaHandler != nil {
		r.Group(func(r chi.Router) {
			r.Use(middleware.OptionalAuth(middleware.NewJWTAuthenticator(jwtSvc)))
			for _, pattern := range []string{"/", "/gallery", "/upload", "/albums", "/tags", "/images/{key}"} {
				r.Get(pattern, skinRuntime.ServePage)
				r.Head(pattern, skinRuntime.ServePage)
			}
		})
		r.Get("/console", skinRuntime.ServeLegacyConsoleRedirect)
		r.Head("/console", skinRuntime.ServeLegacyConsoleRedirect)
		r.Get("/console/*", skinRuntime.ServeLegacyConsoleRedirect)
		r.Head("/console/*", skinRuntime.ServeLegacyConsoleRedirect)

		r.NotFound(spaHandler.Serve)
	}

	return r, runner
}

// jobsRunHandler serves POST /internal/jobs/run: bearer-token checked, then
// one synchronous RunOnce. The run context survives client disconnects
// (WithoutCancel) so a dropped HTTP request cannot abort a delivery halfway.
func jobsRunHandler(runner *jobs.Runner, token string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		provided, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !ok || subtle.ConstantTimeCompare([]byte(provided), []byte(token)) != 1 {
			w.Header().Set("WWW-Authenticate", "Bearer")
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}

		ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 55*time.Second)
		defer cancel()
		report := runner.RunOnce(ctx)

		w.Header().Set("Content-Type", "application/json")
		status := http.StatusOK
		if report.Failed() {
			status = http.StatusInternalServerError
		}
		w.WriteHeader(status)
		if err := json.NewEncoder(w).Encode(report); err != nil {
			slog.Warn("failed to write jobs report", "error", err)
		}
	}
}

func normalizeJSON(raw json.RawMessage) json.RawMessage {
	if len(raw) == 0 || string(raw) == "null" {
		return json.RawMessage(`{}`)
	}
	return raw
}
