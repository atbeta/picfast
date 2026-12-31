package jobs

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/pglock"
	"github.com/atbeta/picfast/internal/service/webhook"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/testutil"
)

func testRunnerConfig(t *testing.T) *config.Config {
	t.Helper()
	cfg := &config.Config{}
	cfg.Storage.ThumbnailDir = t.TempDir()
	cfg.Server.ExpiredCleanupBatchSize = 100
	cfg.Webhook.Enabled = false
	return cfg
}

func TestCleanupDeletesExpiredImage(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := context.Background()

	group := testutil.SeedDefaultGroup(t, q)
	strategy := testutil.SeedStrategy(t, q, group.ID)
	user := testutil.SeedUser(t, q, group.ID, "u@example.com", "password123", "user")

	img, err := q.CreateImage(ctx, sqlc.CreateImageParams{
		UserID:     domain.PgInt8(user.ID),
		GroupID:    domain.PgInt8(group.ID),
		StrategyID: domain.PgInt8(strategy.ID),
		Key:        "expired1",
		Path:       ".",
		Name:       "expired1.png",
		OriginName: "expired1.png",
		SizeBytes:  10,
		Mimetype:   "image/png",
		Extension:  "png",
		Md5:        "cccccccccccccccccccccccccccccccc",
		Sha1:       "dddddddddddddddddddddddddddddddddddddddd",
		Width:      10,
		Height:     10,
		Permission: int16(domain.PermissionPrivate),
		UploadedIp: "127.0.0.1",
		ExpiresAt:  pgtype.Timestamptz{Time: time.Now().Add(-time.Hour), Valid: true},
	})
	if err != nil {
		t.Fatalf("create expired image: %v", err)
	}

	runner := NewRunner(q, pool, testRunnerConfig(t))
	rep := runner.Cleanup(ctx)

	if rep.State != stateRan {
		t.Fatalf("cleanup state = %q, want %q (err=%q)", rep.State, stateRan, rep.Error)
	}
	if rep.Error != "" {
		t.Fatalf("cleanup error = %q", rep.Error)
	}
	if rep.Counts["expired_images_deleted"] != 1 {
		t.Fatalf("expired_images_deleted = %v, want 1 (counts=%v)", rep.Counts["expired_images_deleted"], rep.Counts)
	}
	if _, err := q.GetImageByID(ctx, img.ID); err != pgx.ErrNoRows {
		t.Fatalf("expired image still present (err=%v)", err)
	}
}

func TestCleanupSkippedWhenLockHeld(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := context.Background()

	conn, err := pool.Acquire(ctx)
	if err != nil {
		t.Fatalf("acquire conn: %v", err)
	}
	defer conn.Release()

	var locked bool
	if err := conn.QueryRow(ctx, "SELECT pg_try_advisory_lock($1)", pglock.KeyJobsCleanup).Scan(&locked); err != nil {
		t.Fatalf("pg_try_advisory_lock: %v", err)
	}
	if !locked {
		t.Fatal("could not acquire cleanup advisory lock")
	}
	defer func() {
		if _, err := conn.Exec(ctx, "SELECT pg_advisory_unlock($1)", pglock.KeyJobsCleanup); err != nil {
			t.Errorf("unlock: %v", err)
		}
	}()

	runner := NewRunner(q, pool, testRunnerConfig(t))
	rep := runner.RunOnce(ctx)

	if rep.Cleanup.State != stateSkipped {
		t.Fatalf("cleanup state = %q, want %q", rep.Cleanup.State, stateSkipped)
	}
	if rep.Webhooks.State != stateDisabled {
		t.Fatalf("webhooks state = %q, want %q", rep.Webhooks.State, stateDisabled)
	}
}

