package skin

import (
	"archive/zip"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

var zipEpoch = time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)

type packEntry struct {
	name string
	path string
}

// PackDir writes a deterministic zip archive rooted at dir (skin.yaml at zip
// root) to w. Dotfiles and dot-directories (.DS_Store, .git, ...) are skipped so
// the resulting archive passes the server's zip install rules.
func PackDir(dir string, w io.Writer) error {
	var entries []packEntry
	err := filepath.WalkDir(dir, func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		rel, err := filepath.Rel(dir, path)
		if err != nil || rel == "." {
			return err
		}
		if hasDotSegment(rel) {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		if d.Type()&fs.ModeSymlink != 0 {
			return fmt.Errorf("refusing to pack symlink %s", rel)
		}
		if d.IsDir() {
			return nil
		}
		if !d.Type().IsRegular() {
			return fmt.Errorf("refusing to pack non-regular file %s", rel)
		}
		entries = append(entries, packEntry{name: filepath.ToSlash(rel), path: path})
		return nil
	})
	if err != nil {
		return err
	}
	if len(entries) == 0 {
		return fmt.Errorf("skin directory %s is empty", dir)
	}
	sort.Slice(entries, func(i, j int) bool { return entries[i].name < entries[j].name })

	zw := zip.NewWriter(w)
	modTime := zipEpoch
	for _, e := range entries {
		info, err := os.Stat(e.path)
		if err != nil {
			return err
		}
		hdr := &zip.FileHeader{
			Name:               e.name,
			Method:             zip.Deflate,
			UncompressedSize64: uint64(info.Size()),
		}
		hdr.SetModTime(modTime)
		hdr.SetMode(0o644)
		fw, err := zw.CreateHeader(hdr)
		if err != nil {
			return err
		}
		f, err := os.Open(e.path)
		if err != nil {
			return err
		}
		_, copyErr := io.Copy(fw, f)
		closeErr := f.Close()
		if copyErr != nil {
			return copyErr
		}
		if closeErr != nil {
			return closeErr
		}
	}
	return zw.Close()
}

// ExtractStarter writes the embedded starter template into dir, replacing the
// placeholder skin id in skin.yaml with the provided id (or leaving my-skin).
func ExtractStarter(dir, id string) error {
	if id == "" {
		id = "my-skin"
	}
	if !IDPattern.MatchString(id) || id == DefaultSkinID {
		return fmt.Errorf("invalid starter skin id %q: use ^[a-z0-9][a-z0-9-]{0,63}$ and avoid reserved 'default'", id)
	}
	if info, err := os.Stat(dir); err == nil {
		if !info.IsDir() {
			return fmt.Errorf("target %s exists and is not a directory", dir)
		}
		entries, err := os.ReadDir(dir)
		if err == nil && len(entries) > 0 {
			return fmt.Errorf("target directory %s is not empty; choose an empty directory", dir)
		}
	}
	return fs.WalkDir(StarterFS, "starter", func(path string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		rel, err := filepath.Rel("starter", path)
		if err != nil {
			return err
		}
		target := filepath.Join(dir, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		raw, err := StarterFS.ReadFile(path)
		if err != nil {
			return err
		}
		if strings.HasSuffix(path, "skin.yaml") {
			lines := strings.Split(string(raw), "\n")
			for i, ln := range lines {
				if strings.HasPrefix(ln, "id:") {
					lines[i] = "id: " + id
				}
			}
			raw = []byte(strings.Join(lines, "\n"))
		}
		return os.WriteFile(target, raw, 0o644)
	})
}
