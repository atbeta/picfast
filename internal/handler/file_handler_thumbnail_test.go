package handler_test

import (
	"bytes"
	"encoding/json"
	"image"
	"image/png"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/sqlc"
)

// validPNG returns a decodable PNG. The shared pngBytes() fixture has a bad
// zlib checksum that libvips tolerates but the pure-Go decoder rejects, so
// tests exercising decode paths need a well-formed source.
func validPNG(t *testing.T) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, 4, 4))
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatalf("encode png: %v", err)
	}
	return buf.Bytes()
}

// strategyThumbPath returns the on-disk location a local strategy uses for the
// thumbnail object of md5.
func strategyThumbPath(env *testEnv, md5 string) string {
	return filepath.Join(env.Config.Storage.LocalRoot, "_picfast", "thumbnails", md5+".png")
}

func writeStrategyThumbnail(t *testing.T, env *testEnv, md5 string) {
	t.Helper()
	path := strategyThumbPath(env, md5)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("mkdir thumbnail object dir: %v", err)
	}
	if err := os.WriteFile(path, pngBytes(), 0o644); err != nil {
		t.Fatalf("write thumbnail object: %v", err)
	}
}

func TestFileHandlerThumbnailFromStrategyStore(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	const md5 = "44444444444444444444444444444444"
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "thumb-store", "png", int16(domain.PermissionPublic))
	updateImageMD5(t, env, img.ID, md5)
	writeStrategyThumbnail(t, env, md5)

	req := newJSONReq(t, http.MethodGet, "/t/"+md5+".png", nil)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "image/png") {
		t.Fatalf("Content-Type = %q, want image/png", ct)
	}
	if etag := rec.Header().Get("ETag"); etag != `"t-`+md5+`"` {
		t.Fatalf("ETag = %q, want %q", etag, `"t-`+md5+`"`)
	}

	req = newJSONReq(t, http.MethodGet, "/t/"+md5+".png", nil)
	req.Header.Set("If-None-Match", `"t-`+md5+`"`)
	rec = doReq(env.Router, req)
	if rec.Code != http.StatusNotModified {
		t.Fatalf("If-None-Match status = %d, want 304", rec.Code)
	}
}

func TestFileHandlerThumbnailLazyRegen(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	const md5 = "55555555555555555555555555555555"
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "thumb-regen", "png", int16(domain.PermissionPublic))
	updateImageMD5(t, env, img.ID, md5)
	// The default fixture is not decodable by the pure-Go backend; overwrite
	// the stored object with a well-formed PNG so lazy regen exercises decode.
	if err := os.WriteFile(filepath.Join(env.Config.Storage.LocalRoot, img.Name), validPNG(t), 0o644); err != nil {
		t.Fatalf("write source object: %v", err)
	}

	req := newJSONReq(t, http.MethodGet, "/t/"+md5+".png", nil)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "image/png") {
		t.Fatalf("Content-Type = %q, want image/png", ct)
	}
	if _, err := os.Stat(strategyThumbPath(env, md5)); err != nil {
		t.Fatalf("expected regenerated thumbnail object to be written: %v", err)
	}
}

func TestDeleteRemovesStrategyAndLegacyThumbnail(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	const md5 = "66666666666666666666666666666666"
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "thumb-del", "png", int16(domain.PermissionPublic))
	updateImageMD5(t, env, img.ID, md5)
	writeStrategyThumbnail(t, env, md5)
	writeThumbnail(t, env, md5) // legacy on-disk fallback

	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewCollectEmitter())
	if err := deleter.DeleteImage(t.Context(), img.ID); err != nil {
		t.Fatalf("delete image: %v", err)
	}
	if _, err := os.Stat(strategyThumbPath(env, md5)); !os.IsNotExist(err) {
		t.Fatalf("strategy thumbnail should be removed, stat err = %v", err)
	}
	legacyPath := filepath.Join(env.Config.Storage.ThumbnailDir, md5+".png")
	if _, err := os.Stat(legacyPath); !os.IsNotExist(err) {
		t.Fatalf("legacy thumbnail should be removed, stat err = %v", err)
	}
}

func TestDeleteRetainsThumbnailForSameMD5Sibling(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	const md5 = "77777777777777777777777777777777"
	first := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "thumb-dup-a", "png", int16(domain.PermissionPublic))
	second := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "thumb-dup-b", "png", int16(domain.PermissionPublic))
	// Identical content => same md5+sha1, so the object and thumbnail are shared.
	updateImageMD5(t, env, first.ID, md5)
	updateImageMD5(t, env, second.ID, md5)
	writeStrategyThumbnail(t, env, md5)
	writeThumbnail(t, env, md5)

	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewCollectEmitter())
	if err := deleter.DeleteImage(t.Context(), first.ID); err != nil {
		t.Fatalf("delete image: %v", err)
	}
	if _, err := os.Stat(strategyThumbPath(env, md5)); err != nil {
		t.Fatalf("strategy thumbnail should be retained: %v", err)
	}
	legacyPath := filepath.Join(env.Config.Storage.ThumbnailDir, md5+".png")
	if _, err := os.Stat(legacyPath); err != nil {
		t.Fatalf("legacy thumbnail should be retained: %v", err)
	}
}

