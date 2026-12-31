package service

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"time"

	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
)

// Migration 040 uses the same field order for legacy destinations.
// Only keep a fingerprint of the destination. Retrying with rotated
// credentials is fine, following a strategy to a different bucket is not.
func cleanupTarget(strategy sqlc.Strategy) []byte {
	var cfg map[string]json.RawMessage
	if err := json.Unmarshal(strategy.Configs, &cfg); err != nil {
		// Malformed storage config must not prevent logical image deletion.
		cfg = map[string]json.RawMessage{}
	}
	h := sha256.New()
	h.Write([]byte(strategy.StrategyType))
	for _, field := range []string{"root", "endpoint", "bucket", "bucket_url", "region", "zone", "username", "use_path_style"} {
		h.Write([]byte{0})
		h.Write(cfg[field])
	}
	return h.Sum(nil)
}

func enqueueImageCleanup(ctx context.Context, q *sqlc.Queries, img sqlc.Image) error {
	target := []byte{}
	if img.StoredObjectID.Valid {
		var err error
		target, err = q.GetStoredObjectTarget(ctx, img.StoredObjectID.Int64)
		if err != nil {
			return err
		}
	}
	if len(target) == 0 && img.StrategyID.Valid {
		strategy, err := q.GetStrategyByID(ctx, img.StrategyID.Int64)
		if err != nil {
			return err
		}
		target = cleanupTarget(strategy)
	}
	return q.EnqueueImageCleanup(ctx, sqlc.EnqueueImageCleanupParams{
		ImageID: img.ID, StoredObjectID: img.StoredObjectID, StrategyID: img.StrategyID, TargetDigest: target,
		Path: img.Path, Name: img.Name, Md5: img.Md5,
	})
}

func imageObjectKey(strategyID int64, pathname string) string {
	return fmt.Sprintf("%d/%s", strategyID, filepath.ToSlash(filepath.Clean(pathname)))
}

// RetryImageCleanups handles one bounded batch. A transient failure must
// not keep unrelated jobs from progressing or repeat any business events.
func (s *DeleteService) RetryImageCleanups(ctx context.Context, limit int32) (completed, failed int, err error) {
	ids, err := s.db.ListDueImageCleanups(ctx, limit)
	if err != nil {
		return 0, 0, err
	}
	for _, id := range ids {
		if ctx.Err() != nil {
			return completed, failed, ctx.Err()
		}
		done, runErr := s.runImageCleanup(ctx, id)
		if runErr != nil {
			failed++
			slog.Warn("image cleanup deferred", "image_id", id, "error", runErr)
		} else if done {
			completed++
		}
	}
	if failed > 0 {
		return completed, failed, fmt.Errorf("%d image cleanup jobs deferred", failed)
	}
	return completed, failed, nil
}

// A short transaction fences the generation and claims a lease. Storage I/O
// runs without a checked-out connection. A crashed worker loses its lease.
func (s *DeleteService) runImageCleanup(ctx context.Context, id int64) (bool, error) {
	return s.cleanupWithStore(ctx, id, nil)
}

func (s *DeleteService) cleanupWithStore(parent context.Context, id int64, store storage.Storage) (bool, error) {
	ctx, cancel := context.WithTimeout(parent, 35*time.Second)
	defer cancel()
	var job sqlc.ImageCleanupJob
	var refs sqlc.ImageCleanupReferencesRow
	var strategy sqlc.Strategy
	err := sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		var err error
		job, err = q.ClaimImageCleanup(ctx, id)
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
		if err := q.LockImageContent(ctx, job.Md5); err != nil {
			return err
		}
		if job.StrategyID.Valid {
			if err := q.LockImageObject(ctx, imageObjectKey(job.StrategyID.Int64, filepath.Join(job.Path, job.Name))); err != nil {
				return err
			}
		}
		if job.StoredObjectID.Valid {
			// Includes abandoned writes whose recovery deadline has elapsed.
			if err := q.RetireStoredObject(ctx, job.StoredObjectID.Int64); err != nil {
				return err
			}
		}
		refs, err = q.ImageCleanupReferences(ctx, sqlc.ImageCleanupReferencesParams{
			StrategyID: job.StrategyID, StoredObjectID: job.StoredObjectID,
			Path: job.Path, Name: job.Name, Md5: job.Md5,
		})
		if err != nil {
			return err
		}
		if job.StrategyID.Valid && (!refs.Original || !refs.Thumbnail) {
			strategy, err = q.GetStrategyByID(ctx, job.StrategyID.Int64)
		}
		return err
	})
	if err != nil || job.ImageID == 0 {
		return false, err
	}

	ioCtx, stop := context.WithTimeout(ctx, 30*time.Second)
	defer stop()
	cleanupErr := s.removeUnreferenced(ioCtx, job, strategy, refs, store)
	// Only the owner of this lease may acknowledge or reschedule the job.
	err = sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		var n int64
		var err error
		if cleanupErr != nil {
			n, err = q.RetryImageCleanup(ctx, sqlc.RetryImageCleanupParams{ImageID: id, LeaseUntil: job.LeaseUntil})
		} else {
			n, err = q.CompleteImageCleanup(ctx, sqlc.CompleteImageCleanupParams{ImageID: id, LeaseUntil: job.LeaseUntil})
		}
		if err != nil {
			return err
		}
		if n != 1 {
			return errors.New("image cleanup lease expired")
		}
		if cleanupErr == nil && !refs.Original && job.StoredObjectID.Valid {
			return q.ForgetStoredObject(ctx, job.StoredObjectID.Int64)
		}
		return nil
	})
	if err != nil {
		releaseCtx, release := context.WithTimeout(context.WithoutCancel(parent), 3*time.Second)
		defer release()
		releaseErr := s.db.ReleaseImageCleanup(releaseCtx, sqlc.ReleaseImageCleanupParams{ImageID: id, LeaseUntil: job.LeaseUntil})
		return false, errors.Join(err, releaseErr, cleanupErr)
	}
	return cleanupErr == nil, cleanupErr
}

func (s *DeleteService) removeUnreferenced(ctx context.Context, job sqlc.ImageCleanupJob, strategy sqlc.Strategy, refs sqlc.ImageCleanupReferencesRow, store storage.Storage) error {
	var cleanupErr error
	if s.thumbDir != "" && !refs.Legacy {
		if err := os.Remove(filepath.Join(s.thumbDir, job.Md5+".png")); err != nil && !os.IsNotExist(err) {
			cleanupErr = err
		}
	}
	if !job.StrategyID.Valid || (refs.Original && refs.Thumbnail) {
		return cleanupErr
	}
	if !bytes.Equal(cleanupTarget(strategy), job.TargetDigest) {
		return errors.New("cleanup target changed; restore the original storage destination")
	}
	if store == nil {
		var err error
		store, err = GetStorageForStrategy(strategy)
		if err != nil {
			return err
		}
		defer func() {
			if err := store.Close(); err != nil {
				slog.Warn("failed to close image storage after cleanup", "image_id", job.ImageID, "error", err)
			}
		}()
	}
	remove := func(path string) {
		if err := ctx.Err(); err != nil {
			cleanupErr = errors.Join(cleanupErr, err)
			return
		}
		if err := store.Delete(ctx, path); err != nil && !storage.IsMissingObject(err) {
			cleanupErr = errors.Join(cleanupErr, err)
		}
	}
	if !refs.Original {
		remove(filepath.ToSlash(filepath.Join(job.Path, job.Name)))
	}
	if !refs.Thumbnail {
		remove(ThumbnailObjectPath(job.Md5))
	}
	return cleanupErr
}
