package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var errImageAlreadyDeleted = errors.New("image already deleted")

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
	err := s.deleteImageRecord(ctx, imgID, false)
	if errors.Is(err, errImageAlreadyDeleted) {
		return nil
	}
	return err
}

type ExpiredCleanupResult struct {
	Deleted, Failed, Batches int
}

// CleanExpiredImages advances past failures using a stable (expiry, id)
// cursor. The next pass starts from the beginning, including failed rows.
// Complete the logical sweep before spending any of the budget on storage.
func (s *DeleteService) CleanExpiredImages(parent context.Context, batchSize int32) (result ExpiredCleanupResult, err error) {
	if batchSize <= 0 {
		return result, nil
	}
	start := time.Now()
	ctx, cancel := context.WithTimeout(parent, 45*time.Second)
	defer cancel()
	ctx = context.WithValue(ctx, domain.ContextKeyDeletedBy, "system")
	var deletedBytes int64
	defer func() {
		outcome := "success"
		if err != nil {
			outcome = "error"
		}
		picmetrics.ObserveCleanupRun(outcome, time.Since(start))
		picmetrics.ObserveCleanupDeleted("expired", result.Deleted, deletedBytes)
	}()
	var firstFailure error
	var deletedIDs []int64
	cursor := sqlc.GetExpiredImagesParams{BatchSize: batchSize}
	for ctx.Err() == nil {
		expired, queryErr := s.db.GetExpiredImages(ctx, cursor)
		if queryErr != nil {
			return result, queryErr
		}
		if len(expired) == 0 {
			break
		}
		result.Batches++
		for _, img := range expired {
			if ctx.Err() != nil {
				break
			}
			cursor.AfterExpiry, cursor.AfterID = img.ExpiresAt, img.ID
			deleteErr := s.deleteImageRecord(ctx, img.ID, true)
			switch {
			case errors.Is(deleteErr, errImageAlreadyDeleted):
				// Another worker deleted the image or its owner extended the TTL.
				continue
			case deleteErr != nil:
				result.Failed++
				if firstFailure == nil {
					firstFailure = deleteErr
				}
				slog.Warn("failed to delete expired image", "image_id", img.ID, "error", deleteErr)
			default:
				result.Deleted++
				deletedBytes += img.SizeBytes
				deletedIDs = append(deletedIDs, img.ID)
			}
		}
		if len(expired) < int(batchSize) {
			break
		}
	}
	if firstFailure != nil {
		err = fmt.Errorf("%d expired image deletions failed: %w", result.Failed, firstFailure)
	}
	if ctx.Err() != nil {
		return result, errors.Join(err, ctx.Err())
	}
	// Every ID already has a durable job. A slow backend cannot block the
	// expiration of subsequent rows. Unattempted files remain due for retry.
	for _, id := range deletedIDs {
		if ctx.Err() != nil {
			break
		}
		s.tryCleanup(ctx, id)
	}
	return result, errors.Join(err, parent.Err())
}

func (s *DeleteService) deleteImageRecord(ctx context.Context, id int64, expiredOnly bool) error {
	batch := events.NewBatch(s.emitter)
	err := sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		var img sqlc.Image
		var err error
		if expiredOnly {
			img, err = q.DeleteExpiredImage(ctx, id)
		} else {
			img, err = q.DeleteImage(ctx, id)
		}
		if errors.Is(err, pgx.ErrNoRows) {
			return errImageAlreadyDeleted
		}
		if err != nil {
			return err
		}
		// Serialize the last reference transition with reuse and publication.
		if err := q.LockImageContent(ctx, img.Md5); err != nil {
			return err
		}
		if img.StoredObjectID.Valid {
			if err := q.RetireStoredObject(ctx, img.StoredObjectID.Int64); err != nil {
				return err
			}
		}
		if img.UserID.Valid {
			if err := q.DecrementUserImageNum(ctx, img.UserID.Int64); err != nil {
				return err
			}
		}
		if img.AlbumID.Valid {
			if err := q.DecrementAlbumImageNum(ctx, img.AlbumID.Int64); err != nil {
				return err
			}
		}
		if err := enqueueImageCleanup(ctx, q, img); err != nil {
			return err
		}
		return batch.Record(ctx, q, deletionEvent(ctx, img))
	})
	if err != nil {
		return err
	}
	batch.AfterCommit(ctx)
	if !expiredOnly {
		s.tryCleanup(context.WithoutCancel(ctx), id)
	}
	return nil
}

func (s *DeleteService) tryCleanup(ctx context.Context, id int64) {
	if _, err := s.runImageCleanup(ctx, id); err != nil {
		slog.Warn("image removed; storage cleanup queued for retry", "image_id", id, "error", err)
	}
}

func deletionEvent(ctx context.Context, img sqlc.Image) events.Envelope {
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
	return e
}
