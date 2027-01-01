package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
)

func webdavImage(t *testing.T, env *testEnv, groupID, owner int64, endpoint, key, mode string) sqlc.Image {
	t.Helper()
	cfg, err := json.Marshal(map[string]string{"endpoint": endpoint, "username": "test", "password": "test", "url": "https://cdn.example.invalid/files", "link_mode": mode})
	if err != nil {
		t.Fatal(err)
	}
	strategy, err := env.DB.CreateStrategy(t.Context(), sqlc.CreateStrategyParams{Name: key, StrategyType: "webdav", Configs: cfg})
	if err != nil {
		t.Fatal(err)
	}
	return createTestImage(t, env, owner, groupID, strategy.ID, key, "png", int16(domain.PermissionPublic))
}

func TestOriginalConditionalRequests(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	var heads, gets, headStatus atomic.Int32
	data := validPNG(t)
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodHead {
			heads.Add(1)
			if code := headStatus.Load(); code != 0 {
				w.WriteHeader(int(code))
			}
			return
		}
		gets.Add(1)
		_, _ = w.Write(data)
	}))
	defer origin.Close()
	img := webdavImage(t, env, group.ID, owner.ID, origin.URL, "conditional", "proxy")
	tag := `"` + img.Md5 + `"`
	get := func(suffix string, auth bool, values ...string) *httptest.ResponseRecorder {
		path := "/i/" + img.Key + ".png" + suffix
		req := newJSONReq(t, http.MethodGet, path, nil)
		if auth {
			req = env.authReq(t, http.MethodGet, path, nil, owner.ID, domain.RoleUser, group.ID)
		}
		for _, v := range values {
			req.Header.Add("If-None-Match", v)
		}
		return doReq(env.Router, req)
	}
	for _, values := range [][]string{{tag}, {"*"}, {"W/" + tag}, {`"other,tag", W/` + tag}, {`"other"`, tag}} {
		before := heads.Load()
		rec := get("", false, values...)
		if rec.Code != 304 || rec.Body.Len() != 0 || rec.Header().Get("ETag") != tag || !strings.HasPrefix(rec.Header().Get("Cache-Control"), "public") || heads.Load() != before+1 || gets.Load() != 0 {
			t.Fatalf("match %v: %d %v HEAD=%d GET=%d", values, rec.Code, rec.Header(), heads.Load(), gets.Load())
		}
	}
	for _, value := range []string{"", img.Md5, `"prefix-` + img.Md5 + `"`, tag + "suffix", `"other"`} {
		h, g := heads.Load(), gets.Load()
		rec := get("", false, value)
		if rec.Code != 200 || rec.Header().Get("ETag") != tag || !bytes.Equal(rec.Body.Bytes(), data) || heads.Load() != h || gets.Load() != g+1 {
			t.Fatalf("miss %q: %d %v", value, rec.Code, rec.Header())
		}
	}
	h, g := heads.Load(), gets.Load()
	if rec := get("@w_2", false, tag); rec.Code != 200 || rec.Header().Get("ETag") != "" || heads.Load() != h || gets.Load() != g+1 {
		t.Fatalf("variant shared original validator: %d %v", rec.Code, rec.Header())
	}
	if rec := get("?download=1", true, tag); rec.Code != 304 || rec.Header().Get("Content-Disposition") != "attachment" || !strings.Contains(rec.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("owner download: %d %v", rec.Code, rec.Header())
	}
	headStatus.Store(404)
	g = gets.Load()
	if rec := get("", false, tag); rec.Code != 404 || rec.Header().Get("ETag") != "" || gets.Load() != g {
		t.Fatalf("missing source: %d %v", rec.Code, rec.Header())
	}
	headStatus.Store(405)
	if rec := get("", false, tag); rec.Code != 304 || gets.Load() != g+1 {
		t.Fatalf("HEAD fallback: %d", rec.Code)
	}
}

