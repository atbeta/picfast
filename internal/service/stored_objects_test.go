package service

import (
	"bytes"
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/testutil"
	"github.com/atbeta/picfast/migrations"
)

func objectFixture(t *testing.T) (*UploadService, *DeleteService, sqlc.Strategy, UploadParams) {
	t.Helper()
	pool, q := testutil.SetupDB(t)
	group := testutil.SeedDefaultGroup(t, q)
	strategy := testutil.SeedStrategy(t, q, group.ID)
	user := testutil.SeedUser(t, q, group.ID, "test@example.com", "fixture", "user")
	emitter := events.NewCollectEmitter()
	return NewUploadService(q, pool, &config.Config{}, emitter), NewDeleteService(q, pool, "", emitter), strategy, UploadParams{UserID: &user.ID, FileData: createTestImage("png", 80, 60), FileName: "fixture.png"}
}

func objectExec(t *testing.T, s *UploadService, query string, args ...any) {
	t.Helper()
	if _, err := s.pool.Exec(t.Context(), query, args...); err != nil {
		t.Fatal(err)
	}
}

func objectCounts(t *testing.T, s *UploadService, images, objects, jobs int) {
	t.Helper()
	var got [3]int
	if err := s.pool.QueryRow(t.Context(), "SELECT (SELECT count(*) FROM images),(SELECT count(*) FROM stored_objects),(SELECT count(*) FROM image_cleanup_jobs)").Scan(&got[0], &got[1], &got[2]); err != nil {
		t.Fatal(err)
	}
	if got != [3]int{images, objects, jobs} {
		t.Fatalf("images, objects, jobs = %v, want %d %d %d", got, images, objects, jobs)
	}
}

func TestStoredObjectConcurrentReuseAndLastDelete(t *testing.T) {
	s, d, strategy, in := objectFixture(t)
	ctx := t.Context()
	const n = 6
	results := make([]*UploadResult, n)
	errs := make([]error, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Go(func() { results[i], errs[i] = s.Store(ctx, in) })
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			t.Fatal(err)
		}
	}
	first := results[0].Image
	objectCounts(t, s, n, 1, 0)
	if !first.StoredObjectID.Valid {
		t.Fatal("no generation")
	}
	store, err := GetStorageForStrategy(strategy)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = store.Close() }()
	for _, res := range results[1:] {
		if res.Image.StoredObjectID != first.StoredObjectID || res.Image.ID == first.ID {
			t.Fatal("duplicate was not linked to the same generation")
		}
		if err := d.DeleteImage(ctx, res.Image.ID); err != nil {
			t.Fatal(err)
		}
	}
	path := filepath.Join(first.Path, first.Name)
	if data, err := store.Read(ctx, path); err != nil || ComputeMD5(data) != first.Md5 {
		t.Fatalf("shared original lost: %v", err)
	}
	if err := d.DeleteImage(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	for _, p := range []string{path, ThumbnailObjectPath(first.Md5)} {
		if _, err := store.Read(ctx, p); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("%s not removed: %v", p, err)
		}
	}
	objectCounts(t, s, 0, 0, 0)
}

