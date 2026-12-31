package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/clientip"
	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// extractStrategyURL resolves a direct storage URL from a strategy's configs for non-local strategies.
// Returns empty string for local/webdav strategies or when link_mode is "proxy".
func extractStrategyURL(strategyType string, configs []byte) string {
	if strategyType == "" || strategyType == "local" || strategyType == "webdav" {
		return ""
	}
	if service.IsProxyLinkMode(configs) {
		return ""
	}
	// Strategy configs also carry non-string values (for example
	// "use_path_style": true), so decode into map[string]any: decoding into
	// map[string]string fails on those documents and used to drop the direct
	// URL entirely for R2/MinIO-style configurations.
	var raw map[string]any
	if err := json.Unmarshal(configs, &raw); err != nil {
		return ""
	}
	base, _ := raw["url"].(string)
	if base == "" {
		base, _ = raw["domain"].(string) // Kodo uses "domain"
	}
	return strings.TrimRight(base, "/")
}

const defaultMaxUploadBytes = 50 << 20 // 50 MiB

type ImageHandler struct {
	pool            *pgxpool.Pool
	db              *sqlc.Queries
	upload          *service.UploadService
	deleter         *service.DeleteService
	baseURL         string
	thumbDir        string
	cfg             *config.Config
	auditUploadLogs bool
	maxUploadBytes  int64
}

func NewImageHandler(db *sqlc.Queries, pool *pgxpool.Pool, upload *service.UploadService, deleter *service.DeleteService, baseURL, thumbDir string, cfg *config.Config, auditUploadLogs bool, maxUploadBytes int64) *ImageHandler {
	if maxUploadBytes <= 0 {
		maxUploadBytes = defaultMaxUploadBytes
	}
	return &ImageHandler{db: db, pool: pool, upload: upload, deleter: deleter, baseURL: baseURL, thumbDir: thumbDir, cfg: cfg, auditUploadLogs: auditUploadLogs, maxUploadBytes: maxUploadBytes}
}

func (h *ImageHandler) Upload(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	source := uploadSource(r)
	observeUpload := func(result, reason string, bytes int64) {
		picmetrics.ObserveUpload(source, result, reason, bytes, time.Since(start))
	}

	r.Body = http.MaxBytesReader(w, r.Body, h.maxUploadBytes)

	// multipartFormMemory sets the max in-memory buffer for form parsing;
	// payloads exceeding this are spilled to temp files on disk.
	const multipartFormMemory = 32 << 20
	if err := r.ParseMultipartForm(multipartFormMemory); err != nil {
		observeUpload("error", "invalid_file", 0)
		Fail(w, http.StatusBadRequest, multipartParseErrorMessage(err, h.maxUploadBytes))
		return
	}

	file, header, err := r.FormFile("file")
	if err != nil {
		observeUpload("error", "invalid_file", 0)
		Fail(w, http.StatusBadRequest, "file is required")
		return
	}
	defer file.Close()

	fileData, err := io.ReadAll(file)
	if err != nil {
		observeUpload("error", "invalid_file", 0)
		Fail(w, http.StatusInternalServerError, "failed to read file")
		return
	}

	// Resolve optional auth
	var userID *int64
	if uid, ok := r.Context().Value(domain.ContextKeyUserID).(int64); ok {
		userID = &uid
	}

	// Optional params
	var strategyID *int64
	if sid := r.FormValue("strategy_id"); sid != "" {
		if v, err := strconv.ParseInt(sid, 10, 64); err == nil {
			strategyID = &v
		}
	}

	var albumID *int64
	if aid := r.FormValue("album_id"); aid != "" {
		if v, err := strconv.ParseInt(aid, 10, 64); err == nil {
			if userID == nil {
				observeUpload("error", "invalid_file", int64(len(fileData)))
				Fail(w, http.StatusBadRequest, "album_id requires authentication")
				return
			}
			if !h.albumBelongsToUser(r.Context(), *userID, v) {
				observeUpload("error", "invalid_file", int64(len(fileData)))
				Fail(w, http.StatusNotFound, "album not found")
				return
			}
			albumID = &v
		}
	}

	var perm *int16
	if p := r.FormValue("permission"); p != "" {
		if v, err := strconv.ParseInt(p, 10, 16); err == nil {
			sv := int16(v)
			perm = &sv
		}
	}

	var expiresAt *time.Time
	if exp := r.FormValue("expires_in"); exp != "" {
		duration, err := time.ParseDuration(exp)
		if err != nil {
			observeUpload("error", "invalid_file", int64(len(fileData)))
			Fail(w, http.StatusBadRequest, "invalid expires_in format")
			return
		}
		t := time.Now().Add(duration)
		expiresAt = &t
	}

	result, err := h.upload.Store(r.Context(), service.UploadParams{
		FileData:   fileData,
		FileName:   header.Filename,
		StrategyID: strategyID,
		AlbumID:    albumID,
		Permission: perm,
		UserID:     userID,
		ClientIP:   clientip.FromRequest(r),
		ExpiresAt:  expiresAt,
	})
	if err != nil {
		observeUpload("error", picmetrics.ClassifyUploadError(err), int64(len(fileData)))
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}
	observeUpload("success", picmetrics.ReasonNone, result.OriginalSizeBytes)

	if h.auditUploadLogs {
		details := map[string]any{
			"source":      uploadSource(r),
			"origin_name": result.Image.OriginName,
			"size_bytes":  result.Image.SizeBytes,
		}
		if userID == nil {
			details["guest"] = true
		}
		writeAuditLog(h.db, r, "image.upload", "image", result.Image.Key, result.Image.OriginName, details)
	}

	Created(w, imageResponse(result.Image, result.Links))
}

