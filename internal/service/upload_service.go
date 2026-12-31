package service

import (
	"context"
	"crypto/sha1"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/service/moderation"
	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

type UploadService struct {
	db      *sqlc.Queries
	pool    *pgxpool.Pool
	config  *config.Config
	emitter events.Emitter
	// newStorage builds the storage backend for a strategy; a field so
	// tests can substitute a fake.
	newStorage func(sqlc.Strategy) (storage.Storage, error)

	totalImages atomic.Int64
	countInit   sync.Once
}

type uploadIdentity struct {
	group               sqlc.Group
	userID              int64
	groupID             int64
	isAdmin             bool
	preferredStrategyID *int64
	processing          imageProcessingConfig
	email               string
	name                string
}

type imageProcessingConfig struct {
	Quality          int
	Format           string
	StripExif        bool
	EnableWatermark  bool
	WatermarkConfigs *domain.WatermarkConfig
	SkipProcessing   bool
}

type processedUploadImage struct {
	data      []byte
	width     int
	height    int
	processed bool
}

func NewUploadService(db *sqlc.Queries, pool *pgxpool.Pool, cfg *config.Config, emitter events.Emitter) *UploadService {
	return &UploadService{db: db, pool: pool, config: cfg, emitter: emitter, newStorage: GetStorageForStrategy}
}

// totalImagesCount lazily seeds the atomic counter from the database,
// then returns the in-memory count. The count is incremented locally after
// each successful insert, so it stays accurate without per-upload queries.
func (s *UploadService) totalImagesCount(ctx context.Context) int64 {
	s.countInit.Do(func() {
		count, err := s.db.CountAllImages(ctx, sqlc.CountAllImagesParams{})
		if err != nil {
			slog.Warn("failed to seed image count, starting from zero", "error", err)
			return
		}
		s.totalImages.Store(count)
	})
	return s.totalImages.Load()
}

type UploadParams struct {
	FileData   []byte
	FileName   string
	StrategyID *int64
	AlbumID    *int64
	Permission *int16
	UserID     *int64
	ClientIP   string
	ExpiresAt  *time.Time
}

type UploadResult struct {
	Image             sqlc.Image
	Links             domain.ImageLinks
	GroupConfig       domain.GroupConfig
	OriginalSizeBytes int64
	StoredSizeBytes   int64
	Processed         bool
}

func (s *UploadService) Store(ctx context.Context, params UploadParams) (*UploadResult, error) {
	params = s.applyDefaultTTL(params)
	params = applyTokenUploadTarget(ctx, params)

	identity, err := s.resolveIdentity(ctx, params)
	if err != nil {
		return nil, err
	}
	if err := s.ensureAlbumOwner(ctx, params); err != nil {
		return nil, err
	}

	groupConfig, err := loadUploadGroupConfig(identity.group)
	if err != nil {
		return nil, err
	}

	ext, err := validateUploadFile(params, groupConfig)
	if err != nil {
		return nil, err
	}
	if err := validateUploadContent(ext, params.FileData); err != nil {
		return nil, err
	}
	if err := s.checkCapacity(ctx, params, identity.userID); err != nil {
		return nil, err
	}

	strategy, err := s.selectStrategy(ctx, params.StrategyID, identity, groupConfig)
	if err != nil {
		return nil, err
	}
	uploadSettings := domain.ParseStrategyUploadSettings(json.RawMessage(strategy.UploadSettings))

	// Step 5: Rate limiting
	if err := s.checkRateLimit(ctx, identity.userID, params.ClientIP, &groupConfig); err != nil {
		return nil, err
	}

	// Step 5: EXIF extraction (before processing strips metadata)
	exifJSON := ExtractExif(params.FileData)

	// Step 6: Process image
	originalSize := int64(len(params.FileData))
	processed := processUploadImage(params.FileData, ext, identity.processing)
	fileData := processed.data
	if processed.processed && identity.processing.Format != "" {
		ext = identity.processing.Format
	}

	// Step 7: Generate path and filename
	pathRule := groupConfig.PathNamingRule
	fileRule := groupConfig.FileNamingRule
	if uploadSettings.PathNamingRule != "" {
		pathRule = uploadSettings.PathNamingRule
	}
	if uploadSettings.FileNamingRule != "" {
		fileRule = uploadSettings.FileNamingRule
	}
	pathname := GeneratePathname(
		pathRule,
		fileRule,
		ext,
		ComputeMD5(params.FileData),
		identity.userID,
	)

	// Step 8: Compute hashes
	md5Hash := ComputeMD5(fileData)
	h := sha1.Sum(fileData)
	sha1Hash := fmt.Sprintf("%x", h[:])

	// Compute perceptual hash from original data (best-effort)
	var phash pgtype.Int8
	if h, phashErr := ComputePHash(params.FileData); phashErr == nil {
		phash = pgtype.Int8{Int64: int64(h), Valid: true}
	} else {
		slog.Debug("phash computation skipped", "error", phashErr)
	}

	// Resolve the public key before writing any objects.
	minKeyLen := s.config.AppSnapshot().ImageKeyMinLength
	keyLen := BaseKeyLength(s.totalImagesCount(ctx), minKeyLen)
	imageKey := GenerateImageKey(keyLen)
	// Ensure key uniqueness
	for {
		_, err := s.db.GetImageByKey(ctx, imageKey)
		if errors.Is(err, pgx.ErrNoRows) {
			break // key is unique
		}
		if err != nil {
			return nil, fmt.Errorf("failed to check key uniqueness: %w", err)
		}
		// Collision is rare at our occupancy thresholds, but check whether
		// the local count has passed the next tier since we last looked.
		keyLen = BaseKeyLength(s.totalImagesCount(ctx), minKeyLen)
		imageKey = GenerateImageKey(keyLen)
	}

	perm := int16(domain.PermissionPublic)
	if params.Permission != nil {
		perm = *params.Permission
	}

	// Serialize deduplication and post-commit cleanup for the same content.
	// Use this transaction for all DB work until commit, even with a small pool.
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return nil, err
	}
	defer func() {
		rollbackCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if err := tx.Rollback(rollbackCtx); err != nil && !errors.Is(err, pgx.ErrTxClosed) {
			slog.Warn("failed to roll back image upload", "error", err)
		}
	}()
	qtx := sqlc.New(tx)
	if err := qtx.LockImageContent(ctx, md5Hash); err != nil {
		return nil, err
	}
	existing, err := qtx.FindDuplicateImage(ctx, sqlc.FindDuplicateImageParams{
		StrategyID: domain.PgInt8(strategy.ID),
		Md5:        md5Hash,
		Sha1:       sha1Hash,
	})
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return nil, fmt.Errorf("dedup check: %w", err)
	}
	dedup := existing.ID != 0
	// A naming rule can reuse an old path for different content. Take
	// the content lock first, then the same path lock as the collector.
	if !dedup {
		if err := qtx.LockImageObject(ctx, imageObjectKey(strategy.ID, pathname)); err != nil {
			return nil, err
		}
	}

	// Step 10: Write to storage and resolve strategy URL.
	// Thumbnail generation runs in a goroutine so its remote write overlaps
	// the original write, the DB insert, and moderation. waitThumbnail joins
	// it exactly once; deferring the join AFTER store.Close makes it run
	// first (LIFO), so the goroutine is always finished before the store
	// closes — Upload never returns with it still running. The buffered
	// channel keeps the goroutine unblocked on early returns, and recover
	// turns a panic (previously caught by chi's Recoverer on the request
	// goroutine) into a result error.
	store, err := s.getStorage(strategy)
	if err != nil {
		return nil, fmt.Errorf("failed to init storage: %w", err)
	}
	defer func() { _ = store.Close() }()
	thumbErrCh := make(chan error, 1)
	if uploadSettings.DisableThumbnails {
		// The strategy opts out of persisted thumbnails: nothing is rendered
		// or written, and /t/<md5>.png renders on demand instead.
		thumbErrCh <- nil
	} else {
		go func() {
			defer func() {
				if r := recover(); r != nil {
					thumbErrCh <- fmt.Errorf("thumbnail generation panicked: %v", r)
				}
			}()
			thumbErrCh <- StoreThumbnail(ctx, store, fileData, ext, md5Hash)
		}()
	}
	waitThumbnail := sync.OnceValue(func() error { return <-thumbErrCh })
	defer func() { _ = waitThumbnail() }()
	var strategyPublicURL string
	if !dedup {
		if err := store.Write(ctx, pathname, fileData, mimetypeFromExt(ext)); err != nil {
			_ = waitThumbnail()
			if !uploadSettings.DisableThumbnails {
				if delErr := store.Delete(ctx, ThumbnailObjectPath(md5Hash)); delErr != nil && !isNotFoundError(delErr) {
					slog.Warn("thumbnail rollback cleanup failed", "path", ThumbnailObjectPath(md5Hash), "error", delErr)
				}
			}
			return nil, fmt.Errorf("failed to write file: %w", err)
		}
	} else {
		// Reuse existing file path so all dedup records point to the same file
		pathname = existing.Path + "/" + existing.Name
	}
	strategyPublicURL = store.URL(pathname)
	// local/webdav strategies always serve through the /i/{key}.{ext} proxy.
	// Other strategies do so only when link_mode is "proxy".
	if strategy.StrategyType == "local" || strategy.StrategyType == "webdav" || IsProxyLinkMode(strategy.Configs) {
		strategyPublicURL = ""
	}

	var img sqlc.Image
	// The savepoint keeps the outer content lock through compensation if
	// an insert or counter update fails.
	err = pgx.BeginFunc(ctx, tx, func(savepoint pgx.Tx) error {
		qtx := sqlc.New(savepoint)
		var err error
		img, err = qtx.CreateImage(ctx, sqlc.CreateImageParams{
			UserID:     domain.PgInt8Ptr(params.UserID),
			AlbumID:    domain.PgInt8Ptr(params.AlbumID),
			GroupID:    domain.PgInt8(identity.groupID),
			StrategyID: domain.PgInt8(strategy.ID),
			Key:        imageKey,
			Path:       filepath.Dir(pathname),
			Name:       filepath.Base(pathname),
			OriginName: params.FileName,
			SizeBytes:  int64(len(fileData)),
			Mimetype:   mimetypeFromExt(ext),
			Extension:  ext,
			Md5:        md5Hash,
			Sha1:       sha1Hash,
			Width:      int32(processed.width),
			Height:     int32(processed.height),
			Permission: perm,
			UploadedIp: params.ClientIP,
			ExpiresAt:  domain.PgTimeWithZonePtr(params.ExpiresAt),
			ExifData:   exifJSON,
			Phash:      phash,
		})
		if err != nil {
			return err
		}
		if params.UserID != nil {
			if err := qtx.IncrementUserImageNum(ctx, identity.userID); err != nil {
				return err
			}
		}
		if params.AlbumID != nil {
			if err := qtx.IncrementAlbumImageNum(ctx, *params.AlbumID); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		if !dedup && tx.Conn().PgConn().TxStatus() == 'T' {
			_ = waitThumbnail()
			if !uploadSettings.DisableThumbnails {
				if delErr := store.Delete(ctx, ThumbnailObjectPath(md5Hash)); delErr != nil && !isNotFoundError(delErr) {
					slog.Warn("thumbnail rollback cleanup failed", "path", ThumbnailObjectPath(md5Hash), "error", delErr)
				}
			}
			if delErr := store.Delete(ctx, pathname); delErr != nil {
				slog.Warn("rollback cleanup failed", "pathname", pathname, "error", delErr)
			}
		}
		return nil, fmt.Errorf("failed to save image record: %w", err)
	}

	// An interrupted commit has an unknown outcome. Never delete a
	// potentially committed original as compensation.
	if err := tx.Commit(ctx); err != nil {
		return nil, fmt.Errorf("commit image: %w", err)
	}
	s.totalImages.Add(1)

	// Step 12: Content moderation (best effort, does not fail upload)
	modResult := &moderation.Result{Status: moderation.StatusApproved, Provider: "noop"}
	if mod := moderation.FromContext(ctx); mod != nil && !identity.isAdmin {
		mr, err := mod.Moderate(ctx, img.ID, img.Key, fileData)
		if mod.Name() != "noop" {
			if err != nil || mr == nil {
				picmetrics.ObserveModerationAction(mod.Name(), "submit", "error")
			} else {
				action := "submit"
				switch mr.Status {
				case moderation.StatusApproved:
					action = "auto_approve"
				case moderation.StatusRejected:
					action = "auto_reject"
				}
				picmetrics.ObserveModerationAction(mod.Name(), action, "success")
			}
		}
		if err == nil && mr != nil {
			modResult = mr
			if mr.Status != moderation.StatusApproved {
				if _, updateErr := s.db.UpdateImageModerationStatus(ctx, sqlc.UpdateImageModerationStatusParams{
					ID:               img.ID,
					ModerationStatus: string(mr.Status),
				}); updateErr != nil {
					slog.Warn("failed to set moderation status", "image_id", img.ID, "error", updateErr)
				}
			}
		}
	}

	// Step 13: Join the thumbnail goroutine started at Step 10 — the object
	// was written into the image's storage strategy. Runs on dedup too so
	// the thumbnail object exists for every image sharing the md5.
	thumbStatus := "completed"
	if uploadSettings.DisableThumbnails {
		thumbStatus = "skipped"
	} else if thumbErr := waitThumbnail(); thumbErr != nil {
		slog.Warn("thumbnail generation failed", "md5", md5Hash, "error", thumbErr)
		thumbStatus = "failed"
	}

	// Step 14: Build response
	links := LinkBuilder{BaseURL: s.config.ServerSnapshot().BaseURL, StrategyURL: strategyPublicURL}.BuildImageLinks(imageKey, ext, md5Hash, params.FileName)

	resp := &UploadResult{
		Image:             img,
		Links:             links,
		GroupConfig:       groupConfig,
		OriginalSizeBytes: originalSize,
		StoredSizeBytes:   int64(len(fileData)),
		Processed:         processed.processed,
	}

	var actor *events.Actor
	if params.UserID == nil {
		actor = events.GuestActor()
	} else if identity.isAdmin {
		actor = events.AdminActor(identity.userID)
	} else {
		actor = events.UserActor(identity.email, identity.name, identity.userID)
	}

	events.EmitBestEffort(ctx, s.emitter,
		events.BuildImageUploadedWithActor(img, events.ImageLinks{
			URL:          links.URL,
			ThumbnailURL: links.ThumbnailURL,
		}, actor),
		events.BuildImageProcessed(img, originalSize, int64(len(fileData)), processed.processed, thumbStatus, string(modResult.Status), modResult.Provider),
	)

	return resp, nil
}

func (s *UploadService) getStorage(strategy sqlc.Strategy) (storage.Storage, error) {
	return s.newStorage(strategy)
}

// applyTokenUploadTarget fills an API token's optional storage strategy and
// album when the request did not set them. An explicit request value wins.
func applyTokenUploadTarget(ctx context.Context, params UploadParams) UploadParams {
	if params.StrategyID == nil {
		if id, ok := ctx.Value(domain.ContextKeyTokenStrategyID).(int64); ok && id > 0 {
			params.StrategyID = &id
		}
	}
	if params.AlbumID == nil {
		if id, ok := ctx.Value(domain.ContextKeyTokenAlbumID).(int64); ok && id > 0 {
			params.AlbumID = &id
		}
	}
	return params
}

func (s *UploadService) ensureAlbumOwner(ctx context.Context, params UploadParams) error {
	if params.AlbumID == nil {
		return nil
	}
	if params.UserID == nil {
		return fmt.Errorf("album_id requires authentication")
	}
	album, err := s.db.GetAlbumByID(ctx, *params.AlbumID)
	if err != nil || album.UserID != *params.UserID {
		return fmt.Errorf("album not found")
	}
	return nil
}

func (s *UploadService) applyDefaultTTL(params UploadParams) UploadParams {
	app := s.config.AppSnapshot()
	if params.ExpiresAt == nil {
		if params.UserID == nil && app.GuestImageTTL > 0 {
			t := time.Now().Add(app.GuestImageTTL)
			params.ExpiresAt = &t
		} else if app.DefaultImageTTL > 0 {
			t := time.Now().Add(app.DefaultImageTTL)
			params.ExpiresAt = &t
		}
	}
	return params
}

func (s *UploadService) resolveIdentity(ctx context.Context, params UploadParams) (uploadIdentity, error) {
	if params.UserID == nil {
		if !s.config.AppSnapshot().AllowGuestUpload {
			return uploadIdentity{}, fmt.Errorf("guest upload is disabled")
		}
		group, err := s.db.GetGuestGroup(ctx)
		if err != nil {
			return uploadIdentity{}, fmt.Errorf("no guest group configured")
		}
		return uploadIdentity{
			group:      group,
			groupID:    group.ID,
			processing: resolveImageProcessingConfig(s.config.AppSnapshot(), nil),
		}, nil
	}

	userID := *params.UserID
	user, err := s.db.GetUserByID(ctx, userID)
	if err != nil {
		return uploadIdentity{}, fmt.Errorf("user not found")
	}
	if user.Status != int16(domain.UserStatusActive) {
		return uploadIdentity{}, fmt.Errorf("account is frozen")
	}
	if !user.GroupID.Valid {
		return uploadIdentity{}, fmt.Errorf("user has no group")
	}

	groupID := user.GroupID.Int64
	group, err := s.db.GetGroupByID(ctx, groupID)
	if err != nil {
		return uploadIdentity{}, fmt.Errorf("group not found")
	}

	var (
		preferredStrategyID *int64
		settings            domain.UserSettings
	)
	if len(user.Settings) > 0 {
		if err := json.Unmarshal(user.Settings, &settings); err == nil && settings.DefaultStrategy > 0 {
			preferredStrategyID = &settings.DefaultStrategy
		}
	}

	return uploadIdentity{
		group:               group,
		userID:              userID,
		groupID:             groupID,
		isAdmin:             user.Role == string(domain.RoleAdmin),
		preferredStrategyID: preferredStrategyID,
		processing:          resolveImageProcessingConfig(s.config.AppSnapshot(), settings.ImageProcessing),
		email:               user.Email,
		name:                user.Name,
	}, nil
}

func loadUploadGroupConfig(group sqlc.Group) (domain.GroupConfig, error) {
	var groupConfig domain.GroupConfig
	if err := json.Unmarshal(group.Configs, &groupConfig); err != nil {
		return domain.GroupConfig{}, fmt.Errorf("invalid group config")
	}
	return groupConfig, nil
}

func validateUploadFile(params UploadParams, groupConfig domain.GroupConfig) (string, error) {
	ext := strings.TrimPrefix(strings.ToLower(filepath.Ext(params.FileName)), ".")
	if !groupConfig.IsExtensionAllowed(ext) {
		return "", fmt.Errorf("file extension .%s is not allowed", ext)
	}
	if int64(len(params.FileData)) > groupConfig.MaximumFileSize {
		return "", fmt.Errorf("file size exceeds maximum (%d bytes)", groupConfig.MaximumFileSize)
	}
	return ext, nil
}

func (s *UploadService) checkCapacity(ctx context.Context, params UploadParams, userID int64) error {
	if params.UserID == nil {
		capacity := s.config.AppSnapshot().GuestCapacityBytes
		if capacity <= 0 {
			return nil
		}
		used, err := s.db.GetGuestUsedCapacity(ctx)
		if err != nil {
			return fmt.Errorf("failed to check guest capacity: %w", err)
		}
		if used+int64(len(params.FileData)) > capacity {
			return fmt.Errorf("guest storage capacity exceeded")
		}
		return nil
	}
	used, err := s.db.GetUserUsedCapacity(ctx, domain.PgInt8(userID))
	if err != nil {
		return fmt.Errorf("failed to check capacity: %w", err)
	}
	user, err := s.db.GetUserByID(ctx, userID)
	if err != nil {
		return fmt.Errorf("failed to get user: %w", err)
	}
	if user.CapacityBytes > 0 && used+int64(len(params.FileData)) > user.CapacityBytes {
		return fmt.Errorf("storage capacity exceeded")
	}
	return nil
}

func (s *UploadService) selectStrategy(ctx context.Context, requestedStrategyID *int64, identity uploadIdentity, groupConfig domain.GroupConfig) (sqlc.Strategy, error) {
	strategies, err := s.db.GetGroupStrategies(ctx, identity.groupID)
	if err != nil || len(strategies) == 0 {
		if !identity.isAdmin {
			return sqlc.Strategy{}, fmt.Errorf("no storage strategy available")
		}
		allStrats, err := s.db.ListStrategies(ctx)
		if err != nil || len(allStrats) == 0 {
			return sqlc.Strategy{}, fmt.Errorf("no storage strategy available in system")
		}
		strategies = allStrats
	}

	if requestedStrategyID != nil {
		if strategy, ok := findStrategyByID(strategies, *requestedStrategyID); ok {
			return strategy, nil
		}
		if identity.isAdmin {
			if strategy, err := s.db.GetStrategyByID(ctx, *requestedStrategyID); err == nil {
				return strategy, nil
			}
		}
		return sqlc.Strategy{}, fmt.Errorf("strategy not available for your group")
	}

	if identity.preferredStrategyID != nil {
		if strategy, ok := findStrategyByID(strategies, *identity.preferredStrategyID); ok {
			return strategy, nil
		}
	}
	if groupConfig.DefaultStrategyID > 0 {
		if strategy, ok := findStrategyByID(strategies, groupConfig.DefaultStrategyID); ok {
			return strategy, nil
		}
	}
	return strategies[0], nil
}

func findStrategyByID(strategies []sqlc.Strategy, id int64) (sqlc.Strategy, bool) {
	for _, strategy := range strategies {
		if strategy.ID == id {
			return strategy, true
		}
	}
	return sqlc.Strategy{}, false
}

func processUploadImage(fileData []byte, ext string, cfg imageProcessingConfig) processedUploadImage {
	result := processedUploadImage{data: fileData}
	// Best effort: when no processing result supplies dimensions, read them
	// from the image header so the DB row doesn't get width/height 0.
	fillDims := func() {
		if result.width == 0 {
			if w, h, err := ReadImageDimensions(result.data); err == nil {
				result.width = w
				result.height = h
			}
		}
	}
	if cfg.SkipProcessing {
		fillDims()
		return result
	}
	skipExts := map[string]bool{"gif": true, "svg": true, "ico": true}
	if skipExts[ext] {
		// gif headers are decodable so dims are still recorded; svg/ico are
		// not image.Decode-able and keep width/height 0.
		if ext == "gif" {
			fillDims()
		}
		return result
	}

	if cfg.Format == "webp" && !Capabilities().WebPOutput {
		// The pure-Go backend cannot encode WebP; keep the source format but
		// still apply quality/strip processing.
		cfg.Format = ""
	}
	targetFormat := cfg.Format
	if targetFormat == "" {
		targetFormat = ext
	}

	needProcess := cfg.Format != "" || cfg.Quality < 100 || cfg.StripExif
	if needProcess && normalizeExportFormat(targetFormat) == "webp" && !Capabilities().WebPOutput {
		// Effective output is WebP (e.g. a webp source upload with no format
		// override): nothing else can be applied without re-encoding, skip.
		slog.Debug("webp output unsupported by image backend, skipping processing")
		needProcess = false
	}
	if needProcess {
		processedImg, err := ProcessImage(result.data, targetFormat, cfg.Quality, cfg.StripExif)
		if err != nil {
			slog.Warn("image processing failed, using original", "error", err)
		} else {
			result.data = processedImg.Data
			result.width = processedImg.Width
			result.height = processedImg.Height
			result.processed = true
		}
	}

	if cfg.EnableWatermark && !Capabilities().Watermark {
		slog.Debug("watermark requested but unsupported by image backend, skipping")
	} else if cfg.EnableWatermark && cfg.WatermarkConfigs != nil && cfg.WatermarkConfigs.Text != "" {
		wmCfg := WatermarkConfig(*cfg.WatermarkConfigs)
		watermarked, err := ApplyWatermark(result.data, wmCfg, targetFormat, cfg.Quality)
		if err != nil {
			slog.Warn("watermark failed, using original", "error", err)
		} else {
			result.data = watermarked
			result.processed = true
		}
	}

	fillDims()
	return result
}

func resolveImageProcessingConfig(appCfg config.AppConfig, userCfg *domain.UserImageProcessingSettings) imageProcessingConfig {
	cfg := imageProcessingConfig{
		Quality:          85,
		Format:           "",
		StripExif:        true,
		EnableWatermark:  false,
		WatermarkConfigs: nil,
		SkipProcessing:   appCfg.SkipImageProcessing,
	}

	if !appCfg.AllowUserImageProcessing || userCfg == nil {
		return cfg
	}
	if userCfg.ImageSaveQuality != nil {
		cfg.Quality = clampInt(*userCfg.ImageSaveQuality, 1, 100)
	}
	if userCfg.ImageSaveFormat != nil {
		cfg.Format = normalizeImageFormat(*userCfg.ImageSaveFormat)
	}
	if userCfg.IsStripExif != nil {
		cfg.StripExif = *userCfg.IsStripExif
	}
	if userCfg.IsEnableWatermark != nil {
		cfg.EnableWatermark = *userCfg.IsEnableWatermark
	}
	if userCfg.WatermarkConfigs != nil {
		cfg.WatermarkConfigs = userCfg.WatermarkConfigs
	}
	return cfg
}

func clampInt(value, minValue, maxValue int) int {
	if value < minValue {
		return minValue
	}
	if value > maxValue {
		return maxValue
	}
	return value
}

func normalizeImageFormat(value string) string {
	switch strings.TrimSpace(strings.ToLower(value)) {
	case "", "origin":
		return ""
	case "jpg", "jpeg":
		return "jpeg"
	case "png":
		return "png"
	case "webp":
		return "webp"
	default:
		return ""
	}
}

func (s *UploadService) checkRateLimit(ctx context.Context, userID int64, clientIP string, cfg *domain.GroupConfig) error {
	limits := []struct {
		count int
		desc  string
		secs  string
	}{
		{cfg.LimitPerMinute, "minute", "60"},
		{cfg.LimitPerHour, "hour", "3600"},
		{cfg.LimitPerDay, "day", "86400"},
		{cfg.LimitPerMonth, "month", "2592000"},
	}

	for _, lim := range limits {
		if lim.count <= 0 {
			continue
		}
		var count int64
		var err error
		if userID > 0 {
			count, err = s.db.CountImagesInWindow(ctx, sqlc.CountImagesInWindowParams{
				UserID:  domain.PgInt8(userID),
				Column2: lim.secs,
			})
		} else {
			count, err = s.db.CountImagesInWindowByIP(ctx, sqlc.CountImagesInWindowByIPParams{
				UploadedIp: clientIP,
				Column2:    lim.secs,
			})
		}
		if err != nil {
			return fmt.Errorf("rate limit check failed: %w", err)
		}
		if count >= int64(lim.count) {
			return fmt.Errorf("rate limit exceeded: %d uploads per %s", lim.count, lim.desc)
		}
	}
	return nil
}

func mimetypeFromExt(ext string) string {
	mimes := map[string]string{
		"jpg":  "image/jpeg",
		"jpeg": "image/jpeg",
		"png":  "image/png",
		"gif":  "image/gif",
		"webp": "image/webp",
		"bmp":  "image/bmp",
		"svg":  "image/svg+xml",
		"ico":  "image/x-icon",
		"tif":  "image/tiff",
		"tiff": "image/tiff",
		"psd":  "image/vnd.adobe.photoshop",
	}
	if m, ok := mimes[ext]; ok {
		return m
	}
	return "application/octet-stream"
}

// Suppress unused import warning
var _ = math.Pi
