package storage

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
)

type fakeWebDAVServer struct {
	mu          sync.Mutex
	files       map[string][]byte
	collections map[string]bool
	puts        int

	user           string
	pass           string
	propfindStatus int
	brokenMKCOL    bool
	deleteStatus   int
}

func newFakeWebDAVServer() *fakeWebDAVServer {
	return &fakeWebDAVServer{
		files:       map[string][]byte{},
		collections: map[string]bool{},
	}
}

func parentCollection(path string) string {
	idx := strings.LastIndex(path, "/")
	if idx < 0 {
		return ""
	}
	return path[:idx]
}

func (f *fakeWebDAVServer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if f.user != "" {
		u, p, ok := r.BasicAuth()
		if !ok || u != f.user || p != f.pass {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
	}
	path := strings.Trim(r.URL.Path, "/")

	f.mu.Lock()
	defer f.mu.Unlock()

	switch r.Method {
	case "PROPFIND":
		if f.propfindStatus != 0 {
			w.WriteHeader(f.propfindStatus)
			return
		}
		if path == "" || f.collections[path] {
			w.WriteHeader(http.StatusMultiStatus)
			return
		}
		w.WriteHeader(http.StatusNotFound)
	case "MKCOL":
		if f.collections[path] {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		if !f.brokenMKCOL {
			if parent := parentCollection(path); parent != "" && !f.collections[parent] {
				w.WriteHeader(http.StatusConflict)
				return
			}
			f.collections[path] = true
		}
		w.WriteHeader(http.StatusCreated)
	case http.MethodPut:
		if parent := parentCollection(path); parent != "" && !f.collections[parent] {
			w.WriteHeader(http.StatusConflict)
			return
		}
		body, err := io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusInternalServerError)
			return
		}
		f.files[path] = body
		f.puts++
		w.WriteHeader(http.StatusCreated)
	case http.MethodGet:
		data, ok := f.files[path]
		if !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		_, _ = w.Write(data)
	case http.MethodDelete:
		if f.deleteStatus != 0 {
			w.WriteHeader(f.deleteStatus)
			return
		}
		if _, ok := f.files[path]; !ok {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		delete(f.files, path)
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func (f *fakeWebDAVServer) hasObjects() bool {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.files) > 0
}

func (f *fakeWebDAVServer) putCount() int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return f.puts
}

func newTestWebDAVStorage(serverURL, user, pass, publicURL string) *WebDAVStorage {
	return &WebDAVStorage{
		endpoint: serverURL,
		username: user,
		password: pass,
		url:      publicURL,
		client:   &http.Client{},
	}
}

func TestWebDAVProbeHealthy(t *testing.T) {
	fake := newFakeWebDAVServer()
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	result := s.Probe(context.Background())
	if !result.Healthy {
		t.Fatalf("healthy = false, want true: %s", result.Error)
	}
	if result.Warning != "" {
		t.Errorf("warning = %q, want empty", result.Warning)
	}
	if fake.hasObjects() {
		t.Error("probe object still present after health check, want deleted")
	}
}

func TestWebDAVHealthCheckWrongCredentials(t *testing.T) {
	fake := newFakeWebDAVServer()
	fake.user = "alice"
	fake.pass = "secret"
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "alice", "wrong", "")
	result := s.Probe(context.Background())
	if result.Healthy {
		t.Fatal("healthy = true, want false")
	}
	if !strings.Contains(result.Error, "check the username/password") {
		t.Errorf("error = %q, want credentials hint", result.Error)
	}
}

func TestWebDAVHealthCheckPropfindNotDAV(t *testing.T) {
	fake := newFakeWebDAVServer()
	fake.propfindStatus = http.StatusMethodNotAllowed
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	result := s.Probe(context.Background())
	if result.Healthy {
		t.Fatal("healthy = true, want false")
	}
	if !strings.Contains(result.Error, "not a WebDAV folder") {
		t.Errorf("error = %q, want not-a-WebDAV-folder hint", result.Error)
	}
}

func TestWebDAVProbePutConflict(t *testing.T) {
	fake := newFakeWebDAVServer()
	fake.brokenMKCOL = true
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	result := s.Probe(context.Background())
	if result.Healthy {
		t.Fatal("healthy = true, want false")
	}
	if !strings.Contains(result.Error, "parent folder") {
		t.Errorf("error = %q, want parent-folder hint", result.Error)
	}
}

