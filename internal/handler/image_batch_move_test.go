package handler_test

import (
	"encoding/json"
	"fmt"
	"net/http"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
)

const movePath = "/api/v1/images/batch-move"

func checkAlbumCounts(t *testing.T, env *testEnv, want map[int64]int64) {
	t.Helper()
	for id, n := range want {
		var counter, actual int64
		err := env.Pool.QueryRow(t.Context(), `SELECT image_num,
			(SELECT count(*) FROM images WHERE album_id = albums.id)
			FROM albums WHERE id = $1`, id).Scan(&counter, &actual)
		if err != nil || counter != actual || actual != n {
			t.Fatalf("album %d: counter %d actual %d want %d, err %v", id, counter, actual, n, err)
		}
	}
}

func TestBatchMoveImages(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)
	a := testutil.SeedAlbum(t, env.DB, user.ID, "A").ID
	b := testutil.SeedAlbum(t, env.DB, user.ID, "B").ID
	c := testutil.SeedAlbum(t, env.DB, user.ID, "C").ID
	keys := make([]string, 4)
	for i := range keys {
		keys[i] = uploadAndGetKey(t, env, token)
	}
	move := func(keys []string, album any, moved, unchanged int) {
		t.Helper()
		req := env.authReq(t, http.MethodPost, movePath, map[string]any{"keys": keys, "album_id": album}, user.ID, domain.RoleUser, group.ID)
		rec := doReq(env.Router, req)
		var resp struct {
			Data map[string]int `json:"data"`
		}
		if rec.Code != 200 || json.Unmarshal(rec.Body.Bytes(), &resp) != nil || len(resp.Data) != 2 || resp.Data["moved"] != moved || resp.Data["unchanged"] != unchanged {
			t.Fatalf("batch move to %v: %d %s", album, rec.Code, rec.Body)
		}
	}
	move(keys[:1], a, 1, 0)
	move(keys[1:2], b, 1, 0)
	move(keys[2:3], c, 1, 0)
	move(append(keys, keys[1]), c, 3, 1)
	move(keys, c, 0, 4)
	checkAlbumCounts(t, env, map[int64]int64{a: 0, b: 0, c: 4})
	move(keys[1:], nil, 3, 0)
	move(keys, nil, 1, 3)
	move(keys, nil, 0, 4)
	checkAlbumCounts(t, env, map[int64]int64{a: 0, b: 0, c: 0})
}

func TestBatchMoveAtomicFailures(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)
	other := testutil.SeedUser(t, env.DB, group.ID, "other-move@example.com", "password123", "user")
	foreign := uploadAndGetKey(t, env, env.generateToken(t, other.ID, domain.RoleUser, group.ID))
	a := testutil.SeedAlbum(t, env.DB, user.ID, "from").ID
	b := testutil.SeedAlbum(t, env.DB, user.ID, "to").ID
	foreignAlbum := testutil.SeedAlbum(t, env.DB, other.ID, "other").ID
	keys := []string{uploadAndGetKey(t, env, token), uploadAndGetKey(t, env, token)}
	run := func(body map[string]any, status int) {
		t.Helper()
		rec := doReq(env.Router, env.authReq(t, http.MethodPost, movePath, body, user.ID, domain.RoleUser, group.ID))
		if rec.Code != status {
			t.Fatalf("got %d want %d: %s", rec.Code, status, rec.Body)
		}
	}
	body := func(k []string, dest any) map[string]any { return map[string]any{"keys": k, "album_id": dest} }
	run(body(keys, a), 200)
	run(map[string]any{"keys": keys}, 400)
	run(body(nil, b), 400)
	run(body([]string{keys[0], ""}, b), 400)
	run(body(keys, 0), 400)
	run(body(keys, foreignAlbum), 400)
	run(body(keys, b+999), 400)
	run(body(append(keys, foreign), b), 404)
	run(body(append(keys, "missing"), nil), 404)
	large := make([]string, 201)
	for i := range large {
		large[i] = keys[0]
	}
	run(body(large, b), 400)
	_, readOnly := createAPITokenViaAPI(t, env, user.ID, group.ID, map[string]any{"name": "read", "expires_in": "never", "scopes": []string{"read"}})
	if rec := doReq(env.Router, env.apiTokenReq(t, http.MethodPost, movePath, body(keys, b), readOnly)); rec.Code != 403 {
		t.Fatalf("read-only token: %d", rec.Code)
	}
	_, err := env.Pool.Exec(t.Context(), fmt.Sprintf("ALTER TABLE albums ADD CONSTRAINT reject_batch CHECK (id<>%d OR image_num=0)", b))
	if err != nil {
		t.Fatal(err)
	}
	run(body(keys, b), 500)
	checkAlbumCounts(t, env, map[int64]int64{a: 2, b: 0, foreignAlbum: 0})
	for _, key := range keys {
		img, err := env.DB.GetImageByKey(t.Context(), key)
		if err != nil || img.AlbumID.Int64 != a {
			t.Fatalf("partial move %s: %v, %v", key, img.AlbumID, err)
		}
	}
}

