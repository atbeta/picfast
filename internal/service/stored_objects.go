package service

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"path/filepath"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
)

var errObjectBusy = errors.New("another upload or cleanup is using this content")

// publishImage must use the supplied transaction for the image, its counters,
// moderation and events, whether the object was reused or just written.
type publishImage func(context.Context, *sqlc.Queries, sqlc.CreateImageParams, string) error

// Reuse and adding a reference are one transaction. New objects instead
// reserve their path and a recovery job before starting either storage write.
func (s *UploadService) storeObject(ctx context.Context, store storage.Storage, strategy sqlc.Strategy, in sqlc.CreateImageParams, data []byte, disableThumb bool, publish publishImage) error {
	target := cleanupTarget(strategy)
	var err error
	waitCtx, cancel := context.WithTimeout(ctx, time.Minute)
	defer cancel()
	for delay := 25; ; delay = min(delay*2, 500) {
		err = sqlc.RunInTx(waitCtx, s.pool, func(q *sqlc.Queries) error {
			if err := lockUploadTarget(waitCtx, q, in, target); err != nil {
				return err
			}
			busy, err := q.ObjectWriteBusy(waitCtx, sqlc.ObjectWriteBusyParams{StrategyID: strategy.ID, Md5: in.Md5})
			if err != nil {
				return err
			}
			if busy {
				return errObjectBusy
			}
			obj, err := q.FindReusableObject(waitCtx, sqlc.FindReusableObjectParams{
				StrategyID: strategy.ID, Md5: in.Md5, Sha1: in.Sha1, SizeBytes: in.SizeBytes, TargetDigest: target,
			})
			if err == nil {
				in.StoredObjectID = domain.PgInt8(obj.ID)
				in.Path, in.Name = obj.Path, obj.Name
				return publish(waitCtx, q, in, "skipped")
			}
			if !errors.Is(err, pgx.ErrNoRows) {
				return err
			}
			// Avoid an unnecessary storage write for an already full account.
			// Check again under lock when the new image is actually inserted.
			if err := s.checkCapacity(waitCtx, q, in); err != nil {
				return err
			}
			return reserveObject(waitCtx, q, &in, target)
		})
		if !errors.Is(err, errObjectBusy) {
			break
		}
		// Never wait for a concurrent writer while holding a connection.
		select {
		case <-waitCtx.Done():
			return waitCtx.Err()
		case <-time.After(time.Duration(delay) * time.Millisecond):
		}
	}
	if err != nil {
		return err
	}
	if !in.ReservedID.Valid {
		// A duplicate shares both files. Missing thumbnails can be rendered on demand.
		return nil
	}

	writeCtx, stop := context.WithTimeout(ctx, 5*time.Minute)
	defer stop()
	thumbStatus, err := writeObjects(writeCtx, store, in, data, disableThumb)
	if err == nil {
		err = sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error {
			if err := lockUploadTarget(ctx, q, in, target); err != nil {
				return err
			}
			if _, err := q.PublishStoredObject(ctx, sqlc.PublishStoredObjectParams{ImageID: in.ReservedID.Int64, StoredObjectID: in.StoredObjectID}); err != nil {
				return fmt.Errorf("publish object: %w", err)
			}
			return publish(ctx, q, in, thumbStatus)
		})
	}
	if err != nil {
		// A lost COMMIT response is ambiguous. Only a still-pending reservation
		// may be compensated, never a published generation.
		s.recoverWrite(context.WithoutCancel(ctx), in, store)
	}
	return err
}

func lockUploadTarget(ctx context.Context, q *sqlc.Queries, in sqlc.CreateImageParams, target []byte) error {
	if err := q.LockImageContent(ctx, in.Md5); err != nil {
		return err
	}
	current, err := q.GetUploadStrategy(ctx, in.StrategyID.Int64)
	if err != nil {
		return err
	}
	if !bytes.Equal(target, cleanupTarget(current)) {
		return errors.New("storage destination changed during upload")
	}
	return nil
}