func uploadSource(r *http.Request) string {
	if rctx := chi.RouteContext(r.Context()); rctx != nil {
		switch rctx.RoutePattern() {
		case "/api/v1/upload":
			return "web"
		case "/api/v1/images":
			return "api"
		}
	}
	return "api"
}

func (h *ImageHandler) List(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	page, pageSize := parsePagination(r)

	var albumID *int64
	if aid := r.FormValue("album_id"); aid != "" {
		if v, err := strconv.ParseInt(aid, 10, 64); err == nil {
			albumID = &v
		}
	}

	var dateFrom, dateTo *time.Time
	if df := r.FormValue("date_from"); df != "" {
		if t, err := time.Parse(time.RFC3339, df); err == nil {
			dateFrom = &t
		}
	}
	if dt := r.FormValue("date_to"); dt != "" {
		if t, err := time.Parse(time.RFC3339, dt); err == nil {
			dateTo = &t
		}
	}

	var tagIDs []int64
	if tids := r.FormValue("tag_ids"); tids != "" {
		if err := json.Unmarshal([]byte(tids), &tagIDs); err != nil {
			// fallback: try comma separated
			for _, p := range strings.Split(tids, ",") {
				if v, err := strconv.ParseInt(strings.TrimSpace(p), 10, 64); err == nil {
					tagIDs = append(tagIDs, v)
				}
			}
		}
	}

	var permFilter pgtype.Int2
	if pv := r.FormValue("permission"); pv == "0" || pv == "1" {
		if n, err := strconv.ParseInt(pv, 10, 16); err == nil {
			permFilter = pgtype.Int2{Int16: int16(n), Valid: true}
		}
	}

	params := sqlc.ListImagesByUserParams{
		UserID:     domain.PgInt8(userID),
		AlbumID:    domain.PgInt8Ptr(albumID),
		Keyword:    domain.PgTextNonEmpty(r.FormValue("keyword")),
		Extension:  domain.PgTextNonEmpty(r.FormValue("extension")),
		Permission: permFilter,
		DateFrom:   domain.PgTimeWithZonePtr(dateFrom),
		DateTo:     domain.PgTimeWithZonePtr(dateTo),
		TagIds:     tagIDs,
		Limit:      pageSize,
		Offset:     (page - 1) * pageSize,
	}
	images, err := h.db.ListImagesByUser(r.Context(), params)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to list images")
		return
	}

	total, err := h.db.CountImagesByUser(r.Context(), sqlc.CountImagesByUserParams{
		UserID:     domain.PgInt8(userID),
		AlbumID:    domain.PgInt8Ptr(albumID),
		Keyword:    params.Keyword,
		Extension:  params.Extension,
		Permission: params.Permission,
		DateFrom:   params.DateFrom,
		DateTo:     params.DateTo,
		TagIds:     tagIDs,
	})
	if err != nil {
		slog.Warn("failed to count images", "error", err, "user_id", userID)
		total = 0
	}

	items := make([]ImageListItem, len(images))
	strategyBaseCache := make(map[int64]string)
	for i, img := range images {
		var surl string
		if img.StrategyID.Valid {
			sid := img.StrategyID.Int64
			base, ok := strategyBaseCache[sid]
			if !ok {
				base = h.strategyBaseURL(r.Context(), img.StrategyID)
				strategyBaseCache[sid] = base
			}
			surl = joinStrategyURL(base, img.Path, img.Name)
		}
		links := h.buildLinks(img.Key, img.Extension, img.Md5, img.OriginName, surl)
		items[i] = ImageListItem{
			ID:               img.ID,
			Key:              img.Key,
			OriginName:       img.OriginName,
			SizeBytes:        img.SizeBytes,
			Mimetype:         img.Mimetype,
			Extension:        img.Extension,
			Width:            img.Width,
			Height:           img.Height,
			Permission:       img.Permission,
			AlbumID:          domain.PgInt8PtrVal(img.AlbumID),
			URL:              links.URL,
			ThumbnailURL:     links.ThumbnailURL,
			ModerationStatus: img.ModerationStatus,
			StrategyID:       domain.PgInt8PtrVal(img.StrategyID),
			StrategyName:     img.StrategyName.String,
			StrategyType:     img.StrategyType.String,
			ExifData:         img.ExifData,
			OCRText: func(s string) *string {
				if s == "" {
					return nil
				}
				return &s
			}(img.OcrText),
			PHash:     domain.PgInt8PtrVal(img.Phash),
			Links:     links,
			CreatedAt: img.CreatedAt,
		}
	}

	Paginated(w, items, total, page, pageSize)
}

