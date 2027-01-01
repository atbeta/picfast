package handler

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/pglock"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/service/maintenance"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type AdminMaintenanceHandler struct {
	db         *sqlc.Queries
	pool       *pgxpool.Pool
	cfg        *config.Config
	obsHandler *AdminObservabilityHandler
	deleter    *service.DeleteService
}

func NewAdminMaintenanceHandler(db *sqlc.Queries, pool *pgxpool.Pool, cfg *config.Config, obsHandler *AdminObservabilityHandler, deleter *service.DeleteService) *AdminMaintenanceHandler {
	return &AdminMaintenanceHandler{
		db:         db,
		pool:       pool,
		cfg:        cfg,
		obsHandler: obsHandler,
		deleter:    deleter,
	}
}

func (h *AdminMaintenanceHandler) Summary(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()

	usage, err := h.obsHandler.loadUsage(ctx)
	if err != nil {
		slog.Warn("failed to load usage for maintenance", "error", err)
		usage = map[string]any{}
	}

	strategies, err := h.obsHandler.loadStorageStrategyHealth(ctx)
	if err != nil {
		slog.Warn("failed to load strategies for maintenance", "error", err)
		strategies = []map[string]any{}
	}

	backlogCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	backlog, err := h.db.GetJobBacklog(backlogCtx)
	cancel()
	if err != nil {
		slog.Warn("maintenance backlog query failed", "error", err)
		backlog = nil
	}
	risks := h.collectRisks(backlog, usage, strategies)
	di := diskInfo(h.cfg)
	backupInfo := h.backupInfo()
	dbTables := h.tableStats(ctx)
	phashCoverage := h.phashStats(ctx)
	thumbnailStats := h.thumbnailStats()

	resp := map[string]any{
		"generated_at":     time.Now().UTC(),
		"risks":            risks,
		"backlog":          backlog,
		"webhooks_enabled": h.cfg.Webhook.Enabled,
		"storage": map[string]any{
			"disk":       di,
			"strategies": strategies,
		},
		"usage":          usage,
		"backup":         backupInfo,
		"database":       dbTables,
		"phash_coverage": phashCoverage,
	}
	if thumbnailStats != nil {
		resp["thumbnails"] = thumbnailStats
	}
	Success(w, resp)
}

func (h *AdminMaintenanceHandler) collectRisks(backlog []sqlc.GetJobBacklogRow, usage map[string]any, strategies []map[string]any) []map[string]any {
	var risks []map[string]any

	// Check JWT secret
	if h.cfg.UsesDefaultJWTSecret() {
		risks = append(risks, map[string]any{
			"level":   "warn",
			"code":    "default_jwt_secret",
			"message": "JWT secret is using the default value. Set a strong secret for production.",
		})
	}

	// Check storage strategies health
	for _, st := range strategies {
		healthy, _ := st["healthy"].(bool)
		name := getString(st, "name")
		if !healthy {
			risks = append(risks, map[string]any{
				"level":   "error",
				"code":    "strategy_unhealthy",
				"message": name + " is unhealthy: " + getString(st, "error"),
			})
		} else if w := getString(st, "warning"); w != "" {
			risks = append(risks, map[string]any{
				"level":   "warn",
				"code":    "strategy_warning",
				"message": name + ": " + w,
			})
		}
	}

	// Check pending moderation
	if pending, ok := usage["pending_moderation"].(int64); ok && pending > 0 {
		risks = append(risks, map[string]any{
			"level":   "info",
			"code":    "pending_moderation",
			"message": "There are pending images waiting for moderation review.",
			"count":   pending,
		})
	}

	// Check expired images
	var expired int64
	for _, row := range backlog {
		if row.Queue == "expired_images" {
			expired = row.Pending
		}
	}
	if expired > 0 {
		risks = append(risks, map[string]any{
			"level":   "info",
			"code":    "expired_images",
			"message": "There are expired images that can be cleaned up.",
			"count":   expired,
		})
	}

	// Check disk space
	di := diskInfo(h.cfg)
	if freeBytes, ok := di["free_bytes"].(uint64); ok && freeBytes < 1024*1024*1024 { // < 1 GB
		risks = append(risks, map[string]any{
			"level":   "error",
			"code":    "low_disk_space",
			"message": "Disk space is critically low.",
		})
	}

	return risks
}