func TestBatchMoveConcurrent(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	token := env.generateToken(t, user.ID, domain.RoleUser, group.ID)
	a := testutil.SeedAlbum(t, env.DB, user.ID, "left").ID
	b := testutil.SeedAlbum(t, env.DB, user.ID, "right").ID
	keys := make([]string, 4)
	for i := range keys {
		keys[i] = uploadAndGetKey(t, env, token)
	}
	move := func(k []string, id int64) *http.Request {
		return env.authReq(t, http.MethodPost, movePath, map[string]any{"keys": k, "album_id": id}, user.ID, domain.RoleUser, group.ID)
	}
	for _, r := range []*http.Request{move(keys[:2], a), move(keys[2:], b)} {
		if rec := doReq(env.Router, r); rec.Code != 200 {
			t.Fatal(rec.Body)
		}
	}
	parallel := func(requests ...*http.Request) {
		t.Helper()
		start := make(chan struct{})
		codes := make(chan int, len(requests))
		for _, r := range requests {
			go func() { <-start; codes <- doReq(env.Router, r).Code }()
		}
		close(start)
		for range requests {
			if code := <-codes; code != 200 {
				t.Errorf("concurrent move: %d", code)
			}
		}
	}
	parallel(move(keys[:2], b), move(keys[2:], a))
	checkAlbumCounts(t, env, map[int64]int64{a: 2, b: 2})
	img, err := env.DB.GetImageByKey(t.Context(), keys[0])
	if err != nil {
		t.Fatal(err)
	}
	perm := 1 - img.Permission
	reversed := []string{keys[3], keys[2], keys[1], keys[0]}
	parallel(move(keys, a), move(reversed, b), env.authReq(t, http.MethodPatch, "/api/v1/images/"+keys[0], map[string]any{"permission": perm}, user.ID, domain.RoleUser, group.ID))
	img, err = env.DB.GetImageByKey(t.Context(), keys[0])
	if err != nil || img.Permission != perm || !img.AlbumID.Valid {
		t.Fatalf("lost update: permission %d album %v err %v", img.Permission, img.AlbumID, err)
	}
	counts := map[int64]int64{a: 0, b: 0}
	counts[img.AlbumID.Int64] = 4
	checkAlbumCounts(t, env, counts)
}

// Exercise the full boundary with distinct rows and one counter update.
func TestBatchMoveLimit(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	album := testutil.SeedAlbum(t, env.DB, user.ID, "full batch")
	_, err := env.Pool.Exec(t.Context(), `INSERT INTO images
		(user_id, key, path, name, mimetype, extension, md5, sha1)
		SELECT $1, 'batch-' || i, '.', 'image.png', 'image/png', 'png', md5(i::text), repeat('0',40)
		FROM generate_series(1,200) AS i`, user.ID)
	if err != nil {
		t.Fatal(err)
	}
	keys := make([]string, 200)
	for i := range keys {
		keys[i] = fmt.Sprintf("batch-%d", i+1)
	}
	body := map[string]any{"keys": keys, "album_id": album.ID}
	req := env.authReq(t, http.MethodPost, movePath, body, user.ID, domain.RoleUser, group.ID)
	if rec := doReq(env.Router, req); rec.Code != http.StatusOK {
		t.Fatalf("200-key move: %d %s", rec.Code, rec.Body)
	}
	checkAlbumCounts(t, env, map[int64]int64{album.ID: 200})
}
