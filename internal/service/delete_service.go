package service

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type DeleteService struct {
	db       *sqlc.Queries
	pool     *pgxpool.Pool
	thumbDir string
	emitter  events.Emitter
}

func NewDeleteService(db *sqlc.Queries, pool *pgxpool.Pool, thumbDir string, emitter events.Emitter) *DeleteService {
	return &DeleteService{db: db, pool: pool, thumbDir: thumbDir, emitter: emitter}
}

func (s *DeleteService) DeleteImage(ctx context.Context, imgID int64) error {
	err := s.deleteImageRecord(ctx, imgID)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	return err
}

func (s *DeleteService) CleanExpiredImages(ctx context.Context, batchSize int32) (int, error) {
	start := time.Now()
	expired, err := s.db.GetExpiredImages(ctx, batchSize)
	if err != nil {
		picmetrics.ObserveCleanupRun("error", time.Since(start))
		return 0, err
	}
	if len(expired) == 0 {
		picmetrics.ObserveCleanupRun("success", time.Since(start))
		return 0, nil
	}

	ctx = context.WithValue(ctx, domain.ContextKeyDeletedBy, "system")

	deleted := 0
	var deletedBytes int64
	for _, img := range expired {
		if err := s.deleteImageRecord(ctx, img.ID); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				continue
			}
			slog.Warn("failed to delete expired image", "image_id", img.ID, "error", err)
			continue
		}
		deleted++
		deletedBytes += img.SizeBytes
	}
	picmetrics.ObserveCleanupRun("success", time.Since(start))
	picmetrics.ObserveCleanupDeleted("expired", deleted, deletedBytes)
	return deleted, nil
}

func (s *DeleteService) deleteImageRecord(ctx context.Context, id int64) error {
	var img sqlc.Image
	err := sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		var err error
		img, err = q.DeleteImage(ctx, id)
		if err != nil {
			return err
		}
		if img.UserID.Valid {
			if err := q.DecrementUserImageNum(ctx, img.UserID.Int64); err != nil {
				return err
			}
		}
		if img.AlbumID.Valid {
			return q.DecrementAlbumImageNum(ctx, img.AlbumID.Int64)
		}
		return nil
	})
	if err != nil {
		return err
	}

	// Only the transaction that removed the row owns cleanup and the event.
	// Client disconnects after commit must not cancel storage cleanup.
	cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	defer cancel()
	if err := s.removeUnreferenced(cleanupCtx, img); err != nil {
		slog.Warn("image removed but storage cleanup failed", "image_id", img.ID, "strategy_id", img.StrategyID.Int64, "path", img.Path, "name", img.Name, "md5", img.Md5, "error", err)
	}

	deletedBy, _ := ctx.Value(domain.ContextKeyDeletedBy).(string)
	if deletedBy == "" {
		deletedBy = "owner"
	}

	e := events.BuildImageDeleted(img, deletedBy)
	switch deletedBy {
	case "admin":
		e.Actor = events.AdminActor(0)
	case "system":
		e.Actor = events.SystemActor()
	default:
		e.Actor = events.UserActor("", "", domain.PgInt8Val(img.UserID))
	}
	events.EmitBestEffort(ctx, s.emitter, e)

	return nil
}

// Check references after commit under the same lock used by uploads. A new
// upload either publishes its reference first or finds no object to reuse.
func (s *DeleteService) removeUnreferenced(ctx context.Context, img sqlc.Image) error {
	return sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		if err := q.LockImageContent(ctx, img.Md5); err != nil {
			return err
		}
		siblings, err := q.GetImagesByMD5(ctx, img.Md5)
		if err != nil {
			return err
		}
		var cleanupErr error
		if s.thumbDir != "" && len(siblings) == 0 {
			if err := os.Remove(filepath.Join(s.thumbDir, img.Md5+".png")); err != nil && !os.IsNotExist(err) {
				cleanupErr = err
			}
		}
		if !img.StrategyID.Valid {
			return cleanupErr
		}
		path := filepath.Join(img.Path, img.Name)
		sharedThumb := false
		for _, other := range siblings {
			if other.StrategyID != img.StrategyID {
				continue
			}
			sharedThumb = true
			if filepath.Join(other.Path, other.Name) == path {
				return cleanupErr
			}
		}
		strategy, err := q.GetStrategyByID(ctx, img.StrategyID.Int64)
		if err != nil {
			return err
		}
		store, err := GetStorageForStrategy(strategy)
		if err != nil {
			return err
		}
		defer func() {
			if err := store.Close(); err != nil {
				slog.Warn("failed to close image storage after cleanup", "image_id", img.ID, "error", err)
			}
		}()
		if err := store.Delete(ctx, filepath.ToSlash(path)); err != nil && !isNotFoundError(err) {
			cleanupErr = errors.Join(cleanupErr, err)
		}
		if !sharedThumb {
			if err := store.Delete(ctx, ThumbnailObjectPath(img.Md5)); err != nil && !isNotFoundError(err) {
				cleanupErr = errors.Join(cleanupErr, err)
			}
		}
		return cleanupErr
	})
}