// TestDeleteRemovesOwnStrategyThumbnailWithCrossStrategySibling covers the
// same-md5-in-another-strategy case: deleting A must remove A's strategy
// thumbnail object (B never reads it), while B's own strategy thumbnail and
// the legacy file stay.
func TestDeleteRemovesOwnStrategyThumbnailWithCrossStrategySibling(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy1 := seedStrategyForEnv(t, env, group.ID)

	// Second local strategy rooted in its own temp dir.
	root2 := t.TempDir()
	configs2, _ := json.Marshal(domain.LocalStrategyConfig{Root: root2, URL: "/i"})
	strategy2, err := env.DB.CreateStrategy(t.Context(), sqlc.CreateStrategyParams{
		Name:         "Test Local 2",
		StrategyType: "local",
		Configs:      configs2,
	})
	if err != nil {
		t.Fatalf("create second strategy: %v", err)
	}

	const md5 = "88888888888888888888888888888888"
	imgA := createTestImage(t, env, owner.ID, group.ID, strategy1.ID, "xstrat-a", "png", int16(domain.PermissionPublic))
	imgB := createTestImage(t, env, owner.ID, group.ID, strategy2.ID, "xstrat-b", "png", int16(domain.PermissionPublic))
	// Same content => same md5+sha1, but different strategies, so each is the
	// only image of its kind in its own strategy.
	updateImageMD5(t, env, imgA.ID, md5)
	updateImageMD5(t, env, imgB.ID, md5)

	writeStrategyThumbnail(t, env, md5) // S1
	s2Thumb := filepath.Join(root2, "_picfast", "thumbnails", md5+".png")
	if err := os.MkdirAll(filepath.Dir(s2Thumb), 0o755); err != nil {
		t.Fatalf("mkdir s2 thumbnail dir: %v", err)
	}
	if err := os.WriteFile(s2Thumb, pngBytes(), 0o644); err != nil {
		t.Fatalf("write s2 thumbnail: %v", err)
	}
	writeThumbnail(t, env, md5) // legacy on-disk fallback

	deleter := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewCollectEmitter())
	if err := deleter.DeleteImage(t.Context(), imgA.ID); err != nil {
		t.Fatalf("delete image: %v", err)
	}
	if _, err := os.Stat(strategyThumbPath(env, md5)); !os.IsNotExist(err) {
		t.Fatalf("S1 thumbnail should be removed, stat err = %v", err)
	}
	if _, err := os.Stat(s2Thumb); err != nil {
		t.Fatalf("S2 thumbnail should be retained: %v", err)
	}
	legacyPath := filepath.Join(env.Config.Storage.ThumbnailDir, md5+".png")
	if _, err := os.Stat(legacyPath); err != nil {
		t.Fatalf("legacy thumbnail should be retained: %v", err)
	}
}

func TestDeleteRollbackKeepsObjectsAndConcurrentRetryCountsOnce(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "delete-retry", "png", 1)
	writeStrategyThumbnail(t, env, img.Md5)
	emitter := events.NewCollectEmitter()
	svc := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, emitter)
	ctx := t.Context()
	if _, err := env.Pool.Exec(ctx, "UPDATE users SET image_num=2 WHERE id=$1", owner.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := env.Pool.Exec(ctx, "ALTER TABLE users ADD CONSTRAINT reject_decrement CHECK (image_num <> 1)"); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteImage(ctx, img.ID); err == nil {
		t.Fatal("expected count failure")
	}
	if _, err := env.DB.GetImageByID(ctx, img.ID); err != nil {
		t.Fatal(err)
	}
	paths := []string{filepath.Join(env.Config.Storage.LocalRoot, img.Name), strategyThumbPath(env, img.Md5)}
	for _, path := range paths {
		if _, err := os.Stat(path); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := env.Pool.Exec(ctx, "ALTER TABLE users DROP CONSTRAINT reject_decrement"); err != nil {
		t.Fatal(err)
	}
	results := make(chan error, 2)
	for range 2 {
		go func() { results <- svc.DeleteImage(ctx, img.ID) }()
	}
	for range 2 {
		if err := <-results; err != nil {
			t.Fatal(err)
		}
	}
	u, err := env.DB.GetUserByID(ctx, owner.ID)
	if err != nil || u.ImageNum != 1 || len(emitter.Events) != 1 {
		t.Fatalf("count=%d events=%d err=%v", u.ImageNum, len(emitter.Events), err)
	}
	for _, path := range paths {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			t.Fatalf("expected %s removed, got %v", path, err)
		}
	}
}

func TestDeleteKeepsSharedOriginalUntilLastReference(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)
	first := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "shared-a", "png", 1)
	second := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "shared-b", "png", 1)
	ctx := t.Context()
	if _, err := env.Pool.Exec(ctx, "UPDATE images SET name=$1 WHERE id=$2", first.Name, second.ID); err != nil {
		t.Fatal(err)
	}
	svc := service.NewDeleteService(env.DB, env.Pool, env.Config.Storage.ThumbnailDir, events.NewCollectEmitter())
	path := filepath.Join(env.Config.Storage.LocalRoot, first.Name)
	if err := svc.DeleteImage(ctx, first.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal(err)
	}
	if err := svc.DeleteImage(ctx, second.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("expected last original removed, got %v", err)
	}
}
