package storage

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/domain"
)

type WebDAVStorage struct {
	endpoint string
	username string
	password string
	url      string
	client   *http.Client
}

func init() {
	Register(string(domain.StrategyTypeWebDAV), func(cfg json.RawMessage) (Storage, error) {
		return NewWebDAVStorage(cfg)
	})
	RegisterValidator(string(domain.StrategyTypeWebDAV), func(cfg json.RawMessage) error {
		var c domain.WebDAVStrategyConfig
		if err := json.Unmarshal(cfg, &c); err != nil {
			return err
		}
		if c.Endpoint == "" || c.Username == "" || c.Password == "" {
			return fmt.Errorf("endpoint, username, and password are required for WebDAV storage")
		}
		return nil
	})
}

func NewWebDAVStorage(cfg json.RawMessage) (*WebDAVStorage, error) {
	var c domain.WebDAVStrategyConfig
	if err := json.Unmarshal(cfg, &c); err != nil {
		return nil, err
	}
	if err := ValidateConfig(string(domain.StrategyTypeWebDAV), cfg); err != nil {
		return nil, err
	}
	return &WebDAVStorage{
		endpoint: strings.TrimRight(c.Endpoint, "/"),
		username: c.Username,
		password: c.Password,
		url:      c.URL,
		client:   &http.Client{Timeout: 30 * time.Second},
	}, nil
}

func (s *WebDAVStorage) Write(ctx context.Context, path string, data []byte, contentType string) error {
	if err := s.ensureDirs(ctx, path); err != nil {
		return err
	}
	req, err := s.newRequest(ctx, http.MethodPut, s.objectURL(path), bytes.NewReader(data))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", contentType)
	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("webdav put failed: %s%s", resp.Status, webdavHintSuffix(http.MethodPut, resp.StatusCode))
	}
	return nil
}

func (s *WebDAVStorage) Read(ctx context.Context, path string) ([]byte, error) {
	return readAndClose(s.Open(ctx, path))
}

func (s *WebDAVStorage) Open(ctx context.Context, path string) (io.ReadCloser, error) {
	req, err := s.newRequest(ctx, http.MethodGet, s.objectURL(path), nil)
	if err != nil {
		return nil, err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_ = resp.Body.Close()
		return nil, fmt.Errorf("webdav get failed: %s%s", resp.Status, webdavHintSuffix(http.MethodGet, resp.StatusCode))
	}
	return resp.Body, nil
}

func (s *WebDAVStorage) CheckObject(ctx context.Context, path string) error {
	req, err := s.newRequest(ctx, http.MethodHead, s.objectURL(path), nil)
	if err != nil {
		return err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	_ = resp.Body.Close()
	if resp.StatusCode == http.StatusMethodNotAllowed || resp.StatusCode == http.StatusNotImplemented {
		// Some DAV servers support GET but not HEAD.
		return checkByOpening(ctx, s, path)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("webdav head failed: %s", resp.Status)
	}
	return nil
}

func (s *WebDAVStorage) Delete(ctx context.Context, path string) error {
	req, err := s.newRequest(ctx, http.MethodDelete, s.objectURL(path), nil)
	if err != nil {
		return err
	}
	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("webdav delete failed: %s%s", resp.Status, webdavHintSuffix(http.MethodDelete, resp.StatusCode))
	}
	return nil
}

func (s *WebDAVStorage) URL(pathname string) string {
	if s.url != "" {
		return joinPublicURL(s.url, pathname)
	}
	return joinPublicURL(s.endpoint, pathname)
}

func (s *WebDAVStorage) HasPublicURL() bool {
	return s.url != ""
}

func (s *WebDAVStorage) HealthCheck(ctx context.Context) HealthResult {
	req, err := s.newRequest(ctx, "PROPFIND", s.endpoint, nil)
	if err != nil {
		return HealthResult{Healthy: false, Error: err.Error()}
	}
	req.Header.Set("Depth", "0")
	resp, err := s.client.Do(req)
	if err != nil {
		return HealthResult{Healthy: false, Error: "propfind failed: " + err.Error()}
	}
	_ = resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return HealthResult{Healthy: false, Error: fmt.Sprintf("propfind failed: %s%s", resp.Status, webdavHintSuffix("PROPFIND", resp.StatusCode))}
	}
	return HealthResult{Healthy: true}
}

