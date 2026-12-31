package handler_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/atbeta/picfast/internal/config"
	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/testutil"
)

func eventSQL(t *testing.T, env *testEnv, sql string) {
	t.Helper()
	if _, err := env.Pool.Exec(t.Context(), sql); err != nil {
		t.Fatal(err)
	}
}

func TestImageEventsUploadAtomic(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	config.NewSetter(env.Config).SetModerationMode("manual")
	token := env.generateToken(t, owner.ID, domain.RoleUser, group.ID)
	check := func(count, objects int) {
		t.Helper()
		var got [6]int
		err := env.Pool.QueryRow(t.Context(), `SELECT
   (SELECT count(*) FROM images),(SELECT count(*) FROM stored_objects),
   (SELECT count(*) FROM image_cleanup_jobs),(SELECT count(*) FROM outbox_events),
   (SELECT count(*) FROM image_moderations),(SELECT image_num FROM users WHERE id=$1)`, owner.ID).Scan(&got[0], &got[1], &got[2], &got[3], &got[4], &got[5])
		if err != nil || got != [6]int{count, objects, 0, 2 * count, count, count} {
			t.Fatalf("images, objects, jobs, events, moderation, user count = %v, err=%v", got, err)
		}
	}
	failUpload := func() {
		t.Helper()
		r := doReq(env.Router, uploadReq(t, "/api/v1/images", "fail.png", pngBytes(), token))
		if r.Code < 400 {
			t.Fatalf("unexpected upload success: %s", r.Body)
		}
	}
	// Failing the second event must roll back the first, the pending review
	// and publication. On dedup, the original object must be retained.
	for i, thumbnail := range []string{"completed", "skipped"} {
		eventSQL(t, env, "ALTER TABLE outbox_events ADD CONSTRAINT reject_processed CHECK (type <> 'image.processed') NOT VALID")
		failUpload()
		check(i, i)
		eventSQL(t, env, "ALTER TABLE outbox_events DROP CONSTRAINT reject_processed")
		key, id := uploadAndGetImage(t, env, token)
		check(i+1, 1)
		img, err := env.DB.GetImageByID(t.Context(), id)
		if err != nil || img.ModerationStatus != "pending" {
			t.Fatalf("moderation status %s: %v", img.ModerationStatus, err)
		}
		for _, eventKey := range []string{events.ImageUploadedKey(id), events.ImageProcessedKey(id)} {
			row, err := env.DB.GetOutboxEventByKey(t.Context(), eventKey)
			if err != nil || row.OwnerUserID.Int64 != owner.ID || row.Status != "pending" {
				t.Fatalf("event %s: %v", eventKey, err)
			}
			var payload struct {
				Subject events.Subject
				Data    events.ImageProcessedData
			}
			if err := json.Unmarshal(row.Payload, &payload); err != nil {
				t.Fatal(err)
			}
			if payload.Subject.Key != key || payload.Data.Key != key {
				t.Fatal("wrong event subject")
			}
			if row.Type == "image.processed" && (payload.Data.ModerationStatus != "pending" || payload.Data.ModerationProvider != "manual" || payload.Data.Thumbnail != thumbnail || payload.Data.StoredSizeBytes != img.SizeBytes) {
				t.Fatalf("processing payload does not reflect publication: %+v", payload.Data)
			}
		}
	}
	eventSQL(t, env, "ALTER TABLE image_moderations ADD CONSTRAINT reject_pending CHECK (false) NOT VALID")
	failUpload()
	check(2, 1)
}

func TestImageEventsReviewAtomic(t *testing.T) {
	env, group, strategy, admin := setupAdminEnv(t)
	owner := testutil.SeedUser(t, env.DB, group.ID, "review@example.com", "password", "user")
	img := seedPendingModerationImage(t, env, owner.ID, group.ID, strategy.ID, "decision")
	review := func(action, reason string) int {
		req := env.authReq(t, http.MethodPost, fmt.Sprintf("/api/v1/admin/moderation/%d/%s", img.ID, action), map[string]string{"reason": reason}, admin, domain.RoleAdmin, group.ID)
		return doReq(env.Router, req).Code
	}
	check := func(status string) {
		t.Helper()
		current, err := env.DB.GetImageByID(t.Context(), img.ID)
		if err != nil || current.ModerationStatus != status {
			t.Fatalf("image: %s, %v", current.ModerationStatus, err)
		}
		entry, err := env.DB.GetImageModeration(t.Context(), img.ID)
		if err != nil || entry.Status != status {
			t.Fatalf("review: %s, %v", entry.Status, err)
		}
		if status == "rejected" && entry.Reason != "first" {
			t.Fatal("retry replaced first decision")
		}
	}
	eventSQL(t, env, "ALTER TABLE outbox_events ADD CONSTRAINT reject_review CHECK (type <> 'moderation.reviewed')")
	if code := review("reject", "first"); code != 500 {
		t.Fatalf("reject: %d", code)
	}
	check("pending")
	eventSQL(t, env, "ALTER TABLE outbox_events DROP CONSTRAINT reject_review")
	if review("reject", "first") != 200 || review("reject", "retry") != 200 || review("approve", "") != 409 {
		t.Fatal("repeated decision was not idempotent")
	}
	check("rejected")
	event, err := env.DB.GetOutboxEventByKey(t.Context(), events.ModerationReviewedKey(img.ID, "rejected"))
	if err != nil || event.OwnerUserID.Int64 != owner.ID {
		t.Fatalf("review event: %v", err)
	}
	var n int
	if err := env.Pool.QueryRow(t.Context(), "SELECT count(*) FROM outbox_events").Scan(&n); err != nil || n != 1 {
		t.Fatalf("%d events: %v", n, err)
	}
}

