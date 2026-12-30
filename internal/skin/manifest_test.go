package skin

import (
	"archive/zip"
	"bytes"
	"os"
	"path/filepath"
	"testing"
)

func TestManifestValidate(t *testing.T) {
	m := &Manifest{ID: "stained", Routes: []string{"home", "home", "image"}}
	if err := m.Validate(); err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if m.Entry != "index.html" || m.MinSkinAPI != 1 || m.MaxSkinAPI != CurrentAPIVersion {
		t.Fatalf("defaults not applied: %+v", m)
	}
	if !m.SupportsRoute("image") || m.SupportsRoute("login") {
		t.Fatalf("SupportsRoute mismatch")
	}

	future := &Manifest{ID: "future", MinSkinAPI: 99, Routes: []string{"home"}}
	if err := future.Validate(); err != nil {
		t.Fatalf("future skin manifest should be valid: %v", err)
	}
	if ok, _ := future.Compatible(); ok {
		t.Fatalf("future skin should be reported incompatible")
	}

	bad := []*Manifest{
		{ID: "../evil", Routes: []string{"home"}},
		{ID: "Default", Routes: []string{"home"}},
		{ID: "ok", Entry: "../index.html", Routes: []string{"home"}},
		{ID: "ok", Entry: "evil.txt", Routes: []string{"home"}},
		{ID: "ok", Routes: []string{"settings"}},
		{ID: "ok", Routes: []string{}},
		{ID: "ok", MinSkinAPI: 3, MaxSkinAPI: 2, Routes: []string{"home"}},
	}
	for _, m := range bad {
		if err := m.Validate(); err == nil {
			t.Fatalf("expected validation error for %+v", m)
		}
	}
}

func buildZip(t *testing.T, files map[string]string) string {
	t.Helper()
	buf := &bytes.Buffer{}
	zw := zip.NewWriter(buf)
	for name, content := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write([]byte(content)); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "skin.zip")
	if err := os.WriteFile(path, buf.Bytes(), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestInstallZipRoundTripAndNestedRoot(t *testing.T) {
	zipPath := buildZip(t, map[string]string{
		"my-skin/skin.yaml":  "id: stained\nname: Stained\nroutes: [home, gallery]\n",
		"my-skin/index.html": "<!doctype html><html><head></head><body>ok</body></html>",
	})
	skinsDir := t.TempDir()
	m, err := InstallZip(zipPath, skinsDir)
	if err != nil {
		t.Fatalf("InstallZip failed: %v", err)
	}
	if m.ID != "stained" || m.Dir != filepath.Join(skinsDir, "stained") {
		t.Fatalf("unexpected manifest dir: %+v", m)
	}

	// Reinstall over existing directory works.
	if _, err := InstallZip(zipPath, skinsDir); err != nil {
		t.Fatalf("reinstall failed: %v", err)
	}
	listed := ListExternalDir(skinsDir)
	if len(listed) != 1 || listed["stained"].Name != "Stained" {
		t.Fatalf("ListExternalDir = %+v", listed)
	}
}

func TestInstallZipRejectsUnsafeArchives(t *testing.T) {
	cases := []map[string]string{
		{"../evil.txt": "x", "skin.yaml": "id: a\nroutes: [home]\n"},
		{"/abs.txt": "x", "skin.yaml": "id: a\nroutes: [home]\n"},
		{".hidden": "x", "skin.yaml": "id: a\nroutes: [home]\n"},
		{"index.html": "<html></html>", "skin.yaml": "id: default\nroutes: [home]\n"},
		{"index.html": "<html></html>", "skin.yaml": "id: BadID\nroutes: [home]\n"},
	}
	for i, files := range cases {
		zipPath := buildZip(t, files)
		skinsDir := t.TempDir()
		if _, err := InstallZip(zipPath, skinsDir); err == nil {
			t.Fatalf("case %d: expected error, got success", i)
		}
	}
}

func TestRestoreMissingZipRejectsInvalidPackages(t *testing.T) {
	for _, manifest := range []string{"id: other", "id: pixel\nmin_skin_api: 99"} {
		zipPath := buildZip(t, map[string]string{
			"skin.yaml":  manifest + "\nroutes: [home]\n",
			"index.html": "<html></html>",
		})
		dir := t.TempDir()
		if _, err := RestoreMissingZip(zipPath, dir, "pixel"); err == nil {
			t.Fatalf("unexpectedly restored %q", manifest)
		}
		if files, err := os.ReadDir(dir); err != nil || len(files) != 0 {
			t.Fatalf("unexpected installation: %v, %v", files, err)
		}
	}
}
