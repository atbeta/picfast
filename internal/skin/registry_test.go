package skin_test

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"

	"github.com/atbeta/picfast/internal/skin"
)

func registryTestZip(t *testing.T) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	files := map[string]string{
		"skin.yaml":   "id: pop\nname: Pop\nversion: 1.0.0\nroutes: [home]\npreview: preview.jpg\n",
		"index.html":  "<html><body>pop</body></html>",
		"preview.jpg": "fake-jpeg",
	}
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
	return buf.Bytes()
}

func TestRegistryClientDownloadAndStaleFallback(t *testing.T) {
	zipBytes := registryTestZip(t)
	hash := fmt.Sprintf("%x", sha256.Sum256(zipBytes))
	fail := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/registry.json" {
			if fail {
				w.WriteHeader(http.StatusInternalServerError)
				return
			}
			_ = json.NewEncoder(w).Encode(map[string]any{
				"schema_version": 1,
				"skins": []map[string]any{{
					"id": "pop", "name": "Pop", "version": "1.0.0",
					"min_skin_api": 1, "max_skin_api": 1, "routes": []string{"home"},
					"preview_url": "/skins/pop/preview.jpg", "download_url": "/packages/pop.zip",
					"latest_download_url": "/packages/pop-latest.zip", "manifest_url": "/skins/pop/manifest.json",
					"detail_url": "/skins/pop/", "source_url": "https://example.com/pop", "sha256": hash,
				}},
			})
			return
		}
		if r.URL.Path == "/packages/pop.zip" {
			_, _ = w.Write(zipBytes)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()

	client, err := skin.NewRegistryClient(server.URL+"/registry.json", []string{"127.0.0.1"})
	if err != nil {
		t.Fatal(err)
	}
	doc, stale, err := client.Get(context.Background())
	if err != nil || stale {
		t.Fatalf("initial registry get failed: stale=%v err=%v", stale, err)
	}
	if len(doc.Skins) != 1 || doc.Skins[0].PreviewURL != server.URL+"/skins/pop/preview.jpg" {
		t.Fatalf("relative asset URL not resolved: %+v", doc.Skins[0])
	}
	item := doc.Skins[0]
	zipPath, err := client.Download(context.Background(), item)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = os.Remove(zipPath) }()
	got, err := os.ReadFile(zipPath)
	if err != nil || !bytes.Equal(got, zipBytes) {
		t.Fatalf("downloaded zip mismatch: err=%v", err)
	}

	fail = true
	_, stale, err = client.Refresh(context.Background())
	if err == nil || !stale {
		t.Fatalf("expected stale cache after registry failure: stale=%v err=%v", stale, err)
	}
	item.SHA256 = "bad"
	if _, err := client.Download(context.Background(), item); err == nil {
		t.Fatal("expected SHA256 mismatch")
	}
}

func TestRegistryClientRejectsUnsafeSources(t *testing.T) {
	for _, tc := range []struct{ raw, hosts string }{
		{"http://themes.picfast.dev/registry.json", ""},
		{"https://evil.example.com/registry.json", ""},
		{"https://themes.picfast.dev@evil.example.com/registry.json", ""},
	} {
		if _, err := skin.NewRegistryClient(tc.raw, nil); err == nil {
			t.Fatalf("expected registry source rejection for %s", tc.raw)
		}
	}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"schema_version":1,"skins":[]}`))
	}))
	defer server.Close()
	if _, err := skin.NewRegistryClient(server.URL+"/registry.json", nil); err == nil {
		t.Fatal("expected custom host to require an allowlist")
	}
}