// A delivery that fails before its status is updated stays pending and is
// re-listed by every pass — the drain loop must exit after the partial pass
// instead of spinning for the whole budget.
func TestRunOnceDoesNotSpinOnStuckDelivery(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := context.Background()

	group := testutil.SeedDefaultGroup(t, q)
	user := testutil.SeedUser(t, q, group.ID, "hook@example.com", "password123", "user")

	encKey := make([]byte, 32)
	for i := range encKey {
		encKey[i] = byte(i)
	}
	wh, err := webhook.NewService(q, 10, encKey).Create(ctx, webhook.CreateParams{
		UserID: user.ID,
		Name:   "stuck",
		URL:    "https://example.com/hook",
		Events: []string{"image.uploaded"},
	})
	if err != nil {
		t.Fatalf("create webhook: %v", err)
	}

	// Valid JSONB but not a valid events.Envelope (occurred_at is not a
	// timestamp): dispatch fails at unmarshal before any status update, so
	// the delivery remains pending forever.
	evt, err := q.InsertOutboxEvent(ctx, sqlc.InsertOutboxEventParams{
		Type:           "image.uploaded",
		Version:        "1",
		IdempotencyKey: "stuck-1",
		Payload:        json.RawMessage(`{"occurred_at":"bogus"}`),
		// NULL owner matches no webhook, so processOutbox marks the event
		// dispatched instead of creating a second delivery.
		OwnerUserID: pgtype.Int8{},
	})
	if err != nil {
		t.Fatalf("insert outbox event: %v", err)
	}
	d, err := q.CreateWebhookDelivery(ctx, sqlc.CreateWebhookDeliveryParams{
		WebhookID:      wh.ID,
		OutboxEventID:  evt.ID,
		RequestHeaders: json.RawMessage(`{}`),
	})
	if err != nil {
		t.Fatalf("create delivery: %v", err)
	}

	cfg := testRunnerConfig(t)
	cfg.Webhook.Enabled = true
	runner := NewRunner(q, pool, cfg)

	start := time.Now()
	report := runner.RunOnce(ctx)
	elapsed := time.Since(start)

	if elapsed > 2*time.Second {
		t.Fatalf("RunOnce took %v, want < 2s", elapsed)
	}
	if report.Webhooks.State != stateRan || report.Webhooks.Error != "" {
		t.Fatalf("webhooks report = %+v", report.Webhooks)
	}
	if got := report.Webhooks.Counts["deliveries_attempted"]; got != 1 {
		t.Fatalf("deliveries_attempted = %d, want 1", got)
	}

	var status string
	if err := pool.QueryRow(ctx, "SELECT status FROM webhook_deliveries WHERE id = $1", d.ID).Scan(&status); err != nil {
		t.Fatalf("query delivery status: %v", err)
	}
	if status != "pending" {
		t.Fatalf("stuck delivery status = %q, want pending", status)
	}
}

func TestCleanupDeletesOldAuthChallenges(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := context.Background()

	group := testutil.SeedDefaultGroup(t, q)
	user := testutil.SeedUser(t, q, group.ID, "u@example.com", "password123", "user")

	// old challenge (expired 2 days ago) — should be deleted
	if _, err := pool.Exec(ctx,
		"INSERT INTO auth_challenges (user_id, token_hash, purpose, expires_at) VALUES ($1, $2, 'login_totp', NOW() - INTERVAL '2 days')",
		user.ID, "oldhash"); err != nil {
		t.Fatalf("insert old challenge: %v", err)
	}
	// fresh challenge — should survive
	if _, err := pool.Exec(ctx,
		"INSERT INTO auth_challenges (user_id, token_hash, purpose, expires_at) VALUES ($1, $2, 'login_totp', NOW() + INTERVAL '5 minutes')",
		user.ID, "freshhash"); err != nil {
		t.Fatalf("insert fresh challenge: %v", err)
	}

	runner := NewRunner(q, pool, testRunnerConfig(t))
	rep := runner.Cleanup(ctx)
	if rep.Error != "" {
		t.Fatalf("cleanup error = %q", rep.Error)
	}
	if rep.Counts["auth_challenges_deleted"] != 1 {
		t.Fatalf("auth_challenges_deleted = %v, want 1 (counts=%v)", rep.Counts["auth_challenges_deleted"], rep.Counts)
	}
	var n int
	if err := pool.QueryRow(ctx, "SELECT COUNT(*) FROM auth_challenges").Scan(&n); err != nil {
		t.Fatalf("count challenges: %v", err)
	}
	if n != 1 {
		t.Fatalf("remaining challenges = %d, want 1", n)
	}
}

func TestCleanupMovesPastFailedExpiredRows(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := t.Context()
	group := testutil.SeedDefaultGroup(t, q)
	strategy := testutil.SeedStrategy(t, q, group.ID)
	owner := testutil.SeedUser(t, q, group.ID, "expiry@example.com", "password", "user")
	album := testutil.SeedAlbum(t, q, owner.ID, "expiry")
	// A full first page of identical expiration times fails. No failed item
	// may be attempted twice in this pass or prevent the next page from running.
	_, err := pool.Exec(ctx, `INSERT INTO images(user_id,album_id,strategy_id,key,name,mimetype,extension,md5,sha1,expires_at)
 SELECT $1,$2,$3,'img'||n,n||'.png','image/png','png',md5(n::text),repeat('a',40),NOW()-interval '1 hour'
 FROM generate_series(1,250) n`, owner.ID, album.ID, strategy.ID)
	if err != nil {
		t.Fatal(err)
	}
	_, err = pool.Exec(ctx, `UPDATE users SET image_num=250;
 UPDATE albums SET image_num=250;
 ALTER TABLE outbox_events ADD CONSTRAINT fail_early CHECK ((substring(payload->'subject'->>'key' FROM 4))::int > 100)`)
	if err != nil {
		t.Fatal(err)
	}
	r := NewRunner(q, pool, testRunnerConfig(t))
	check := func(rep TaskReport, deleted, failed, batches, remaining int64) {
		t.Helper()
		if (rep.Error != "") != (failed > 0) || rep.Counts["expired_images_deleted"] != deleted || rep.Counts["expired_images_failed"] != failed || rep.Counts["expired_image_batches"] != batches || rep.Counts["expired_images_pending"] != remaining || rep.Counts["image_cleanups_pending"] != 0 {
			t.Fatalf("wrong progress: %+v", rep)
		}
		var userCount, albumCount, events int64
		err := pool.QueryRow(ctx, `SELECT (SELECT image_num FROM users WHERE id=$1),(SELECT image_num FROM albums WHERE id=$2),
   (SELECT count(*) FROM outbox_events WHERE type='image.deleted' AND payload->'data'->>'deleted_by'='system')`, owner.ID, album.ID).Scan(&userCount, &albumCount, &events)
		if err != nil || userCount != remaining || albumCount != remaining || events != 250-remaining {
			t.Fatalf("user %d album %d events %d err %v", userCount, albumCount, events, err)
		}
	}
	check(r.Cleanup(ctx), 150, 100, 3, 100)
	if _, err := pool.Exec(ctx, "ALTER TABLE outbox_events DROP CONSTRAINT fail_early"); err != nil {
		t.Fatal(err)
	}
	check(r.Cleanup(ctx), 100, 0, 1, 0)
	check(r.Cleanup(ctx), 0, 0, 0, 0)
}

