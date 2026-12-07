package handler_test

import (
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgtype"
)

const testSVG = `<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10">` +
	`<script>fetch('/api/v1/users/me',{method:'PUT',body:JSON.stringify({password:'pwned12345'})})</script>` +
	`</svg>`

func seedSVGImage(t *testing.T, env *testEnv, userID, groupID, strategyID int64, key string) sqlc.Image {
	t.Helper()
	img, err := env.DB.CreateImage(t.Context(), sqlc.CreateImageParams{
		UserID:     domain.PgInt8(userID),
		AlbumID:    pgtype.Int8{},
		GroupID:    domain.PgInt8(groupID),
		StrategyID: domain.PgInt8(strategyID),
		Key:        key,
		Path:       ".",
		Name:       key + ".svg",
		OriginName: key + ".svg",
		SizeBytes:  int64(len(testSVG)),
		Mimetype:   "image/svg+xml",
		Extension:  "svg",
		Md5:        "cccccccccccccccccccccccccccccccc",
		Sha1:       "dddddddddddddddddddddddddddddddddddddddd",
		Width:      10,
		Height:     10,
		Permission: int16(domain.PermissionPublic),
		UploadedIp: "127.0.0.1",
		ExpiresAt:  pgtype.Timestamptz{},
	})
	if err != nil {
		t.Fatalf("create svg image: %v", err)
	}

	fullPath := filepath.Join(env.Config.Storage.LocalRoot, img.Name)
	if err := os.MkdirAll(filepath.Dir(fullPath), 0o755); err != nil {
		t.Fatalf("mkdir storage dir: %v", err)
	}
	if err := os.WriteFile(fullPath, []byte(testSVG), 0o644); err != nil {
		t.Fatalf("write svg file: %v", err)
	}
	return img
}

// An SVG served from the app origin runs script against the console, because
// /i/ and the console are same-origin. The response must be sandboxed so no
// script can execute, while still rendering normally for existing links.
func TestFileHandlerSandboxesSVG(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)

	img := seedSVGImage(t, env, owner.ID, group.ID, strategy.ID, "xss-svg")

	rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/i/"+img.Key+".svg", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	// No allow-scripts: script, inline handlers and external script are all
	// blocked. allow-same-origin keeps resource loading working.
	if got := rec.Header().Get("Content-Security-Policy"); got != "sandbox allow-same-origin" {
		t.Errorf("Content-Security-Policy = %q, want sandbox allow-same-origin", got)
	}
	if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
		t.Errorf("X-Content-Type-Options = %q, want nosniff", got)
	}

	// Existing <iframe>/<object>/direct links must keep rendering, so the
	// response must not be turned into a download.
	if got := rec.Header().Get("Content-Disposition"); got != "" {
		t.Errorf("Content-Disposition = %q, want it unset so SVG still renders", got)
	}
	if got := rec.Header().Get("Content-Type"); got != "image/svg+xml" {
		t.Errorf("Content-Type = %q, want image/svg+xml", got)
	}
	if body := rec.Body.String(); !strings.Contains(body, "<svg") {
		t.Errorf("body should still be the SVG document, got: %s", body)
	}
}

// Raster formats are passive and must be left alone entirely.
func TestFileHandlerServesPNGInline(t *testing.T) {
	env := newTestEnv(t)
	group, _, owner := env.seedSetup(t)
	strategy := seedStrategyForEnv(t, env, group.ID)

	img := createTestImage(t, env, owner.ID, group.ID, strategy.ID, "plain-png", "png", int16(domain.PermissionPublic))

	rec := doReq(env.Router, newJSONReq(t, http.MethodGet, "/i/"+img.Key+".png", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	if got := rec.Header().Get("Content-Disposition"); got != "" {
		t.Errorf("Content-Disposition = %q, want it unset for png", got)
	}
	if got := rec.Header().Get("Content-Security-Policy"); strings.Contains(got, "sandbox") {
		t.Errorf("Content-Security-Policy = %q, want the global policy without sandbox for png", got)
	}
}