func (s *WebDAVStorage) Probe(ctx context.Context) (result HealthResult) {
	if light := s.HealthCheck(ctx); !light.Healthy {
		return light
	}

	probePath := fmt.Sprintf("_picfast/healthcheck/%d.txt", time.Now().UnixNano())
	probeBody := []byte("picfast-healthcheck")
	if err := s.Write(ctx, probePath, probeBody, "text/plain"); err != nil {
		return HealthResult{Healthy: false, Error: "write probe failed: " + err.Error()}
	}
	defer func() {
		delCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := s.Delete(delCtx, probePath); err != nil && result.Healthy {
			msg := "probe cleanup failed: " + err.Error()
			if result.Warning != "" {
				result.Warning += "; " + msg
			} else {
				result.Warning = msg
			}
		}
	}()

	data, err := s.Read(ctx, probePath)
	if err != nil {
		return HealthResult{Healthy: false, Error: "read probe failed: " + err.Error()}
	}
	if !bytes.Equal(data, probeBody) {
		return HealthResult{Healthy: false, Error: "read-back mismatch"}
	}

	result = HealthResult{Healthy: true}
	if s.url != "" {
		pubReq, err := http.NewRequestWithContext(ctx, http.MethodGet, s.URL(probePath), nil)
		if err == nil {
			pubResp, err := s.client.Do(pubReq)
			if err != nil {
				result.Warning = fmt.Sprintf("public URL is not anonymously readable (%s); direct links will fail for visitors", err)
			} else {
				_, _ = io.Copy(io.Discard, pubResp.Body)
				_ = pubResp.Body.Close()
				if pubResp.StatusCode < 200 || pubResp.StatusCode >= 300 {
					result.Warning = fmt.Sprintf("public URL is not anonymously readable (%s); direct links will fail for visitors", pubResp.Status)
				}
			}
		}
	}
	return result
}

func webdavStatusHint(method string, code int) string {
	switch {
	case code == http.StatusUnauthorized || code == http.StatusForbidden:
		return "check the username/password and that the account can write to this path"
	case code == http.StatusNotFound:
		return "the endpoint path does not exist; check the endpoint URL (AList/OpenList need the /dav prefix)"
	case code == http.StatusMethodNotAllowed && (method == "PROPFIND" || method == http.MethodPut || method == http.MethodGet || method == http.MethodDelete):
		return "the endpoint is not a WebDAV folder; point it at the WebDAV root (e.g. .../dav)"
	case code == http.StatusConflict && (method == http.MethodPut || method == "MKCOL"):
		return "a parent folder is missing and could not be created; make sure the endpoint folder exists"
	case code == http.StatusInsufficientStorage:
		return "the WebDAV server is out of space"
	}
	return ""
}

func webdavHintSuffix(method string, code int) string {
	if hint := webdavStatusHint(method, code); hint != "" {
		return " (hint: " + hint + ")"
	}
	return ""
}

func (s *WebDAVStorage) Close() error { return nil }

func (s *WebDAVStorage) ensureDirs(ctx context.Context, objectPath string) error {
	parts := strings.Split(strings.Trim(objectPath, "/"), "/")
	if len(parts) <= 1 {
		return nil
	}
	current := ""
	for _, part := range parts[:len(parts)-1] {
		if part == "" {
			continue
		}
		current = strings.Trim(current+"/"+part, "/")
		req, err := s.newRequest(ctx, "MKCOL", s.objectURL(current), nil)
		if err != nil {
			return err
		}
		resp, err := s.client.Do(req)
		if err != nil {
			return err
		}
		resp.Body.Close()
		if resp.StatusCode == http.StatusCreated || resp.StatusCode == http.StatusOK || resp.StatusCode == http.StatusMethodNotAllowed {
			continue
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			return fmt.Errorf("webdav mkcol failed: %s%s", resp.Status, webdavHintSuffix("MKCOL", resp.StatusCode))
		}
	}
	return nil
}

func (s *WebDAVStorage) objectURL(pathname string) string {
	return joinPublicURL(s.endpoint, pathname)
}

func (s *WebDAVStorage) newRequest(ctx context.Context, method, url string, body io.Reader) (*http.Request, error) {
	req, err := http.NewRequestWithContext(ctx, method, url, body)
	if err != nil {
		return nil, err
	}
	req.SetBasicAuth(s.username, s.password)
	return req, nil
}
