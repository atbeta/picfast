package handler_test

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/jobs"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
)

func makeCleanupDue(t *testing.T, env *testEnv, id int64) {
	t.Helper()
	result, err := env.Pool.Exec(t.Context(), "UPDATE image_cleanup_jobs SET next_attempt_at=NOW() WHERE image_id=$1", id)
	if err != nil || result.RowsAffected() != 1 {
		t.Fatalf("expected one queued job: %v", err)
	}
}

func TestImageCleanupEnqueueFailureRollsBackDeletion(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "rollback-cleanup", "png", 1)
	ctx := t.Context()
	if _, err := env.Pool.Exec(ctx, "UPDATE users SET image_num=1 WHERE id=$1", owner.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := env.Pool.Exec(ctx, "ALTER TABLE image_cleanup_jobs ADD CONSTRAINT reject_jobs CHECK (false)"); err != nil {
		t.Fatal(err)
	}
	emitter := events.NewCollectEmitter()
	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, emitter)
	if err := deleter.DeleteImage(ctx, img.ID); err == nil {
		t.Fatal("expected enqueue failure")
	}
	if _, err := env.DB.GetImageByID(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(env.Config.Storage.LocalRoot, img.Name)); err != nil {
		t.Fatal(err)
	}
	user, err := env.DB.GetUserByID(ctx, owner.ID)
	if err != nil || user.ImageNum != 1 || len(emitter.Events) != 0 {
		t.Fatalf("count=%d events=%d err=%v", user.ImageNum, len(emitter.Events), err)
	}
}

func TestImageCleanupRetriesAfterRestartWithoutDoubleDispatch(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	ctx := t.Context()
	var attempts atomic.Int32
	started := make(chan struct{})
	release := make(chan struct{})
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodDelete {
			t.Errorf("unexpected request %s", r.Method)
		}
		if r.URL.Path != "/retry.png" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		switch attempts.Add(1) {
		case 1:
			w.WriteHeader(http.StatusServiceUnavailable)
		case 2:
			close(started)
			select {
			case <-release:
			case <-time.After(5 * time.Second):
				t.Error("concurrent retry did not skip the locked job")
			}
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Error("duplicate cleanup")
		}
	}))
	defer server.Close()
	configs, _ := json.Marshal(domain.WebDAVStrategyConfig{Endpoint: server.URL, Username: "fixture", Password: "fixture"})
	strategy, err := env.DB.CreateStrategy(ctx, sqlc.CreateStrategyParams{Name: "retry", StrategyType: "webdav", Configs: configs})
	if err != nil {
		t.Fatal(err)
	}
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "retry", "png", 1)
	emitter := events.NewCollectEmitter()
	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, emitter)
	if err := deleter.DeleteImage(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := env.DB.GetImageByID(ctx, img.ID); !errors.Is(err, pgx.ErrNoRows) {
		t.Fatal("logical deletion did not commit")
	}
	var delayed bool
	if err := env.Pool.QueryRow(ctx, "SELECT attempts=1 AND next_attempt_at>NOW() FROM image_cleanup_jobs WHERE image_id=$1", img.ID).Scan(&delayed); err != nil || !delayed {
		t.Fatalf("missing retry backoff: %v", err)
	}
	makeAdmin(t, env, owner.ID)
	resp := doReq(env.Router, env.authReq(t, http.MethodDelete, fmt.Sprintf("/api/v1/admin/strategies/%d", strategy.ID), nil, owner.ID, domain.RoleAdmin, group.ID))
	if resp.Code != http.StatusConflict {
		t.Fatalf("pending cleanup must protect strategy, got %d", resp.Code)
	}
	if n, _, err := deleter.RetryImageCleanups(ctx, 10); n != 0 || err != nil {
		t.Fatalf("early retry: %d %v", n, err)
	}
	makeCleanupDue(t, env, img.ID)
	env.Config.Webhook.Enabled = false
	runner := jobs.NewRunner(env.DB, env.Pool, env.Config)
	runner.Start()
	defer runner.Stop()
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("new runner did not recover the job")
	}
	n, failed, err := deleter.RetryImageCleanups(ctx, 10)
	close(release)
	if err != nil || n != 0 || failed != 0 {
		t.Fatalf("second worker did not skip claim: %d %d %v", n, failed, err)
	}
	runner.Stop()
	pending, err := env.DB.HasImageCleanupByStrategy(ctx, img.StrategyID)
	if err != nil || pending || len(emitter.Events) != 1 || attempts.Load() != 2 {
		t.Fatalf("pending=%v events=%d attempts=%d err=%v", pending, len(emitter.Events), attempts.Load(), err)
	}
}