func TestOriginalAccessBeforeValidation(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	var requests atomic.Int32
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		_, _ = w.Write(pngBytes())
	}))
	defer origin.Close()
	img := webdavImage(t, env, group.ID, owner.ID, origin.URL, "direct", "direct")
	writeThumbnail(t, env, img.Md5)
	get := func(path string, auth bool) *httptest.ResponseRecorder {
		req := newJSONReq(t, http.MethodGet, path, nil)
		if auth {
			req = env.authReq(t, http.MethodGet, path, nil, owner.ID, domain.RoleUser, group.ID)
		}
		req.Header.Set("If-None-Match", "*")
		return doReq(env.Router, req)
	}
	url := "/i/" + img.Key + ".png"
	thumb := "/t/" + img.Md5 + ".png"
	if rec := get(url, false); rec.Code != 302 || rec.Header().Get("Location") != "https://cdn.example.invalid/files/direct.png" || requests.Load() != 0 {
		t.Fatalf("direct link: %d %v", rec.Code, rec.Header())
	}
	if rec := get(url+"?download=1", true); rec.Code != 304 || requests.Load() != 1 {
		t.Fatalf("download was redirected: %d", rec.Code)
	}
	update := func(fields string) {
		t.Helper()
		if _, err := env.Pool.Exec(t.Context(), "UPDATE images SET "+fields+" WHERE id=$1", img.ID); err != nil {
			t.Fatal(err)
		}
	}
	for _, fields := range []string{"moderation_status='pending'", "moderation_status='rejected'", "moderation_status='approved',permission=0"} {
		update(fields)
		n := requests.Load()
		for _, path := range []string{url, thumb} {
			if rec := get(path, false); rec.Code != 404 || rec.Header().Get("ETag") != "" || requests.Load() != n {
				t.Fatalf("%s %s: %d %v", fields, path, rec.Code, rec.Header())
			}
		}
		if rec := get(url, true); rec.Code != 304 || !strings.Contains(rec.Header().Get("Cache-Control"), "no-store") {
			t.Fatalf("restricted: %d %v", rec.Code, rec.Header())
		}
	}
	update("permission=1,expires_at=now()+interval '5 minutes'")
	if rec := get(url, false); rec.Code != 304 || !strings.Contains(rec.Header().Get("Cache-Control"), "no-store") {
		t.Fatalf("expiring: %d %v", rec.Code, rec.Header())
	}
	update("expires_at=now()-interval '1 minute'")
	n := requests.Load()
	for _, path := range []string{url, url + "?download=1", url + "@w_2", thumb} {
		if rec := get(path, true); rec.Code != 404 || requests.Load() != n {
			t.Fatalf("expired %s: %d", path, rec.Code)
		}
	}
	local := seedStrategyForEnv(t, env, group.ID)
	shared := createTestImage(t, env, owner.ID, group.ID, local.ID, "live", "png", int16(domain.PermissionPublic))
	if shared.Md5 != img.Md5 || get(thumb, false).Code != 304 {
		t.Fatal("live reference must keep shared thumbnail accessible")
	}
	if err := os.Remove(filepath.Join(env.Config.Storage.LocalRoot, shared.Name)); err != nil {
		t.Fatal(err)
	}
	if rec := get("/i/live.png", false); rec.Code != 404 {
		t.Fatalf("missing local file: %d", rec.Code)
	}
}

func TestOriginalStreamCancellation(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	canceled := make(chan struct{})
	release := make(chan struct{})
	origin := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Length", "1048576")
		_, _ = w.Write(make([]byte, 64<<10))
		w.(http.Flusher).Flush()
		if r.URL.Path == "/short.png" {
			return
		}
		select {
		case <-r.Context().Done():
			close(canceled)
		case <-release:
		}
	}))
	defer origin.Close()
	defer close(release)
	webdavImage(t, env, group.ID, owner.ID, origin.URL, "slow", "proxy")
	webdavImage(t, env, group.ID, owner.ID, origin.URL, "short", "proxy")
	proxy := httptest.NewServer(env.Router)
	defer proxy.Close()
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, proxy.URL+"/i/slow.png", nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, err := proxy.Client().Do(req)
	if err != nil {
		t.Fatal(err)
	}
	var first [1]byte
	_, err = io.ReadFull(resp.Body, first[:])
	_ = resp.Body.Close()
	if err != nil || resp.StatusCode != 200 {
		t.Fatalf("first byte: %d %v", resp.StatusCode, err)
	}
	select {
	case <-canceled:
	case <-ctx.Done():
		t.Fatal("client disconnect did not close the origin stream")
	}
	// A premature EOF must not be exposed as a complete cacheable download.
	resp, err = proxy.Client().Get(proxy.URL + "/i/short.png")
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = resp.Body.Close() }()
	if _, err := io.Copy(io.Discard, resp.Body); err == nil {
		t.Fatal("truncated response reported success")
	}
}