func (h *AdminMaintenanceHandler) backupInfo() map[string]any {
	dataDir := h.cfg.Storage.LocalRoot
	if dataDir == "" {
		return map[string]any{"status": "no_storage"}
	}

	backupDir := dataDir + "/backups"
	entries, err := os.ReadDir(backupDir)
	if err != nil {
		return map[string]any{"status": "no_backups", "path": backupDir}
	}

	var latest os.FileInfo
	for _, entry := range entries {
		if entry.IsDir() {
			continue
		}
		info, err := entry.Info()
		if err != nil {
			continue
		}
		if latest == nil || info.ModTime().After(latest.ModTime()) {
			latest = info
		}
	}

	if latest == nil {
		return map[string]any{"status": "no_backups", "path": backupDir}
	}

	return map[string]any{
		"status":    "ok",
		"file":      latest.Name(),
		"size":      latest.Size(),
		"timestamp": latest.ModTime().UTC().Format(time.RFC3339),
	}
}

func getString(m map[string]any, key string) string {
	v, _ := m[key].(string)
	return v
}

func (h *AdminMaintenanceHandler) tableStats(ctx context.Context) []map[string]any {
	rows, err := h.pool.Query(ctx, `
		SELECT schemaname, relname, n_live_tup
		FROM pg_stat_user_tables
		ORDER BY n_live_tup DESC
	`)
	if err != nil {
		return nil
	}
	defer rows.Close()

	var tables []map[string]any
	for rows.Next() {
		var schema, name string
		var rowCount int64
		if err := rows.Scan(&schema, &name, &rowCount); err != nil {
			continue
		}
		tables = append(tables, map[string]any{
			"table": name,
			"rows":  rowCount,
		})
	}
	return tables
}

func (h *AdminMaintenanceHandler) phashStats(ctx context.Context) map[string]any {
	var total, withPhash int64
	if err := h.pool.QueryRow(ctx, `SELECT COUNT(*) FROM images`).Scan(&total); err != nil {
		return nil
	}
	if err := h.pool.QueryRow(ctx, `SELECT COUNT(*) FROM images WHERE phash IS NOT NULL`).Scan(&withPhash); err != nil {
		return nil
	}
	return map[string]any{
		"total":      total,
		"with_phash": withPhash,
	}
}

// thumbnailStats counts files left in the legacy on-disk thumbnail
// directory. Thumbnails now live in image storage, so nil is returned (and
// the key omitted) when the legacy directory does not exist.
func (h *AdminMaintenanceHandler) thumbnailStats() map[string]any {
	thumbDir := h.cfg.Storage.ThumbnailDir
	if thumbDir == "" {
		return nil
	}
	if info, err := os.Stat(thumbDir); err != nil || !info.IsDir() {
		return nil
	}

	entries, err := os.ReadDir(thumbDir)
	if err != nil {
		return map[string]any{"error": err.Error(), "on_disk": 0}
	}
	onDisk := 0
	for _, e := range entries {
		if !e.IsDir() && strings.HasSuffix(e.Name(), ".png") {
			onDisk++
		}
	}
	return map[string]any{"on_disk": onDisk, "dir": thumbDir}
}

func (h *AdminMaintenanceHandler) CheckConsistency(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 30*time.Second)
	defer cancel()
	report, err := maintenance.CheckConsistency(ctx, h.pool)
	switch {
	case errors.Is(err, maintenance.ErrCheckInProgress):
		Fail(w, http.StatusConflict, err.Error())
	case errors.Is(ctx.Err(), context.DeadlineExceeded):
		Fail(w, http.StatusGatewayTimeout, "consistency check timed out")
	case err != nil:
		slog.Warn("consistency check failed", "error", err)
		Fail(w, http.StatusInternalServerError, "failed to check data consistency")
	default:
		Success(w, report)
	}
}