func TestStoredObjectReuploadDuringPendingCleanup(t *testing.T) {
	s, d, strategy, in := objectFixture(t)
	ctx := t.Context()
	objectExec(t, s, `UPDATE strategies SET upload_settings='{"path_naming_rule":".","file_naming_rule":"same"}'`)
	old, err := s.Store(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	// Simulate a successful DELETE followed by a lost acknowledgement.
	objectExec(t, s, `CREATE FUNCTION block_ack() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'lost'; END $$ LANGUAGE plpgsql;
 CREATE TRIGGER block_ack BEFORE DELETE ON image_cleanup_jobs FOR EACH ROW EXECUTE FUNCTION block_ack()`)
	if err := d.DeleteImage(ctx, old.Image.ID); err != nil {
		t.Fatal(err)
	}
	objectCounts(t, s, 0, 1, 1)
	objectExec(t, s, "DROP TRIGGER block_ack ON image_cleanup_jobs")
	next, err := s.Store(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if next.Image.Name == old.Image.Name || next.Image.StoredObjectID == old.Image.StoredObjectID {
		t.Fatal("reused a retiring path or object")
	}
	if n, _, err := d.RetryImageCleanups(ctx, 10); err != nil || n != 1 {
		t.Fatalf("retry: %d %v", n, err)
	}
	store, err := GetStorageForStrategy(strategy)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = store.Close() }()
	for _, p := range []string{next.Image.Name, ThumbnailObjectPath(next.Image.Md5)} {
		if data, err := store.Read(ctx, p); err != nil || len(data) == 0 {
			t.Fatalf("replay removed %s: %v", p, err)
		}
	}
	objectCounts(t, s, 1, 1, 0)
}

func TestStoredObjectWriteRecoveryAndPublicationRollback(t *testing.T) {
	s, d, strategy, in := objectFixture(t)
	ctx := t.Context()
	objectExec(t, s, "ALTER TABLE images ADD CONSTRAINT reject_image CHECK (false)")
	if _, err := s.Store(ctx, in); err == nil {
		t.Fatal("expected insert failure")
	}
	objectCounts(t, s, 0, 0, 0)
	objectExec(t, s, "ALTER TABLE images DROP CONSTRAINT reject_image")
	// Leave a reservation and a partial write as if the process had stopped.
	record := sqlc.CreateImageParams{StrategyID: domain.PgInt8(strategy.ID), Path: ".", Name: "partial.png", Md5: strings.Repeat("a", 32), Sha1: strings.Repeat("b", 40)}
	if err := sqlc.RunInTx(ctx, s.pool, func(q *sqlc.Queries) error { return reserveObject(ctx, q, &record, cleanupTarget(strategy)) }); err != nil {
		t.Fatal(err)
	}
	store, err := GetStorageForStrategy(strategy)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = store.Close() }()
	if err := store.Write(ctx, record.Name, in.FileData, "image/png"); err != nil {
		t.Fatal(err)
	}
	if n, _, err := d.RetryImageCleanups(ctx, 10); err != nil || n != 0 {
		t.Fatal("early recovery")
	}
	objectExec(t, s, "UPDATE image_cleanup_jobs SET next_attempt_at=NOW()")
	if n, _, err := d.RetryImageCleanups(ctx, 10); err != nil || n != 1 {
		t.Fatalf("recovery: %d %v", n, err)
	}
	if _, err := store.Read(ctx, record.Name); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("orphan: %v", err)
	}
	if _, err := s.db.PublishStoredObject(ctx, sqlc.PublishStoredObjectParams{ImageID: record.ReservedID.Int64, StoredObjectID: record.StoredObjectID}); err == nil {
		t.Fatal("late publisher revived a discarded object")
	}
	objectCounts(t, s, 0, 0, 0)
}

func TestStoredObjectMigrationByPath(t *testing.T) {
	s, _, strategy, _ := objectFixture(t)
	run := func(dir string) {
		t.Helper()
		data, err := migrations.FS.ReadFile("040_stored_objects." + dir + ".sql")
		if err != nil {
			t.Fatal(err)
		}
		objectExec(t, s, string(data))
	}
	run("down")
	objectExec(t, s, `INSERT INTO images(strategy_id,key,path,name,mimetype,extension,md5,sha1)
 SELECT id,k,p,n,'image/png','png',repeat(h,32),repeat('b',40) FROM strategies CROSS JOIN
 (VALUES ('a','','a.png','a'),('b','.','a.png','a'),('c','other','a.png','a'),('d','.','conflict.png','a'),('e','.','conflict.png','c')) t(k,p,n,h)`)
	run("up")
	objectCounts(t, s, 5, 2, 0)
	var digest []byte
	if err := s.pool.QueryRow(t.Context(), "SELECT target_digest FROM stored_objects LIMIT 1").Scan(&digest); err != nil || !bytes.Equal(digest, cleanupTarget(strategy)) {
		t.Fatalf("migrated destination mismatch: %v", err)
	}
	var shared, conflicts int
	if err := s.pool.QueryRow(t.Context(), `SELECT count(DISTINCT stored_object_id) FILTER (WHERE key IN ('a','b')), count(*) FILTER(WHERE stored_object_id IS NULL) FROM images`).Scan(&shared, &conflicts); err != nil || shared != 1 || conflicts != 2 {
		t.Fatalf("backfill: %d %d %v", shared, conflicts, err)
	}
	run("down")
	run("up")
	objectCounts(t, s, 5, 2, 0)
}