func TestImageEventsDisableModerationAtomic(t *testing.T) {
	env, group, strategy, admin := setupAdminEnv(t)
	setMode := func(mode string) int {
		req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]string{"moderation_mode": mode, "app_name": "Site " + mode}, admin, domain.RoleAdmin, group.ID)
		return doReq(env.Router, req).Code
	}
	if setMode("manual") != 200 {
		t.Fatal("failed to enable moderation")
	}
	owner := testutil.SeedUser(t, env.DB, group.ID, "owner@example.com", "password", "user")
	seedPendingModerationImage(t, env, owner.ID, group.ID, strategy.ID, "one")
	seedPendingModerationImage(t, env, owner.ID, group.ID, strategy.ID, "two")
	check := func(mode, status string, n int) {
		t.Helper()
		settings, err := env.DB.GetSiteSettings(t.Context())
		live := env.Config.AppSnapshot()
		if err != nil || settings.ModerationMode != mode || live.ModerationMode != mode || live.Name != "Site "+mode || settings.AppName != live.Name {
			t.Fatalf("settings: %s, %v", settings.ModerationMode, err)
		}
		var rows, eventsCount int
		err = env.Pool.QueryRow(t.Context(), `SELECT count(*), (SELECT count(*) FROM outbox_events WHERE type='moderation.reviewed')
     FROM images i JOIN image_moderations m ON i.id=m.image_id WHERE i.moderation_status=$1 AND m.status=$1`, status).Scan(&rows, &eventsCount)
		if err != nil || rows != 2 || eventsCount != n {
			t.Fatalf("rows %d events %d err %v", rows, eventsCount, err)
		}
	}
	if setMode("auto") != http.StatusOK {
		t.Fatal("reserved auto mode should remain accepted")
	}
	check("auto", "pending", 0)
	if setMode("manual") != http.StatusOK {
		t.Fatal("failed to return to manual mode")
	}
	eventSQL(t, env, `ALTER TABLE outbox_events ADD CONSTRAINT reject_second CHECK (payload->'subject'->>'key'<>'two')`)
	if setMode("disabled") != 500 {
		t.Fatal("expected bulk approval failure")
	}
	check("manual", "pending", 0)
	eventSQL(t, env, "ALTER TABLE outbox_events DROP CONSTRAINT reject_second")
	if setMode("disabled") != 200 {
		t.Fatal("failed to disable moderation")
	}
	check("disabled", "approved", 2)
}

func TestImageEventsUsePersistedModerationMode(t *testing.T) {
	env, group, _, admin := setupAdminEnv(t)
	owner := testutil.SeedUser(t, env.DB, group.ID, "stale@example.com", "password", "user")
	token := env.generateToken(t, owner.ID, domain.RoleUser, group.ID)
	edit := func(key, value string) {
		t.Helper()
		req := env.authReq(t, http.MethodPut, "/api/v1/admin/settings", map[string]string{key: value}, admin, domain.RoleAdmin, group.ID)
		if got := doReq(env.Router, req); got.Code != http.StatusOK {
			t.Fatalf("edit: %d %s", got.Code, got.Body)
		}
	}
	edit("moderation_mode", "manual")
	// Simulate a request on a replica that hasn't observed the write yet.
	setter := config.NewSetter(env.Config)
	setter.SetModerationMode("disabled")
	_, id := uploadAndGetImage(t, env, token)
	img, err := env.DB.GetImageByID(t.Context(), id)
	if err != nil || img.ModerationStatus != "pending" {
		t.Fatalf("upload bypassed review: %v, %s", err, img.ModerationStatus)
	}
	edit("app_name", "New name")
	if env.Config.AppSnapshot().ModerationMode != "manual" {
		t.Fatal("unrelated edit reverted moderation mode")
	}
	setter.SetModerationMode("disabled")
	edit("moderation_mode", "disabled")
	if _, err := env.DB.GetOutboxEventByKey(t.Context(), events.ModerationReviewedKey(id, "approved")); err != nil {
		t.Fatalf("lost bulk review: %v", err)
	}
	setter.SetModerationMode("manual")
	_, id = uploadAndGetImage(t, env, token)
	img, err = env.DB.GetImageByID(t.Context(), id)
	if err != nil || img.ModerationStatus != "approved" {
		t.Fatalf("upload left pending after moderation disabled: %v, %s", err, img.ModerationStatus)
	}
}
