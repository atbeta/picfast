package moderation

import (
	"context"
	"errors"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgxpool"
)

var ErrAlreadyReviewed = errors.New("image has already been reviewed")

// Review serializes competing decisions. A retry of the winning decision
// leaves the original reviewer, reason and event intact.
func Review(ctx context.Context, pool *pgxpool.Pool, emitter events.Emitter, imageID int64, status Status, adminID int64, reason string) (bool, error) {
	batch := events.NewBatch(emitter)
	changed := false
	err := sqlc.RunInTx(ctx, pool, func(q *sqlc.Queries) error {
		img, err := q.GetImageForReview(ctx, imageID)
		if err != nil {
			return err
		}
		if img.ModerationStatus == string(status) {
			return nil
		}
		if img.ModerationStatus != string(StatusPending) {
			return ErrAlreadyReviewed
		}
		if err := UpdateImageModeration(ctx, q, imageID, status, adminID, reason); err != nil {
			return err
		}
		changed = true
		return batch.Record(ctx, q, reviewEvent(img.ID, img.Key, status, adminID, reason, domain.PgInt8PtrVal(img.UserID)))
	})
	if err != nil {
		return false, err
	}
	batch.AfterCommit(ctx)
	return changed, nil
}

// ApprovePending is called in the transaction disabling manual moderation.
func ApprovePending(ctx context.Context, q *sqlc.Queries, batch *events.Batch, adminID int64) error {
	const reason = "moderation disabled by admin"
	images, err := q.ApproveAllPendingImages(ctx, sqlc.ApproveAllPendingImagesParams{Reason: reason, ModeratorID: domain.PgInt8(adminID)})
	if err != nil {
		return err
	}
	for _, img := range images {
		if err := batch.Record(ctx, q, reviewEvent(img.ID, img.Key, StatusApproved, adminID, reason, domain.PgInt8PtrVal(img.UserID))); err != nil {
			return err
		}
	}
	return nil
}

func reviewEvent(id int64, key string, status Status, adminID int64, reason string, ownerID *int64) events.Envelope {
	event := events.BuildModerationReviewed(id, key, string(status), adminID, reason, ownerID)
	event.Actor = events.AdminActor(adminID)
	return event
}