func TestStoredObjectReservationVisibleWithoutOpenTransaction(t *testing.T) {
	f := newFakeStorage()
	s, user := newUploadServiceWithStorage(t, f)
	ctx := t.Context()
	f.onWrite = func(path string) {
		if strings.HasPrefix(path, ThumbnailPrefix) {
			return
		}
		var writing int
		if err := s.pool.QueryRow(ctx, "SELECT count(*) FROM stored_objects WHERE state='writing'").Scan(&writing); err != nil || writing != 1 {
			t.Errorf("pending state: %d %v", writing, err)
		}
		if s.pool.Stat().AcquiredConns() != 0 {
			t.Error("holding a connection while writing")
		}
		blocked, cancel := context.WithTimeout(ctx, 100*time.Millisecond)
		defer cancel()
		_, err := s.Store(blocked, UploadParams{UserID: &user, FileData: createTestImage("png", 40, 50), FileName: "same.png"})
		if !errors.Is(err, context.DeadlineExceeded) {
			t.Errorf("incomplete file was reusable: %v", err)
		}
	}
	if _, err := s.Store(ctx, UploadParams{UserID: &user, FileData: createTestImage("png", 40, 50), FileName: "same.png"}); err != nil {
		t.Fatal(err)
	}
	objectCounts(t, s, 1, 1, 0)
}

func TestLogicalQuotaConcurrentUploads(t *testing.T) {
	for _, kind := range []string{"user", "guest"} {
		t.Run(kind, func(t *testing.T) {
			s, _, _, in := objectFixture(t)
			ctx := t.Context()
			if kind == "guest" {
				in.UserID = nil
				s.config.App.AllowGuestUpload = true
			}
			// Make input larger than the stored result without changing the pixels.
			in.FileData = append(in.FileData, bytes.Repeat([]byte{0}, 8192)...)
			size := int64(len(processUploadImage(in.FileData, "png", resolveImageProcessingConfig(s.config.AppSnapshot(), nil)).data))
			if size >= int64(len(in.FileData)) {
				t.Fatal("fixture did not shrink")
			}
			if kind == "guest" {
				s.config.App.GuestCapacityBytes = size
			} else {
				objectExec(t, s, "UPDATE users SET capacity_bytes=$1", size)
			}
			var wg sync.WaitGroup
			var errs [5]error
			for i := range errs {
				wg.Go(func() { _, errs[i] = s.Store(ctx, in) })
			}
			wg.Wait()
			success := 0
			for _, err := range errs {
				if err == nil {
					success++
				} else if !strings.Contains(err.Error(), "storage capacity exceeded") {
					t.Fatal(err)
				}
			}
			if success != 1 {
				t.Fatalf("%d accepted", success)
			}
			objectCounts(t, s, 1, 1, 0)
		})
	}
}

