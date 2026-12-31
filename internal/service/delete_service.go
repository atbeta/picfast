package service

import (
	"context"
	"errors"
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
	err := s.deleteImageRecord(ctx, imgID)
	if errors.Is(err, errImageAlreadyDeleted) {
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
			if errors.Is(err, errImageAlreadyDeleted) {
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
	var event events.Envelope
	txEmitter, durable := s.emitter.(events.TransactionalEmitter)
	err := sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
		img, err := q.DeleteImage(ctx, id)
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
		event = deletionEvent(ctx, img)
		if durable {
			return txEmitter.EmitInTx(ctx, q, event)
		}
		return nil
	})
	if err != nil {
		return err
	}

	if !durable {
		events.EmitBestEffort(ctx, s.emitter, event)
	}

	// Preserve immediate removal on healthy storage. A crash before or
	// during this attempt leaves a durable job for the scheduler.
	if _, err := s.runImageCleanup(context.WithoutCancel(ctx), id); err != nil {
		slog.Warn("image removed; storage cleanup queued for retry", "image_id", id, "error", err)
	}

	return nil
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
