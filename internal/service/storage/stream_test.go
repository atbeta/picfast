package storage

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/qiniu/go-sdk/v7/storagev2/apis"
	httpclient "github.com/qiniu/go-sdk/v7/storagev2/http_client"
	"github.com/qiniu/go-sdk/v7/storagev2/region"
)

func TestObjectStreamAdapters(t *testing.T) {
	for _, backend := range []string{"s3", "oss", "cos", "webdav"} {
		t.Run(backend, func(t *testing.T) {
			var heads, gets atomic.Int32
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if !strings.HasSuffix(r.URL.Path, "/dir/test.png") {
					http.NotFound(w, r)
					return
				}
				switch r.Method {
				case http.MethodHead:
					heads.Add(1)
				case http.MethodGet:
					gets.Add(1)
					_, _ = io.WriteString(w, "payload")
				default:
					t.Errorf("unexpected %s", r.Method)
				}
			}))
			defer server.Close()
			cfg, err := json.Marshal(map[string]string{
				"endpoint": server.URL, "bucket_url": server.URL, "bucket": "bucket",
				"secret_id": "user", "secret_key": "test", "access_key": "user",
				"username": "user", "password": "test",
			})
			if err != nil {
				t.Fatal(err)
			}
			raw, err := New(backend, cfg)
			if err != nil {
				t.Fatal(err)
			}
			if _, ok := raw.(Opener); !ok {
				t.Fatal("adapter must stream originals")
			}
			store := WithMetrics(backend, raw)
			defer func() { _ = store.Close() }()
			const key = "dir/test.png"
			if err := CheckObject(t.Context(), store, key); err != nil || heads.Load() != 1 || gets.Load() != 0 {
				t.Fatalf("check: %v HEAD=%d GET=%d", err, heads.Load(), gets.Load())
			}
			if err := CheckObject(t.Context(), store, "missing.png"); err == nil {
				t.Fatal("missing object reported present")
			}
			data, err := readAndClose(Open(t.Context(), store, key))
			if err != nil || string(data) != "payload" || gets.Load() != 1 {
				t.Fatalf("Open: %q %v", data, err)
			}
			data, err = store.Read(t.Context(), key)
			if err != nil || string(data) != "payload" || gets.Load() != 2 {
				t.Fatalf("Read: %q %v", data, err)
			}
		})
	}
}

func TestKodoObjectMetadata(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/stat/") {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Reqid", "test")
		_, _ = io.WriteString(w, `{"fsize":42}`)
	}))
	defer server.Close()
	store, err := NewKodoStorage(json.RawMessage(`{"access_key":"test","secret_key":"test","bucket":"bucket","domain":"http://example.invalid","zone":"z0"}`))
	if err != nil {
		t.Fatal(err)
	}
	store.objectAPI = apis.NewStorage(&httpclient.Options{
		Credentials: store.mac, UseInsecureProtocol: true,
		Regions: &region.Region{Rs: region.Endpoints{Preferred: []string{server.Listener.Addr().String()}}},
	})
	if err := CheckObject(t.Context(), WithMetrics("kodo", store), "test.png"); err != nil {
		t.Fatal(err)
	}
}

type legacyReader struct{ Storage }

func (legacyReader) Read(context.Context, string) ([]byte, error) {
	return []byte("legacy"), nil
}

func TestOpenLegacyStorage(t *testing.T) {
	store := WithMetrics("legacy", legacyReader{})
	data, err := readAndClose(Open(t.Context(), store, "test.png"))
	if err != nil || string(data) != "legacy" {
		t.Fatalf("fallback: %q %v", data, err)
	}
}
