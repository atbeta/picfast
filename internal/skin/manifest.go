package skin

import (
	"archive/zip"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"go.yaml.in/yaml/v3"
)

const (
	CurrentAPIVersion = 1
	DefaultSkinID     = "default"
	maxManifestBytes  = 64 << 10
	maxZipEntries     = 500
	maxZipTotalBytes  = 100 << 20
	maxZipSingleBytes = 50 << 20
)

var IDPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,63}$`)

var ValidRoutes = map[string]bool{
	"home":    true,
	"gallery": true,
	"upload":  true,
	"albums":  true,
	"tags":    true,
	"image":   true,
}

type Manifest struct {
	ID          string   `yaml:"id" json:"id"`
	Name        string   `yaml:"name" json:"name"`
	Description string   `yaml:"description" json:"description"`
	Version     string   `yaml:"version" json:"version"`
	Author      string   `yaml:"author" json:"author"`
	Homepage    string   `yaml:"homepage" json:"homepage"`
	MinSkinAPI  int      `yaml:"min_skin_api" json:"min_skin_api"`
	MaxSkinAPI  int      `yaml:"max_skin_api" json:"max_skin_api"`
	Entry       string   `yaml:"entry" json:"entry"`
	Routes      []string `yaml:"routes" json:"routes"`
	Preview     string   `yaml:"preview" json:"preview"`
	Builtin     bool     `yaml:"-" json:"builtin"`
	Dir         string   `yaml:"-" json:"-"`
}

func (m *Manifest) Normalize() {
	if m.Entry == "" {
		m.Entry = "index.html"
	}
	if m.MinSkinAPI == 0 {
		m.MinSkinAPI = 1
	}
	if m.MaxSkinAPI == 0 {
		if m.MinSkinAPI > CurrentAPIVersion {
			m.MaxSkinAPI = m.MinSkinAPI
		} else {
			m.MaxSkinAPI = CurrentAPIVersion
		}
	}
	if m.Name == "" {
		m.Name = m.ID
	}
}

func (m *Manifest) Validate() error {
	m.Normalize()
	if !IDPattern.MatchString(m.ID) {
		return fmt.Errorf("invalid skin id %q", m.ID)
	}
	if strings.TrimSpace(m.Entry) == "" || filepath.Base(m.Entry) != m.Entry || strings.HasPrefix(m.Entry, ".") || !strings.HasSuffix(m.Entry, ".html") {
		return fmt.Errorf("invalid skin entry %q", m.Entry)
	}
	if m.Preview != "" {
		if filepath.Base(m.Preview) != m.Preview || strings.HasPrefix(m.Preview, ".") {
			return fmt.Errorf("invalid skin preview %q", m.Preview)
		}
	}
	if m.MinSkinAPI < 1 || m.MaxSkinAPI < m.MinSkinAPI {
		return fmt.Errorf("invalid skin api range %d..%d", m.MinSkinAPI, m.MaxSkinAPI)
	}
	if len(m.Routes) == 0 {
		return fmt.Errorf("skin must declare at least one route")
	}
	seen := map[string]bool{}
	clean := make([]string, 0, len(m.Routes))
	for _, r := range m.Routes {
		if !ValidRoutes[r] {
			return fmt.Errorf("unknown skin route %q", r)
		}
		if !seen[r] {
			seen[r] = true
			clean = append(clean, r)
		}
	}
	m.Routes = clean
	return nil
}

func (m *Manifest) SupportsRoute(route string) bool {
	for _, r := range m.Routes {
		if r == route {
			return true
		}
	}
	return false
}

func (m *Manifest) Compatible() (bool, string) {
	if CurrentAPIVersion < m.MinSkinAPI || CurrentAPIVersion > m.MaxSkinAPI {
		return false, fmt.Sprintf("skin requires skin API %d..%d, server provides %d", m.MinSkinAPI, m.MaxSkinAPI, CurrentAPIVersion)
	}
	return true, ""
}

func LoadDir(dir string) (*Manifest, error) {
	manifestPath := filepath.Join(dir, "skin.yaml")
	info, err := os.Lstat(manifestPath)
	if err != nil {
		return nil, fmt.Errorf("skin.yaml not found: %w", err)
	}
	if !info.Mode().IsRegular() || info.Size() > maxManifestBytes {
		return nil, fmt.Errorf("invalid skin.yaml file")
	}
	raw, err := os.ReadFile(manifestPath)
	if err != nil {
		return nil, err
	}
	var m Manifest
	if err := yaml.Unmarshal(raw, &m); err != nil {
		return nil, fmt.Errorf("invalid skin.yaml: %w", err)
	}
	if err := m.Validate(); err != nil {
		return nil, err
	}

	entryInfo, err := os.Lstat(filepath.Join(dir, m.Entry))
	if err != nil || !entryInfo.Mode().IsRegular() {
		return nil, fmt.Errorf("skin entry %q missing or not a regular file", m.Entry)
	}

	absDir, err := filepath.Abs(dir)
	if err != nil {
		return nil, err
	}
	m.Dir = absDir
	return &m, nil
}

func ListExternalDir(skinsDir string) map[string]*Manifest {
	out := map[string]*Manifest{}
	entries, err := os.ReadDir(skinsDir)
	if err != nil {
		return out
	}
	for _, e := range entries {
		if !e.IsDir() || e.Type()&fs.ModeSymlink != 0 || !IDPattern.MatchString(e.Name()) || e.Name() == DefaultSkinID {
			continue
		}
		if m, err := LoadDir(filepath.Join(skinsDir, e.Name())); err == nil {
			out[m.ID] = m
		}
	}
	return out
}

// InspectZipManifest reads skin.yaml from a zip archive without extracting files.
func InspectZipManifest(zipPath string) (*Manifest, error) {
	zr, err := zip.OpenReader(zipPath)
	if err != nil {
		return nil, err
	}
	defer zr.Close()

	var candidate *zip.File
	for _, f := range zr.File {
		clean, err := cleanZipEntryName(f.Name)
		if err != nil || !f.Mode().IsRegular() {
			continue
		}
		norm := filepath.ToSlash(clean)
		if norm == "skin.yaml" {
			candidate = f
			break
		}
		parts := strings.Split(norm, "/")
		if len(parts) == 2 && parts[1] == "skin.yaml" {
			if candidate != nil {
				return nil, fmt.Errorf("multiple skin.yaml candidates in zip")
			}
			candidate = f
		}
	}
	if candidate == nil {
		return nil, fmt.Errorf("skin.yaml not found in zip")
	}
	if candidate.UncompressedSize64 > maxManifestBytes {
		return nil, fmt.Errorf("skin.yaml too large")
	}
	rc, err := candidate.Open()
	if err != nil {
		return nil, err
	}
	defer rc.Close()
	raw, err := io.ReadAll(io.LimitReader(rc, maxManifestBytes+1))
	if err != nil || len(raw) > maxManifestBytes {
		return nil, fmt.Errorf("failed to read skin.yaml")
	}
	var m Manifest
	if err := yaml.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	if err := m.Validate(); err != nil {
		return nil, err
	}
	return &m, nil
}

func cleanZipEntryName(name string) (string, error) {
	if name == "" || strings.Contains(name, "\\") || strings.HasPrefix(name, "/") {
		return "", fmt.Errorf("invalid zip entry path %q", name)
	}
	clean := filepath.Clean(filepath.FromSlash(name))
	if clean == "." || clean == ".." || strings.HasPrefix(clean, ".."+string(filepath.Separator)) || filepath.IsAbs(clean) {
		return "", fmt.Errorf("zip entry escapes root: %q", name)
	}
	for _, part := range strings.Split(clean, string(filepath.Separator)) {
		if strings.HasPrefix(part, ".") {
			return "", fmt.Errorf("dotfiles are not allowed in skin zips: %q", name)
		}
	}
	return clean, nil
}

// InstallZip safely extracts an uploaded skin zip into a temp dir inside skinsDir,
// validates its manifest, and atomically swaps it into <skinsDir>/<id>.
// It refuses to touch the built-in default skin (which lives outside skinsDir anyway).
func InstallZip(zipPath, skinsDir string) (*Manifest, error) {
	zr, err := zip.OpenReader(zipPath)
	if err != nil {
		return nil, fmt.Errorf("invalid zip archive: %w", err)
	}
	defer zr.Close()

	if len(zr.File) == 0 || len(zr.File) > maxZipEntries {
		return nil, fmt.Errorf("zip entry count out of range: %d", len(zr.File))
	}
	if err := os.MkdirAll(skinsDir, 0o755); err != nil {
		return nil, err
	}

	tmpDir, err := os.MkdirTemp(skinsDir, ".install-*")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(tmpDir)

	var totalUncompressed uint64
	for _, f := range zr.File {
		clean, err := cleanZipEntryName(f.Name)
		if err != nil {
			return nil, err
		}
		mode := f.FileInfo().Mode()
		if mode&os.ModeSymlink != 0 || (!mode.IsRegular() && !mode.IsDir()) {
			return nil, fmt.Errorf("non-regular file in zip is not allowed: %q", f.Name)
		}
		if f.UncompressedSize64 > maxZipSingleBytes {
			return nil, fmt.Errorf("zip entry too large: %q", f.Name)
		}
		totalUncompressed += f.UncompressedSize64
		if totalUncompressed > maxZipTotalBytes {
			return nil, fmt.Errorf("zip uncompressed size exceeds limit")
		}

		target := filepath.Join(tmpDir, clean)
		if mode.IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return nil, err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return nil, err
		}
		rc, err := f.Open()
		if err != nil {
			return nil, err
		}
		w, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o644)
		if err != nil {
			rc.Close()
			return nil, err
		}
		n, copyErr := io.CopyN(w, rc, int64(f.UncompressedSize64)+1)
		rc.Close()
		closeErr := w.Close()
		if copyErr != nil && copyErr != io.EOF {
			return nil, copyErr
		}
		if closeErr != nil {
			return nil, closeErr
		}
		if n != int64(f.UncompressedSize64) {
			return nil, fmt.Errorf("zip entry size mismatch: %q", f.Name)
		}
	}

	sourceDir := tmpDir
	if _, err := os.Stat(filepath.Join(sourceDir, "skin.yaml")); err != nil {
		entries, err := os.ReadDir(tmpDir)
		if err != nil {
			return nil, err
		}
		subdirs := make([]string, 0, len(entries))
		for _, e := range entries {
			if e.IsDir() {
				subdirs = append(subdirs, e.Name())
			}
		}
		if len(subdirs) != 1 {
			return nil, fmt.Errorf("skin.yaml not found at zip root")
		}
		sourceDir = filepath.Join(tmpDir, subdirs[0])
	}

	m, err := LoadDir(sourceDir)
	if err != nil {
		return nil, err
	}
	if m.ID == DefaultSkinID {
		return nil, fmt.Errorf("cannot overwrite the built-in default skin")
	}

	dest := filepath.Join(skinsDir, m.ID)
	backup := filepath.Join(skinsDir, fmt.Sprintf(".backup-%s-%d", m.ID, time.Now().UnixNano()))
	hadOld := false
	if _, err := os.Stat(dest); err == nil {
		if err := os.Rename(dest, backup); err != nil {
			return nil, err
		}
		hadOld = true
	}
	if err := os.Rename(sourceDir, dest); err != nil {
		if hadOld {
			_ = os.Rename(backup, dest)
		}
		return nil, err
	}
	if hadOld {
		_ = os.RemoveAll(backup)
	}
	return LoadDir(dest)
}