func TestImageCleanupRechecksTargetAndReusedPath(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "same-name", "png", 1)
	ctx := t.Context()
	// Simulate a crash after storage deletion but before queue acknowledgement.
	if _, err := env.Pool.Exec(ctx, `CREATE FUNCTION refuse_ack() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'ack failed'; END $$ LANGUAGE plpgsql;
 CREATE TRIGGER reject_ack BEFORE DELETE ON image_cleanup_jobs FOR EACH ROW EXECUTE FUNCTION refuse_ack()`); err != nil {
		t.Fatal(err)
	}
	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewCollectEmitter())
	if err := deleter.DeleteImage(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(env.Config.Storage.LocalRoot, img.Name)
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("original was not removed: %v", err)
	}
	if _, err := env.Pool.Exec(ctx, "DROP TRIGGER reject_ack ON image_cleanup_jobs"); err != nil {
		t.Fatal(err)
	}
	otherRoot := t.TempDir()
	sentinel := filepath.Join(otherRoot, img.Name)
	if err := os.WriteFile(sentinel, []byte("other destination"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := env.Pool.Exec(ctx, "UPDATE strategies SET configs=jsonb_set(configs,'{root}',to_jsonb($1::text)) WHERE id=$2", otherRoot, strategy.ID); err != nil {
		t.Fatal(err)
	}
	runner := jobs.NewRunner(env.DB, env.Pool, env.Config)
	report := runner.Cleanup(ctx)
	if report.Counts["image_cleanups_failed"] != 1 || report.Counts["image_cleanups_pending"] != 1 || report.Error == "" {
		t.Fatalf("expected target protection: %+v", report)
	}
	if _, err := os.Stat(sentinel); err != nil {
		t.Fatal(err)
	}
	if _, err := env.Pool.Exec(ctx, "UPDATE strategies SET configs=$1 WHERE id=$2", strategy.Configs, strategy.ID); err != nil {
		t.Fatal(err)
	}
	replacement := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "same-name", "png", 1)
	updateImageMD5(t, env, replacement.ID, "11111111111111111111111111111111")
	makeCleanupDue(t, env, img.ID)
	report = runner.Cleanup(ctx)
	if report.Counts["image_cleanups_completed"] != 1 || report.Counts["image_cleanups_pending"] != 0 || report.Error != "" {
		t.Fatalf("retry failed: %+v", report)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatalf("retry removed the replacement: %v", err)
	}
}

func TestImageCleanupCommitsDeletionEventBeforeStorage(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	ctx := t.Context()
	var checked atomic.Bool
	var imageID atomic.Int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/atomic.png" {
			if _, err := env.DB.GetOutboxEventByKey(ctx, events.ImageDeletedKey(imageID.Load())); err != nil {
				t.Errorf("event not committed at storage deletion: %v", err)
			}
			if pending, err := env.DB.CountPendingImageCleanups(ctx); err != nil || pending != 1 {
				t.Errorf("missing job at storage deletion: count=%d err=%v", pending, err)
			}
			checked.Store(true)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()
	cfg, _ := json.Marshal(domain.WebDAVStrategyConfig{Endpoint: server.URL, Username: "fixture", Password: "fixture"})
	strategy, err := env.DB.CreateStrategy(ctx, sqlc.CreateStrategyParams{Name: "atomic", StrategyType: "webdav", Configs: cfg})
	if err != nil {
		t.Fatal(err)
	}
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "atomic", "png", 1)
	imageID.Store(img.ID)
	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewOutboxEmitter(env.DB))
	if _, err := env.Pool.Exec(ctx, "ALTER TABLE outbox_events ADD CONSTRAINT reject_delete CHECK (type <> 'image.deleted')"); err != nil {
		t.Fatal(err)
	}
	if err := deleter.DeleteImage(ctx, img.ID); err == nil {
		t.Fatal("expected outbox failure")
	}
	if _, err := env.DB.GetImageByID(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	if pending, err := env.DB.CountPendingImageCleanups(ctx); err != nil || pending != 0 || checked.Load() {
		t.Fatalf("cleanup escaped rollback: count=%d err=%v", pending, err)
	}
	if _, err := env.Pool.Exec(ctx, "ALTER TABLE outbox_events DROP CONSTRAINT reject_delete"); err != nil {
		t.Fatal(err)
	}
	if err := deleter.DeleteImage(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	if !checked.Load() {
		t.Fatal("missing storage request")
	}
}