func reserveObject(ctx context.Context, q *sqlc.Queries, in *sqlc.CreateImageParams, target []byte) error {
	id := in.StrategyID.Int64
	for attempt := 0; attempt < 4; attempt++ {
		path := filepath.ToSlash(filepath.Join(in.Path, in.Name))
		if strings.HasPrefix(path, ThumbnailPrefix) {
			return errors.New("original cannot use the thumbnail directory")
		}
		if err := q.LockImageObject(ctx, imageObjectKey(id, path)); err != nil {
			return err
		}
		taken, err := q.ObjectPathTaken(ctx, sqlc.ObjectPathTakenParams{StrategyID: id, Path: in.Path, Name: in.Name})
		if err != nil {
			return err
		}
		if taken {
			// Fixed naming rules can collide with a live file or a pending DELETE.
			in.Name = generateRandomString(20) + "." + in.Extension
			continue
		}
		obj, err := q.ReserveStoredObject(ctx, sqlc.ReserveStoredObjectParams{
			StrategyID: id, Path: in.Path, Name: in.Name, Md5: in.Md5, Sha1: in.Sha1, SizeBytes: in.SizeBytes, TargetDigest: target,
		})
		if err != nil {
			return err
		}
		imageID, err := q.ScheduleWriteRecovery(ctx, obj.ID)
		if err != nil {
			return err
		}
		in.StoredObjectID = domain.PgInt8(obj.ID)
		in.ReservedID = domain.PgInt8(imageID)
		return nil
	}
	return errors.New("could not reserve a free storage path")
}

func (s *UploadService) recoverWrite(parent context.Context, in sqlc.CreateImageParams, store storage.Storage) {
	ctx, cancel := context.WithTimeout(parent, 35*time.Second)
	defer cancel()
	id := in.ReservedID.Int64
	n, err := s.db.ExpediteWriteRecovery(ctx, sqlc.ExpediteWriteRecoveryParams{ImageID: id, StoredObjectID: in.StoredObjectID})
	if err == nil && n == 1 {
		deleter := NewDeleteService(s.db, s.pool, s.config.Storage.ThumbnailDir, nil)
		_, err = deleter.cleanupWithStore(ctx, id, store)
	}
	if err != nil {
		slog.Warn("upload recovery deferred", "image_id", id, "error", err)
	}
}

// Both writes must finish before publishing or compensating the object.
func writeObjects(ctx context.Context, store storage.Storage, in sqlc.CreateImageParams, data []byte, disableThumb bool) (string, error) {
	done := make(chan error, 1)
	if !disableThumb {
		go func() {
			defer func() {
				if r := recover(); r != nil {
					done <- fmt.Errorf("thumbnail generation panicked: %v", r)
				}
			}()
			done <- StoreThumbnail(ctx, store, data, in.Extension, in.Md5)
		}()
	}
	err := store.Write(ctx, filepath.ToSlash(filepath.Join(in.Path, in.Name)), data, in.Mimetype)
	status := "skipped"
	if !disableThumb {
		status = "completed"
		if thumbErr := <-done; thumbErr != nil {
			slog.Warn("thumbnail generation failed", "md5", in.Md5, "error", thumbErr)
			status = "failed"
		}
	}
	if err != nil {
		return status, fmt.Errorf("failed to write file: %w", err)
	}
	return status, nil
}

func (s *UploadService) insertImage(ctx context.Context, q *sqlc.Queries, in sqlc.CreateImageParams) (sqlc.Image, error) {
	if err := s.checkCapacity(ctx, q, in); err != nil {
		return sqlc.Image{}, err
	}
	img, err := q.CreateImage(ctx, in)
	if err != nil {
		return img, fmt.Errorf("failed to save image record: %w", err)
	}
	if in.UserID.Valid {
		if err := q.IncrementUserImageNum(ctx, in.UserID.Int64); err != nil {
			return img, err
		}
	}
	if in.AlbumID.Valid {
		if err := q.IncrementAlbumImageNum(ctx, in.AlbumID.Int64); err != nil {
			return img, err
		}
	}
	return img, nil
}

// Charge processed bytes per logical image, including duplicates. The lock
// precedes SUM in a separate statement so it sees the previous upload's commit.
func (s *UploadService) checkCapacity(ctx context.Context, q *sqlc.Queries, in sqlc.CreateImageParams) error {
	if !in.UserID.Valid {
		capacity := s.config.AppSnapshot().GuestCapacityBytes
		if capacity <= 0 {
			return nil
		}
		if err := q.LockGuestCapacity(ctx); err != nil {
			return err
		}
		used, err := q.GetGuestUsedCapacity(ctx)
		if err != nil {
			return fmt.Errorf("failed to check guest capacity: %w", err)
		}
		if in.SizeBytes > capacity-used {
			return errors.New("guest storage capacity exceeded")
		}
		return nil
	}
	capacity, err := q.LockUserCapacity(ctx, in.UserID.Int64)
	if err != nil {
		return err
	}
	if capacity <= 0 {
		return nil
	}
	used, err := q.GetUserUsedCapacity(ctx, in.UserID)
	if err != nil {
		return fmt.Errorf("failed to check capacity: %w", err)
	}
	if in.SizeBytes > capacity-used {
		return errors.New("storage capacity exceeded")
	}
	return nil
}