func (h *ImageHandler) Get(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")

	img, err := h.db.GetImageByKey(r.Context(), key)
	if err != nil {
		Fail(w, http.StatusNotFound, "image not found")
		return
	}

	// Check permission
	if img.Permission == int16(domain.PermissionPrivate) {
		userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
		role := domain.RoleUser
		if rVal, rOk := r.Context().Value(domain.ContextKeyRole).(domain.UserRole); rOk {
			role = rVal
		}
		if !ok || (img.UserID.Int64 != userID && role != domain.RoleAdmin) {
			Fail(w, http.StatusNotFound, "image not found")
			return
		}
	}

	links := h.buildLinks(img.Key, img.Extension, img.Md5, img.OriginName, joinStrategyURL(h.strategyBaseURL(r.Context(), img.StrategyID), img.Path, img.Name))
	Success(w, imageResponse(img, links))
}

func (h *ImageHandler) Delete(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")

	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	img, err := h.db.GetImageByKey(r.Context(), key)
	if err != nil {
		Fail(w, http.StatusNotFound, "image not found")
		return
	}

	if img.UserID.Int64 != userID {
		Fail(w, http.StatusForbidden, "not your image")
		return
	}

	if err := h.deleter.DeleteImage(context.WithValue(r.Context(), domain.ContextKeyDeletedBy, "owner"), img.ID); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to delete image")
		return
	}
	writeAuditLog(h.db, r, "image.delete", "image", key, img.OriginName, map[string]any{
		"image_id": img.ID,
	})

	SuccessMessage(w, "deleted")
}

type optionalAlbumID struct {
	Set   bool
	Value *int64
}

func (o *optionalAlbumID) UnmarshalJSON(data []byte) error {
	o.Set = true
	if strings.TrimSpace(string(data)) == "null" {
		o.Value = nil
		return nil
	}
	var v int64
	if err := json.Unmarshal(data, &v); err != nil {
		return err
	}
	o.Value = &v
	return nil
}

type updateImageRequest struct {
	AlbumID    optionalAlbumID `json:"album_id"`
	Permission *int16          `json:"permission"`
}