func TestCleanupRechecksExpirationBeforeDeletion(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := t.Context()
	// Both rows are selected together. Extend the second row while the first is deleted.
	_, err := pool.Exec(ctx, `INSERT INTO images(key,name,mimetype,extension,md5,sha1,expires_at)
 SELECT 'ttl'||i,'file','image/png','png',md5(i::text),repeat('b',40),NOW()-interval '1 day' FROM generate_series(1,2) i;
 CREATE FUNCTION extend_ttl() RETURNS trigger AS $$ BEGIN
  UPDATE images SET expires_at=NOW()+interval '1 day' WHERE key='ttl2';
  RETURN OLD;
 END $$ LANGUAGE plpgsql;
 CREATE TRIGGER extend_expiry AFTER DELETE ON images FOR EACH ROW WHEN (OLD.key='ttl1') EXECUTE FUNCTION extend_ttl()`)
	if err != nil {
		t.Fatal(err)
	}
	rep := NewRunner(q, pool, testRunnerConfig(t)).Cleanup(ctx)
	if rep.Error != "" || rep.Counts["expired_images_deleted"] != 1 || rep.Counts["expired_images_pending"] != 0 {
		t.Fatalf("cleanup: %+v", rep)
	}
	if _, err := q.GetImageByKey(ctx, "ttl2"); err != nil {
		t.Fatalf("renewed image removed: %v", err)
	}
}

func TestExpiryRetryBackoff(t *testing.T) {
	rep := TaskReport{Counts: map[string]int64{"expired_images_pending": 1, "expired_images_failed": 1}}
	var delay time.Duration
	for _, minutes := range []int{1, 2, 4, 8, 16, 32, 60, 60} {
		delay = nextExpiryRetry(rep, 100, delay)
		if delay != time.Duration(minutes)*time.Minute {
			t.Fatalf("delay = %v, want %d minutes", delay, minutes)
		}
	}
	rep.Counts["expired_images_failed"] = 0
	if nextExpiryRetry(rep, 100, delay) != time.Minute || nextExpiryRetry(rep, 0, delay) != 0 {
		t.Fatal("wrong backlog or disabled delay")
	}
	rep.Counts["expired_images_pending"] = 0
	if nextExpiryRetry(rep, 100, delay) != 0 {
		t.Fatal("expected hourly cadence after recovery")
	}
}

func TestRunOnceResumesPendingEvents(t *testing.T) {
	pool, q := testutil.SetupDB(t)
	ctx := t.Context()
	cfg := testRunnerConfig(t)
	event, err := q.InsertOutboxEvent(ctx, sqlc.InsertOutboxEventParams{
		Type: "image.processed", Version: "1", IdempotencyKey: "image.processed:1",
		Payload: json.RawMessage(`{"type":"image.processed"}`),
	})
	if err != nil {
		t.Fatal(err)
	}
	for _, tt := range []struct {
		enabled   bool
		status    string
		processed int64
	}{
		{false, "pending", 0},
		{true, "dispatched", 1},
		{true, "dispatched", 0},
	} {
		cfg.Webhook.Enabled = tt.enabled
		rep := NewRunner(q, pool, cfg).RunOnce(ctx)
		row, err := q.GetOutboxEventByKey(ctx, event.IdempotencyKey)
		if err != nil || row.Status != tt.status || rep.Failed() || rep.Webhooks.Counts["outbox_processed"] != tt.processed {
			t.Fatalf("enabled=%t, status=%s, report=%+v, error=%v", tt.enabled, row.Status, rep, err)
		}
	}
}
