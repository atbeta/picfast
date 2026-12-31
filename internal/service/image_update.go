package service

import (
	"context"
	"errors"
	"fmt"
	"strings"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const maxBatchMove = 200

var (
	ErrInvalidMoveKeys = fmt.Errorf("keys must contain 1 to %d non-empty image keys", maxBatchMove)
	ErrImageNotFound   = errors.New("image not found")
	ErrImageOwner      = errors.New("not your image")
	ErrInvalidAlbum    = errors.New("album not found or not yours")
)

type ImagePatch struct {
	// nil preserves the current album, an invalid Int8 clears it.
	AlbumID    *pgtype.Int8
	Permission *int16
}

// UpdateImage reads omitted fields under the row lock and returns committed
// before/after values for the audit log.
func UpdateImage(ctx context.Context, pool *pgxpool.Pool, userID int64, key string, patch ImagePatch) (sqlc.Image, sqlc.Image, error) {
	var before, after sqlc.Image
	err := sqlc.RunInTx(ctx, pool, func(q *sqlc.Queries) error {
		var err error
		before, err = q.GetImageByKeyForUpdate(ctx, key)
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrImageNotFound
		}
		if err != nil {
			return err
		}
		if !before.UserID.Valid || before.UserID.Int64 != userID {
			return ErrImageOwner
		}
		moved := 0
		if patch.AlbumID != nil {
			rows := []sqlc.LockImagesForMoveRow{{ID: before.ID, AlbumID: before.AlbumID}}
			moved, err = moveLockedImages(ctx, q, userID, rows, *patch.AlbumID)
			if err != nil {
				return err
			}
		}
		switch {
		case patch.Permission != nil && *patch.Permission != before.Permission:
			after, err = q.UpdateImagePermission(ctx, sqlc.UpdateImagePermissionParams{
				ID: before.ID, Permission: *patch.Permission,
			})
		case moved > 0:
			after, err = q.GetImageByID(ctx, before.ID)
		default:
			after = before
		}
		return err
	})
	return before, after, err
}

type MoveResult struct {
	Moved     int `json:"moved"`
	Unchanged int `json:"unchanged"`
}

// BatchMoveImages is all-or-nothing. Count each key once, but enforce the
// request size before deduplication. Foreign and missing keys look alike.
func BatchMoveImages(ctx context.Context, pool *pgxpool.Pool, userID int64, keys []string, target pgtype.Int8) (MoveResult, error) {
	if len(keys) == 0 || len(keys) > maxBatchMove {
		return MoveResult{}, ErrInvalidMoveKeys
	}
	seen := make(map[string]struct{}, len(keys))
	for _, key := range keys {
		if strings.TrimSpace(key) == "" {
			return MoveResult{}, ErrInvalidMoveKeys
		}
		seen[key] = struct{}{}
	}
	var result MoveResult
	err := sqlc.RunInTx(ctx, pool, func(q *sqlc.Queries) error {
		rows, err := q.LockImagesForMove(ctx, sqlc.LockImagesForMoveParams{UserID: domain.PgInt8(userID), Keys: keys})
		if err != nil {
			return err
		}
		if len(rows) != len(seen) {
			return ErrImageNotFound
		}
		moved, err := moveLockedImages(ctx, q, userID, rows, target)
		if err != nil {
			return err
		}
		result = MoveResult{Moved: moved, Unchanged: len(rows) - moved}
		return nil
	})
	if err != nil {
		return MoveResult{}, err
	}
	return result, nil
}

// Both callers lock images in ID order first. Lock the source and destination
// albums in ID order too, before changing any references or counters.
func moveLockedImages(ctx context.Context, q *sqlc.Queries, userID int64, rows []sqlc.LockImagesForMoveRow, target pgtype.Int8) (int, error) {
	delta := make(map[int64]int64)
	ids := make([]int64, 0, len(rows))
	for _, row := range rows {
		if row.AlbumID == target {
			continue
		}
		ids = append(ids, row.ID)
		if row.AlbumID.Valid {
			delta[row.AlbumID.Int64]--
		}
	}
	if target.Valid {
		// Validate ownership even if every image is already in this album.
		delta[target.Int64] = int64(len(ids))
	}
	if len(delta) == 0 {
		return 0, nil
	}
	var changes sqlc.AdjustAlbumImageCountsParams
	for albumID, change := range delta {
		changes.AlbumIds = append(changes.AlbumIds, albumID)
		changes.Deltas = append(changes.Deltas, change)
	}
	locked, err := q.LockOwnedAlbumsForMove(ctx, sqlc.LockOwnedAlbumsForMoveParams{UserID: userID, AlbumIds: changes.AlbumIds})
	if err != nil {
		return 0, err
	}
	if len(locked) != len(delta) {
		return 0, ErrInvalidAlbum
	}
	if len(ids) == 0 {
		return 0, nil
	}
	n, err := q.MoveImagesToAlbum(ctx, sqlc.MoveImagesToAlbumParams{AlbumID: target, ImageIds: ids})
	if err != nil {
		return 0, err
	}
	if n != int64(len(ids)) {
		return 0, fmt.Errorf("moved %d of %d locked images", n, len(ids))
	}
	n, err = q.AdjustAlbumImageCounts(ctx, changes)
	if err != nil {
		return 0, err
	}
	if n != int64(len(delta)) {
		return 0, fmt.Errorf("adjusted %d of %d album counts", n, len(delta))
	}
	return len(ids), nil
}
