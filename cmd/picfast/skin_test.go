package main

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/atbeta/picfast/internal/skin"
)

func TestSkinCommandInitValidatePack(t *testing.T) {
	work := t.TempDir()
	srcDir := filepath.Join(work, "cool-skin")

	var stdout, stderr bytes.Buffer
	if code := runSkinCommand([]string{"init", srcDir}, &stdout, &stderr); code != 0 {
		t.Fatalf("init exit=%d stderr=%s stdout=%s", code, stderr.String(), stdout.String())
	}
	// Flags placed after positional argument must work.
	stdout.Reset()
	if code := runSkinCommand([]string{"validate", srcDir, "--json"}, &stdout, &stderr); code != 0 {
		t.Fatalf("validate --json exit=%d stderr=%s", code, stderr.String())
	}
	var report skin.AuditReport
	if err := json.Unmarshal(stdout.Bytes(), &report); err != nil {
		t.Fatalf("validate --json invalid JSON: %v\n%s", err, stdout.String())
	}
	if !report.OK || report.SkinID != "cool-skin" {
		t.Fatalf("unexpected report: %+v", report)
	}

	zipPath := filepath.Join(work, "cool-skin.zip")
	stdout.Reset()
	if code := runSkinCommand([]string{"pack", srcDir, "-o", zipPath}, &stdout, &stderr); code != 0 {
		t.Fatalf("pack exit=%d stderr=%s", code, stderr.String())
	}
	if info, err := os.Stat(zipPath); err != nil || info.Size() == 0 {
		t.Fatalf("zip not written: %v", err)
	}

	// Init refuses non-empty directory.
	stderr.Reset()
	if code := runSkinCommand([]string{"init", srcDir}, &stdout, &stderr); code != 1 {
		t.Fatalf("expected init into non-empty dir to fail with 1, got %d", code)
	}

	// Validate and pack reject invalid skin (bad route) with exit 1, no zip written.
	badDir := filepath.Join(work, "bad")
	if err := os.MkdirAll(badDir, 0o755); err != nil {
		t.Fatal(err)
	}
	_ = os.WriteFile(filepath.Join(badDir, "skin.yaml"), []byte("id: bad\nroutes: [nope]\n"), 0o644)
	_ = os.WriteFile(filepath.Join(badDir, "index.html"), []byte("<html><head></head><body></body></html>"), 0o644)
	stdout.Reset()
	if code := runSkinCommand([]string{"validate", badDir}, &stdout, &stderr); code != 1 {
		t.Fatalf("expected validate failure exit 1, got %d", code)
	}
	if !strings.Contains(stdout.String(), "FAIL") {
		t.Fatalf("expected human-readable FAIL summary, got %s", stdout.String())
	}
	badZip := filepath.Join(work, "bad.zip")
	if code := runSkinCommand([]string{"pack", badDir, "-o", badZip}, &stdout, &stderr); code != 1 {
		t.Fatalf("expected pack on invalid skin to exit 1, got %d", code)
	}
	if _, err := os.Stat(badZip); !os.IsNotExist(err) {
		t.Fatal("pack must not write zip when validation fails")
	}
}