func (h *ImageHandler) Update(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")

	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req updateImageRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	patch := service.ImagePatch{Permission: req.Permission}
	if req.AlbumID.Set {
		if req.AlbumID.Value != nil && *req.AlbumID.Value <= 0 {
			Fail(w, http.StatusBadRequest, "album_id must be a positive integer or null")
			return
		}
		albumID := domain.PgInt8Ptr(req.AlbumID.Value)
		patch.AlbumID = &albumID
	}
	img, updated, err := service.UpdateImage(r.Context(), h.pool, userID, key, patch)
	if err != nil {
		switch {
		case errors.Is(err, service.ErrImageNotFound):
			Fail(w, http.StatusNotFound, err.Error())
		case errors.Is(err, service.ErrImageOwner):
			Fail(w, http.StatusForbidden, err.Error())
		case errors.Is(err, service.ErrInvalidAlbum):
			Fail(w, http.StatusBadRequest, err.Error())
		default:
			Fail(w, http.StatusInternalServerError, "failed to update image")
		}
		return
	}
	writeAuditLog(h.db, r, "image.update", "image", key, updated.OriginName, map[string]any{
		"before_permission": img.Permission,
		"after_permission":  updated.Permission,
		"before_album_id":   domain.PgInt8PtrVal(img.AlbumID),
		"after_album_id":    domain.PgInt8PtrVal(updated.AlbumID),
	})

	links := h.buildLinks(updated.Key, updated.Extension, updated.Md5, updated.OriginName, joinStrategyURL(h.strategyBaseURL(r.Context(), updated.StrategyID), updated.Path, updated.Name))
	Success(w, imageResponse(updated, links))
}