func TestWebDAVProbePublicURLWarning(t *testing.T) {
	fake := newFakeWebDAVServer()
	fake.user = "alice"
	fake.pass = "secret"
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "alice", "secret", srv.URL)
	result := s.Probe(context.Background())
	if !result.Healthy {
		t.Fatalf("healthy = false, want true: %s", result.Error)
	}
	if !strings.Contains(result.Warning, "public URL is not anonymously readable") {
		t.Errorf("warning = %q, want public URL warning", result.Warning)
	}
	if !strings.Contains(result.Warning, "401") {
		t.Errorf("warning = %q, want status 401 mentioned", result.Warning)
	}
}

func TestWebDAVProbeDeleteFailsWarning(t *testing.T) {
	fake := newFakeWebDAVServer()
	fake.deleteStatus = http.StatusInternalServerError
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	result := s.Probe(context.Background())
	if !result.Healthy {
		t.Fatalf("healthy = false, want true: %s", result.Error)
	}
	if !strings.Contains(result.Warning, "probe cleanup failed") {
		t.Errorf("warning = %q, want probe cleanup warning", result.Warning)
	}
}

func TestWebDAVHealthCheckDoesNotWrite(t *testing.T) {
	fake := newFakeWebDAVServer()
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	result := s.HealthCheck(context.Background())
	if !result.Healthy {
		t.Fatalf("healthy = false, want true: %s", result.Error)
	}
	if got := fake.putCount(); got != 0 {
		t.Errorf("PUT count = %d, want 0 (HealthCheck must stay read-only)", got)
	}
}

func TestProbeReachesThroughWithMetrics(t *testing.T) {
	fake := newFakeWebDAVServer()
	srv := httptest.NewServer(fake)
	defer srv.Close()

	s := newTestWebDAVStorage(srv.URL, "", "", "")
	wrapped := WithMetrics("webdav", s)
	result := Probe(context.Background(), wrapped)
	if !result.Healthy {
		t.Fatalf("healthy = false, want true: %s", result.Error)
	}
	if got := fake.putCount(); got == 0 {
		t.Error("PUT count = 0, want probe write observed through WithMetrics wrapper")
	}
}

func TestWebdavStatusHint(t *testing.T) {
	tests := []struct {
		method string
		code   int
		want   string
	}{
		{"PROPFIND", http.StatusUnauthorized, "check the username/password and that the account can write to this path"},
		{"PROPFIND", http.StatusForbidden, "check the username/password and that the account can write to this path"},
		{"PUT", http.StatusNotFound, "the endpoint path does not exist; check the endpoint URL (AList/OpenList need the /dav prefix)"},
		{"PROPFIND", http.StatusMethodNotAllowed, "the endpoint is not a WebDAV folder; point it at the WebDAV root (e.g. .../dav)"},
		{"PUT", http.StatusMethodNotAllowed, "the endpoint is not a WebDAV folder; point it at the WebDAV root (e.g. .../dav)"},
		{"GET", http.StatusMethodNotAllowed, "the endpoint is not a WebDAV folder; point it at the WebDAV root (e.g. .../dav)"},
		{"DELETE", http.StatusMethodNotAllowed, "the endpoint is not a WebDAV folder; point it at the WebDAV root (e.g. .../dav)"},
		{"MKCOL", http.StatusMethodNotAllowed, ""},
		{"PUT", http.StatusConflict, "a parent folder is missing and could not be created; make sure the endpoint folder exists"},
		{"MKCOL", http.StatusConflict, "a parent folder is missing and could not be created; make sure the endpoint folder exists"},
		{"GET", http.StatusConflict, ""},
		{"PUT", http.StatusInsufficientStorage, "the WebDAV server is out of space"},
		{"PUT", http.StatusInternalServerError, ""},
	}
	for _, tt := range tests {
		if got := webdavStatusHint(tt.method, tt.code); got != tt.want {
			t.Errorf("webdavStatusHint(%q, %d) = %q, want %q", tt.method, tt.code, got, tt.want)
		}
	}
}
