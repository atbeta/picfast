package handler_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/pglock"
	"github.com/atbeta/picfast/internal/service/maintenance"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/atbeta/picfast/internal/testutil"
)

func TestMaintenanceConsistency(t *testing.T) {
	env, group, strategy, admin := setupAdminEnv(t)
	ctx := t.Context()
	member := testutil.SeedUser(t, env.DB, group.ID, "check@example.com", "password123", "user")
	path := "/api/v1/admin/maintenance/check-consistency"
	if r := doReq(env.Router, env.authReq(t, http.MethodPost, path, nil, member.ID, domain.RoleUser, group.ID)); r.Code != 403 {
		t.Fatalf("member status %d", r.Code)
	}
	request := func(status int) maintenance.ConsistencyReport {
		t.Helper()
		r := doReq(env.Router, env.authReq(t, http.MethodPost, path, nil, admin, domain.RoleAdmin, group.ID))
		if r.Code != status {
			t.Fatalf("got %d want %d: %s", r.Code, status, r.Body)
		}
		var response struct {
			Data maintenance.ConsistencyReport `json:"data"`
		}
		if err := json.Unmarshal(r.Body.Bytes(), &response); err != nil {
			t.Fatal(err)
		}
		return response.Data
	}
	release, ok, err := pglock.Acquire(ctx, env.Pool, pglock.KeyConsistencyCheck)
	if err != nil || !ok {
		t.Fatalf("lock: %v", err)
	}
	defer release()
	request(409)
	release()
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := env.Pool.Exec(ctx, query, args...); err != nil {
			t.Fatal(err)
		}
	}
	token := env.generateToken(t, member.ID, domain.RoleUser, group.ID)
	uploadAndGetKey(t, env, token)
	uploadAndGetKey(t, env, token)
	// Real shared object with two references. An approved upload need not
	// have an entry in the manual review queue.
	if report := request(200); report.Errors != 0 || report.Warnings != 0 || report.Findings == nil {
		t.Fatalf("clean scan: %+v", report)
	}
	album := testutil.SeedAlbum(t, env.DB, admin, "private")
	exec("UPDATE images SET album_id=$1, moderation_status='pending', size_bytes=size_bytes+1", album.ID)
	exec("UPDATE users SET image_num=0 WHERE id=$1", member.ID)
	exec(`INSERT INTO stored_objects(strategy_id,path,name,md5,sha1,size_bytes,target_digest,state)
		SELECT $1,'.',s,md5(s),repeat('a',40),1,'x',s FROM unnest(ARRAY['ready','writing','deleting']) s`, strategy.ID)
	// A legacy image is an advisory finding. Report only the first ten IDs.
	exec(`INSERT INTO images (strategy_id,key,path,name,mimetype,extension,md5,sha1)
		SELECT $1,'old-'||i,'','old-'||i,'image/png','png',md5(i::text),repeat('a',40)
		FROM generate_series(1,12) i`, strategy.ID)
	for range 2 {
		report := request(200)
		want := map[string]int64{"user_image_count": 1, "user_album_count": 1, "album_image_count": 1, "image_album_owner": 2, "image_moderation": 2, "image_object": 2, "unreferenced_object": 1, "missing_cleanup": 2, "legacy_image": 12}
		if report.Errors != 12 || report.Warnings != 12 || report.CheckedAt.IsZero() || len(report.Findings) != len(want) {
			t.Fatalf("scan: %+v", report)
		}
		for _, row := range report.Findings {
			if want[row.Code] != row.Total || len(row.SampleIds) != min(10, int(row.Total)) {
				t.Fatalf("unexpected finding %+v", row)
			}
			delete(want, row.Code)
		}
	}
	exec("DELETE FROM stored_objects WHERE name IN ('ready','writing','deleting')")
	exec("UPDATE users SET image_num=2 WHERE id=$1", member.ID)
	exec("UPDATE users SET album_num=1 WHERE id=$1", admin)
	exec("UPDATE images SET album_id=NULL, moderation_status='approved', size_bytes=size_bytes-1 WHERE user_id=$1", member.ID)
	if report := request(200); report.Errors != 0 || report.Warnings != 12 {
		t.Fatalf("after correction: %+v", report)
	}
	exec("DELETE FROM images WHERE stored_object_id IS NULL")
	if report := request(200); len(report.Findings) != 0 {
		t.Fatalf("after cleanup: %+v", report)
	}
}

func TestMaintenanceBacklog(t *testing.T) {
	env, group, _, admin := setupAdminEnv(t)
	if _, err := env.Pool.Exec(t.Context(), `INSERT INTO outbox_events(type,version,idempotency_key,payload,created_at) VALUES('image.uploaded','1','paused','{}',now()-interval '1 hour')`); err != nil {
		t.Fatal(err)
	}
	req := env.authReq(t, http.MethodGet, "/api/v1/admin/maintenance/summary", nil, admin, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	var body struct {
		Data struct {
			Backlog []sqlc.GetJobBacklogRow `json:"backlog"`
			Enabled *bool                   `json:"webhooks_enabled"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || rec.Code != 200 || len(body.Data.Backlog) != 4 || body.Data.Enabled == nil || *body.Data.Enabled != env.Config.Webhook.Enabled {
		t.Fatalf("invalid summary: %d %+v %v", rec.Code, body, err)
	}
	for _, q := range body.Data.Backlog {
		if q.Queue == "outbox" && q.Pending == 1 && q.OldestSeconds >= 3600 {
			return
		}
	}
	t.Fatalf("missing pending event: %+v", body)
}