func (h *ImageHandler) BatchMove(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req struct {
		Keys    []string        `json:"keys"`
		AlbumID optionalAlbumID `json:"album_id"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || !req.AlbumID.Set ||
		(req.AlbumID.Value != nil && *req.AlbumID.Value <= 0) {
		Fail(w, http.StatusBadRequest, "album_id is required and must be a positive integer or null")
		return
	}
	result, err := service.BatchMoveImages(r.Context(), h.pool, userID, req.Keys, domain.PgInt8Ptr(req.AlbumID.Value))
	if err != nil {
		switch {
		case errors.Is(err, service.ErrInvalidMoveKeys), errors.Is(err, service.ErrInvalidAlbum):
			Fail(w, http.StatusBadRequest, err.Error())
		case errors.Is(err, service.ErrImageNotFound):
			Fail(w, http.StatusNotFound, err.Error())
		default:
			slog.Error("batch move failed", "error", err)
			Fail(w, http.StatusInternalServerError, "failed to move images")
		}
		return
	}
	writeAuditLog(h.db, r, "image.batch_move", "image", "", "", map[string]any{
		"album_id": req.AlbumID.Value, "moved": result.Moved, "unchanged": result.Unchanged,
	})
	Success(w, result)
}

type batchDeleteRequest struct {
	Keys []string `json:"keys"`
}

func (h *ImageHandler) BatchDelete(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req batchDeleteRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || len(req.Keys) == 0 {
		Fail(w, http.StatusBadRequest, "keys is required and must be a non-empty array")
		return
	}
	if len(req.Keys) > 200 {
		Fail(w, http.StatusBadRequest, "too many keys, max 200 per batch")
		return
	}

	var deleted, failed int
	for _, key := range req.Keys {
		img, err := h.db.GetImageByKey(r.Context(), key)
		if err != nil || img.UserID.Int64 != userID {
			failed++
			continue
		}
		if err := h.deleter.DeleteImage(context.WithValue(r.Context(), domain.ContextKeyDeletedBy, "owner"), img.ID); err != nil {
			slog.Warn("batch delete failed for image", "key", key, "error", err)
			failed++
			continue
		}
		deleted++
	}
	writeAuditLog(h.db, r, "image.batch_delete", "image", "", "", map[string]any{
		"count":   len(req.Keys),
		"deleted": deleted,
		"failed":  failed,
	})

	Success(w, map[string]int{"deleted": deleted, "failed": failed})
}

func (h *ImageHandler) buildLinks(key, extension, md5, originName string, strategyURL string) domain.ImageLinks {
	return service.LinkBuilder{BaseURL: h.baseURL, StrategyURL: strategyURL}.BuildImageLinks(key, extension, md5, originName)
}

func (h *ImageHandler) strategyBaseURL(ctx context.Context, strategyID pgtype.Int8) string {
	if !strategyID.Valid {
		return ""
	}
	strategy, err := h.db.GetStrategyByID(ctx, strategyID.Int64)
	if err != nil {
		return ""
	}
	return extractStrategyURL(strategy.StrategyType, strategy.Configs)
}

func joinStrategyURL(base, path, name string) string {
	if base == "" {
		return ""
	}
	pathname := path
	if name != "" && path != "" {
		pathname = path + "/" + name
	}
	return strings.TrimRight(base, "/") + "/" + strings.TrimLeft(pathname, "/")
}

func imageResponse(img sqlc.Image, links domain.ImageLinks) ImageResponse {
	return ImageResponse{
		ID:               img.ID,
		Key:              img.Key,
		OriginName:       img.OriginName,
		SizeBytes:        img.SizeBytes,
		Mimetype:         img.Mimetype,
		Extension:        img.Extension,
		Width:            img.Width,
		Height:           img.Height,
		Md5:              img.Md5,
		Sha1:             img.Sha1,
		Permission:       img.Permission,
		AlbumID:          domain.PgInt8PtrVal(img.AlbumID),
		ModerationStatus: img.ModerationStatus,
		ExifData:         img.ExifData,
		OCRText: func(s string) *string {
			if s == "" {
				return nil
			}
			return &s
		}(img.OcrText),
		PHash:     domain.PgInt8PtrVal(img.Phash),
		Links:     links,
		CreatedAt: img.CreatedAt,
	}
}

// thumbnailStatus reports whether the image has a thumbnail. Thumbnails live
// inside the image's storage strategy under _picfast/thumbnails/<md5>.png; the
// legacy thumbnail_dir only holds pre-upgrade files. Statting the legacy
// directory alone made every image on a strategy-based deployment (S3, R2 or a
// local strategy root) report "failed" even though the thumbnail existed and
// /t/<md5>.png served it.
func (h *ImageHandler) thumbnailStatus(ctx context.Context, img sqlc.Image) string {
	// Pre-upgrade thumbnails on local disk still count.
	if h.thumbDir != "" {
		if _, err := os.Stat(filepath.Join(h.thumbDir, img.Md5+".png")); err == nil {
			return "completed"
		}
	}
	if !img.StrategyID.Valid {
		return "failed"
	}
	strategy, err := h.db.GetStrategyByID(ctx, img.StrategyID.Int64)
	if err != nil {
		slog.Warn("pipeline: strategy lookup failed", "image_id", img.ID, "error", err)
		return "failed"
	}
	store, err := service.GetStorageForStrategy(strategy)
	if err != nil {
		slog.Warn("pipeline: storage init failed", "strategy_id", strategy.ID, "error", err)
		return "failed"
	}
	defer func() { _ = store.Close() }()

	if _, err := store.Read(ctx, service.ThumbnailObjectPath(img.Md5)); err != nil {
		if service.IsNotFoundError(err) && domain.ParseStrategyUploadSettings(json.RawMessage(strategy.UploadSettings)).DisableThumbnails {
			return "skipped"
		}
		if !service.IsNotFoundError(err) {
			slog.Warn("pipeline: thumbnail read failed", "md5", img.Md5, "error", err)
		}
		return "failed"
	}
	return "completed"
}

func (h *ImageHandler) Pipeline(w http.ResponseWriter, r *http.Request) {
	key := chi.URLParam(r, "key")

	img, err := h.db.GetImageByKey(r.Context(), key)
	if err != nil {
		Fail(w, http.StatusNotFound, "image not found")
		return
	}

	if img.Permission == int16(domain.PermissionPrivate) {
		userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
		role := domain.RoleUser
		if rVal, rOk := r.Context().Value(domain.ContextKeyRole).(domain.UserRole); rOk {
			role = rVal
		}
		if !ok || (img.UserID.Int64 != userID && role != domain.RoleAdmin) {
			Fail(w, http.StatusNotFound, "image not found")
			return
		}
	}

	processingStatus := "completed"
	if h.cfg.AppSnapshot().SkipImageProcessing {
		processingStatus = "skipped"
	}

	thumbStatus := h.thumbnailStatus(r.Context(), img)

	moderationStatus := img.ModerationStatus
	if moderationStatus == "" {
		moderationStatus = "approved"
	}

	Success(w, map[string]interface{}{
		"upload":     "completed",
		"processing": processingStatus,
		"thumbnail":  thumbStatus,
		"moderation": moderationStatus,
		"updated_at": img.UpdatedAt.UTC().Format(time.RFC3339),
	})
}

func (h *ImageHandler) albumBelongsToUser(ctx context.Context, userID, albumID int64) bool {
	a, err := h.db.GetAlbumByID(ctx, albumID)
	return err == nil && a.UserID == userID
}
