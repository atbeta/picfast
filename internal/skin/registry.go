package skin

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strings"
	"sync"
	"time"
)

const (
	DefaultRegistryURL = "https://themes.picfast.dev/registry.json"
	registryCacheTTL   = 5 * time.Minute
	maxRegistryBytes   = 4 << 20
	maxSkinZipBytes    = 120 << 20
)

var DefaultRegistryHosts = []string{"themes.picfast.dev", "atbeta.github.io"}

type RegistryItem struct {
	ID                string   `json:"id"`
	Name              string   `json:"name"`
	Description       string   `json:"description"`
	Version           string   `json:"version"`
	MinSkinAPI        int      `json:"min_skin_api"`
	MaxSkinAPI        int      `json:"max_skin_api"`
	Routes            []string `json:"routes"`
	Capabilities      []string `json:"capabilities"`
	PreviewURL        string   `json:"preview_url"`
	DownloadURL       string   `json:"download_url"`
	LatestDownloadURL string   `json:"latest_download_url"`
	ManifestURL       string   `json:"manifest_url"`
	DetailURL         string   `json:"detail_url"`
	SourceURL         string   `json:"source_url"`
	SHA256            string   `json:"sha256"`
	Style             string   `json:"style"`
	Tagline           string   `json:"tagline"`
	Featured          bool     `json:"featured"`
	AddedAt           string   `json:"added_at"`
	Tags              []string `json:"tags"`
}

type RegistryDocument struct {
	SchemaVersion int            `json:"schema_version"`
	Skins         []RegistryItem `json:"skins"`
}

type RegistryClient struct {
	baseURL      *url.URL
	allowedHosts map[string]bool
	httpClient   *http.Client

	mu        sync.Mutex
	cached    *RegistryDocument
	fetchedAt time.Time
}

func NewRegistryClient(rawURL string, allowedHosts []string) (*RegistryClient, error) {
	if rawURL == "" {
		rawURL = DefaultRegistryURL
	}
	u, err := url.Parse(rawURL)
	if err != nil {
		return nil, fmt.Errorf("invalid registry URL: %w", err)
	}
	if len(allowedHosts) == 0 {
		allowedHosts = DefaultRegistryHosts
	}
	allowed := make(map[string]bool, len(allowedHosts))
	for _, host := range allowedHosts {
		allowed[strings.ToLower(strings.TrimSpace(host))] = true
	}
	c := &RegistryClient{baseURL: u, allowedHosts: allowed}
	if err := c.validateURL(u); err != nil {
		return nil, err
	}
	c.httpClient = &http.Client{
		Timeout: 20 * time.Second,
		CheckRedirect: func(req *http.Request, via []*http.Request) error {
			if len(via) >= 3 {
				return fmt.Errorf("stopped after 3 redirects")
			}
			return c.validateURL(req.URL)
		},
	}
	return c, nil
}

func (c *RegistryClient) validateURL(u *url.URL) error {
	if u.Scheme != "https" {
		ip := net.ParseIP(u.Hostname())
		if u.Scheme != "http" || ip == nil || !ip.IsLoopback() {
			return fmt.Errorf("registry and skin downloads require https")
		}
	}
	if u.User != nil {
		return fmt.Errorf("registry URL credentials are not allowed")
	}
	host := strings.ToLower(u.Hostname())
	if host == "" {
		return fmt.Errorf("registry URL host is required")
	}
	if !c.allowedHosts[host] {
		return fmt.Errorf("registry host %q is not allowed", host)
	}
	return nil
}

func (c *RegistryClient) SourceURL() string { return c.baseURL.String() }

func (c *RegistryClient) Refresh(ctx context.Context) (*RegistryDocument, bool, error) {
	c.mu.Lock()
	c.fetchedAt = time.Time{}
	c.mu.Unlock()
	return c.Get(ctx)
}

func (c *RegistryClient) Get(ctx context.Context) (*RegistryDocument, bool, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.cached != nil && time.Since(c.fetchedAt) < registryCacheTTL {
		return c.cached, false, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.baseURL.String(), nil)
	if err != nil {
		return nil, false, err
	}
	req.Header.Set("Accept", "application/json")
	resp, err := c.httpClient.Do(req)
	if err != nil {
		if c.cached != nil {
			return c.cached, true, err
		}
		return nil, false, err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		if c.cached != nil {
			return c.cached, true, fmt.Errorf("registry returned HTTP %d", resp.StatusCode)
		}
		return nil, false, fmt.Errorf("registry returned HTTP %d", resp.StatusCode)
	}
	var doc RegistryDocument
	if err := json.NewDecoder(io.LimitReader(resp.Body, maxRegistryBytes)).Decode(&doc); err != nil {
		if c.cached != nil {
			return c.cached, true, err
		}
		return nil, false, err
	}
	if doc.SchemaVersion != 1 {
		return nil, false, fmt.Errorf("unsupported registry schema %d", doc.SchemaVersion)
	}
	for i := range doc.Skins {
		if !IDPattern.MatchString(doc.Skins[i].ID) || doc.Skins[i].ID == DefaultSkinID {
			return nil, false, fmt.Errorf("invalid registry skin id %q", doc.Skins[i].ID)
		}
		for _, field := range []*string{&doc.Skins[i].PreviewURL, &doc.Skins[i].DownloadURL, &doc.Skins[i].LatestDownloadURL, &doc.Skins[i].ManifestURL, &doc.Skins[i].DetailURL} {
			if *field == "" {
				continue
			}
			resolved, err := c.baseURL.Parse(*field)
			if err != nil {
				return nil, false, fmt.Errorf("invalid skin asset URL: %w", err)
			}
			if err := c.validateURL(resolved); err != nil {
				return nil, false, err
			}
			*field = resolved.String()
		}
	}
	c.cached = &doc
	c.fetchedAt = time.Now()
	return c.cached, false, nil
}

func (c *RegistryClient) Download(ctx context.Context, item RegistryItem) (string, error) {
	if !IDPattern.MatchString(item.ID) || item.ID == DefaultSkinID {
		return "", fmt.Errorf("invalid registry skin id %q", item.ID)
	}
	u, err := c.baseURL.Parse(item.DownloadURL)
	if err != nil {
		return "", fmt.Errorf("invalid skin download URL: %w", err)
	}
	if err := c.validateURL(u); err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return "", err
	}
	resp, err := c.httpClient.Do(req)
	if err != nil {
		return "", err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("skin download returned HTTP %d", resp.StatusCode)
	}
	if resp.ContentLength > maxSkinZipBytes {
		return "", fmt.Errorf("skin zip exceeds 120MB limit")
	}
	tmp, err := os.CreateTemp("", "picfast-registry-skin-*.zip")
	if err != nil {
		return "", err
	}
	tmpPath := tmp.Name()
	keep := false
	defer func() {
		_ = tmp.Close()
		if !keep {
			_ = os.Remove(tmpPath)
		}
	}()
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, h), io.LimitReader(resp.Body, maxSkinZipBytes+1))
	if err != nil {
		return "", err
	}
	if n > maxSkinZipBytes {
		return "", fmt.Errorf("skin zip exceeds 120MB limit")
	}
	if got := hex.EncodeToString(h.Sum(nil)); !strings.EqualFold(got, item.SHA256) {
		return "", fmt.Errorf("skin zip SHA256 mismatch: got %s, want %s", got, item.SHA256)
	}
	keep = true
	return tmpPath, nil
}