func (h *AdminMaintenanceHandler) CleanupExpired(w http.ResponseWriter, r *http.Request) {
	result, err := h.deleter.CleanExpiredImages(r.Context(), int32(h.cfg.Server.ExpiredCleanupBatchSize))
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to clean expired images")
		return
	}
	SuccessMessage(w, fmt.Sprintf("cleaned %d expired images", result.Deleted))
}

func (h *AdminMaintenanceHandler) RecalcPHash(w http.ResponseWriter, r *http.Request) {
	// The advisory lock keeps the "already running" check correct across
	// instances, unlike a per-process atomic flag.
	release, ok, err := pglock.Acquire(r.Context(), h.pool, pglock.KeyRecalcPHash)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to acquire recalc-phash lock")
		return
	}
	if !ok {
		Fail(w, http.StatusConflict, "recalc-phash is already running")
		return
	}

	maxID, err := h.db.GetMaxImageID(r.Context())
	if err != nil {
		release()
		Fail(w, http.StatusInternalServerError, "failed to get max image id")
		return
	}

	go func() {
		defer release()
		bgCtx := context.Background()
		processed := 0
		skipped := 0
		lastID := int64(0)
		for lastID < maxID {
			images, err := h.db.GetImagesForPHashRecalc(bgCtx, sqlc.GetImagesForPHashRecalcParams{
				AfterID:   lastID,
				BatchSize: 100,
			})
			if err != nil {
				slog.Error("recalc-phash: query failed", "error", err)
				break
			}
			if len(images) == 0 {
				break
			}
			for _, img := range images {
				lastID = img.ID
				strategy, err := h.db.GetStrategyByID(bgCtx, img.StrategyID.Int64)
				if err != nil {
					slog.Warn("recalc-phash: strategy lookup failed", "image_id", img.ID, "error", err)
					skipped++
					continue
				}
				store, err := service.GetStorageForStrategy(strategy)
				if err != nil {
					slog.Warn("recalc-phash: storage init failed", "image_id", img.ID, "error", err)
					skipped++
					continue
				}
				pathname := img.Name
				if img.Path != "" && img.Path != "." {
					pathname = img.Path + "/" + img.Name
				}
				data, err := store.Read(bgCtx, pathname)
				store.Close()
				if err != nil {
					slog.Warn("recalc-phash: read failed", "image_id", img.ID, "error", err)
					h.db.UpdateImagePHash(bgCtx, sqlc.UpdateImagePHashParams{
						ID:    img.ID,
						Phash: pgtype.Int8{Int64: -1, Valid: true},
					})
					skipped++
					continue
				}
				phash, err := service.ComputePHash(data)
				if err != nil {
					slog.Warn("recalc-phash: compute failed", "image_id", img.ID, "error", err)
					h.db.UpdateImagePHash(bgCtx, sqlc.UpdateImagePHashParams{
						ID:    img.ID,
						Phash: pgtype.Int8{Int64: -1, Valid: true},
					})
					skipped++
					continue
				}
				if err := h.db.UpdateImagePHash(bgCtx, sqlc.UpdateImagePHashParams{
					ID:    img.ID,
					Phash: pgtype.Int8{Int64: int64(phash), Valid: true},
				}); err != nil {
					slog.Warn("recalc-phash: update failed", "image_id", img.ID, "error", err)
					skipped++
					continue
				}
				processed++
			}
		}
		slog.Info("recalc-phash complete", "processed", processed, "skipped", skipped)
	}()

	SuccessMessage(w, fmt.Sprintf("recalc-phash started, processing up to %d images in background", maxID))
}