// Both writers have passed the preflight check before either can publish.
// Use different content so the deduplication lock cannot serialize this test.
func TestLogicalQuotaRecheckedAfterConcurrentWrites(t *testing.T) {
	for _, kind := range []string{"user", "guest"} {
		t.Run(kind, func(t *testing.T) {
			fake := newFakeStorage()
			s, user := newUploadServiceWithStorage(t, fake)
			inputs := []UploadParams{{FileName: "small.png", FileData: createTestImage("png", 82, 63), UserID: &user}, {FileName: "large.png", FileData: createTestImage("png", 95, 91), UserID: &user}}
			var capacity int64
			for i := range inputs {
				if kind == "guest" {
					inputs[i].UserID = nil
				}
				size := int64(len(processUploadImage(inputs[i].FileData, "png", resolveImageProcessingConfig(s.config.AppSnapshot(), nil)).data))
				if size > capacity {
					capacity = size
				}
			}
			if kind == "guest" {
				s.config.App.AllowGuestUpload = true
				s.config.App.GuestCapacityBytes = capacity
			} else {
				objectExec(t, s, "UPDATE users SET capacity_bytes=$1", capacity)
			}
			started := make(chan struct{}, 2)
			release := make(chan struct{})
			fake.onWrite = func(path string) {
				if strings.HasPrefix(path, ThumbnailPrefix) {
					return
				}
				started <- struct{}{}
				<-release
			}
			var wg sync.WaitGroup
			var errs [2]error
			for i := range inputs {
				wg.Go(func() { _, errs[i] = s.Store(t.Context(), inputs[i]) })
			}
			for range inputs {
				select {
				case <-started:
				case <-time.After(5 * time.Second):
					close(release)
					wg.Wait()
					t.Fatalf("uploads did not overlap: %v", errs)
				}
			}
			close(release)
			wg.Wait()
			if errs[0] == nil {
				errs[0], errs[1] = errs[1], errs[0]
			}
			if errs[1] != nil || errs[0] == nil || !strings.Contains(errs[0].Error(), "storage capacity exceeded") {
				t.Fatalf("expected a single quota rejection: %v", errs)
			}
			if len(fake.deletedPaths()) != 2 {
				t.Fatalf("failed publication did not compensate both writes: %v", fake.deletedPaths())
			}
			objectCounts(t, s, 1, 1, 0)
		})
	}
}

func TestStoredObjectLeaseFencesLateAcknowledgement(t *testing.T) {
	s, d, _, in := objectFixture(t)
	ctx := t.Context()
	result, err := s.Store(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	objectExec(t, s, `CREATE FUNCTION hold_cleanup() RETURNS trigger AS $$ BEGIN NEW.next_attempt_at=NOW()+interval '1 hour'; RETURN NEW; END $$ LANGUAGE plpgsql;
 CREATE TRIGGER hold_cleanup BEFORE INSERT ON image_cleanup_jobs FOR EACH ROW EXECUTE FUNCTION hold_cleanup()`)
	if err := d.DeleteImage(ctx, result.Image.ID); err != nil {
		t.Fatal(err)
	}
	objectExec(t, s, "UPDATE image_cleanup_jobs SET next_attempt_at=NOW()")
	previous, err := s.db.ClaimImageCleanup(ctx, result.Image.ID)
	if err != nil {
		t.Fatal(err)
	}
	if n, _, err := d.RetryImageCleanups(ctx, 10); err != nil || n != 0 {
		t.Fatalf("active lease stolen: %d %v", n, err)
	}
	objectExec(t, s, "UPDATE image_cleanup_jobs SET lease_until=NOW()-interval '1 second'")
	if n, err := s.db.CompleteImageCleanup(ctx, sqlc.CompleteImageCleanupParams{ImageID: previous.ImageID, LeaseUntil: previous.LeaseUntil}); n != 0 || err != nil {
		t.Fatalf("stale acknowledgement: %d %v", n, err)
	}
	if n, _, err := d.RetryImageCleanups(ctx, 10); err != nil || n != 1 {
		t.Fatalf("expired lease: %d %v", n, err)
	}
	objectCounts(t, s, 0, 0, 0)
}
