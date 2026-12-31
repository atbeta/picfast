package service

import (
	"context"
	"errors"

	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

var (
	ErrImageNotFound = errors.New("image not found")
	ErrImageOwner    = errors.New("not your image")
	ErrInvalidAlbum  = errors.New("album not found or not yours")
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
		params := sqlc.UpdateImageParams{ID: before.ID, AlbumID: before.AlbumID, Permission: before.Permission}
		if patch.Permission != nil {
			params.Permission = *patch.Permission
		}
		if patch.AlbumID != nil {
			params.AlbumID = *patch.AlbumID
			if params.AlbumID.Valid {
				album, err := q.GetAlbumByID(ctx, params.AlbumID.Int64)
				if errors.Is(err, pgx.ErrNoRows) {
					return ErrInvalidAlbum
				}
				if err != nil {
					return err
				}
				if album.UserID != userID {
					return ErrInvalidAlbum
				}
			}
		}
		after, err = q.UpdateImage(ctx, params)
		if err != nil || before.AlbumID == after.AlbumID {
			return err
		}
		// Take counter locks in ID order even for simultaneous opposite moves.
		old, next := before.AlbumID, after.AlbumID
		if next.Valid && (!old.Valid || next.Int64 < old.Int64) {
			if err := q.IncrementAlbumImageNum(ctx, next.Int64); err != nil {
				return err
			}
		}
		if old.Valid {
			if err := q.DecrementAlbumImageNum(ctx, old.Int64); err != nil {
				return err
			}
		}
		if next.Valid && old.Valid && next.Int64 > old.Int64 {
			return q.IncrementAlbumImageNum(ctx, next.Int64)
		}
		return nil
	})
	return before, after, err
}
