package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/go-chi/chi/v5"
	"golang.org/x/sync/singleflight"
)

var md5HashRegex = regexp.MustCompile(`^[a-f0-9]{32}$`)

// isSVGMime reports whether a content type is an SVG document. SVG can carry
// script, so it needs different response headers than raster formats.
func isSVGMime(mimetype string) bool {
	return strings.Contains(strings.ToLower(mimetype), "svg")
}

type FileHandler struct {
	db       *sqlc.Queries
	baseURL  string
	thumbDir string
	thumbSfg singleflight.Group
}

func NewFileHandler(db *sqlc.Queries, baseURL, thumbDir string) *FileHandler {
	return &FileHandler{db: db, baseURL: baseURL, thumbDir: thumbDir}
}

func (h *FileHandler) ServeImage(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	result := "error"
	defer func() {
		picmetrics.ObserveImageServe("image", result, time.Since(start))
	}()

	key := chi.URLParam(r, "key")
	ext, params := parseProcessingParams(chi.URLParam(r, "ext"))

	img, err := h.db.GetImageByKey(r.Context(), key)
	if err != nil {
		result = "not_found"
		http.NotFound(w, r)
		return
	}

	// Extension must match
	if img.Extension != ext {
		result = "not_found"
		http.NotFound(w, r)
		return
	}

	if !canServeImage(r.Context(), &img, time.Now()) {
		result = "denied"
		http.NotFound(w, r)
		return
	}

	strategy, err := h.db.GetStrategyByID(r.Context(), img.StrategyID.Int64)
	if err != nil {
		result = "error"
		http.Error(w, "storage error", http.StatusInternalServerError)
		return
	}

	store, err := service.GetStorageForStrategy(strategy)
	if err != nil {
		result = "error"
		http.Error(w, "storage error", http.StatusInternalServerError)
		return
	}
	defer func() { _ = store.Close() }()

	pathname := img.Name
	if img.Path != "" && img.Path != "." {
		pathname = img.Path + "/" + img.Name
	}

	// The gallery needs the original bytes on this origin even for direct-link storage.
	viewer, authenticated := r.Context().Value(domain.ContextKeyUserID).(int64)
	download := authenticated && img.UserID.Valid && img.UserID.Int64 == viewer && r.URL.Query().Get("download") == "1"
	public := !download && publiclyCacheable(&img)
	if public && params.IsEmpty() && strategy.StrategyType == "webdav" && service.IsDirectLinkMode(strategy.Configs) {
		if wds, ok := store.(interface{ HasPublicURL() bool }); ok && wds.HasPublicURL() {
			w.Header().Set("Cache-Control", "public, max-age=2592000")
			http.Redirect(w, r, store.URL(pathname), http.StatusFound)
			result = "success"
			return
		}
	}

	if params.IsEmpty() {
		tag := `"` + img.Md5 + `"`
		if matchesImageETag(r.Header.Values("If-None-Match"), tag) {
			if err := storage.CheckObject(r.Context(), store, pathname); err != nil {
				result = "not_found"
				http.NotFound(w, r)
				return
			}
			setImageHeaders(w.Header(), img.Mimetype, public, download)
			w.Header().Set("ETag", tag)
			w.WriteHeader(http.StatusNotModified)
			result = "success"
			return
		}

		body, err := storage.Open(r.Context(), store, pathname)
		if err != nil {
			result = "not_found"
			http.NotFound(w, r)
			return
		}
		defer func() {
			if err := body.Close(); err != nil {
				result = "error"
			}
		}()
		setImageHeaders(w.Header(), img.Mimetype, public, download)
		w.Header().Set("ETag", tag)
		if _, err := io.Copy(w, body); err != nil {
			// An error after the headers must not turn a truncated image into
			// a successful cacheable response, even with chunked encoding.
			panic(http.ErrAbortHandler)
		}
		result = "success"
		return
	}

	data, err := store.Read(r.Context(), pathname)
	if err != nil {
		result = "not_found"
		http.NotFound(w, r)
		return
	}
	data, processed := service.ProcessImageOnTheFly(data, img.Extension, params)
	mimetype := img.Mimetype
	if processed && params.Format != "" {
		if ct := service.MimeTypeForFormat(params.Format); ct != "" {
			mimetype = ct
		}
	}
	setImageHeaders(w.Header(), mimetype, public, download)
	if _, err := w.Write(data); err == nil {
		result = "success"
	}
}

func canServeImage(ctx context.Context, img *sqlc.Image, now time.Time) bool {
	if img.ExpiresAt.Valid && !img.ExpiresAt.Time.After(now) {
		return false
	}
	if isPublicImage(img) {
		return true
	}
	userID, ok := ctx.Value(domain.ContextKeyUserID).(int64)
	return ok && (img.UserID.Valid && img.UserID.Int64 == userID || ctx.Value(domain.ContextKeyRole) == domain.RoleAdmin)
}

func isPublicImage(img *sqlc.Image) bool {
	return img.Permission == int16(domain.PermissionPublic) && (img.ModerationStatus == "approved" || img.ModerationStatus == "")
}

func publiclyCacheable(img *sqlc.Image) bool {
	// A shared cache or direct URL could otherwise outlive the image.
	return isPublicImage(img) && !img.ExpiresAt.Valid
}

func setImageHeaders(h http.Header, mimetype string, public, download bool) {
	h.Set("Content-Type", mimetype)
	if download {
		h.Set("Content-Disposition", "attachment")
	}
	// SVG is an active document, not a passive image: served from the app
	// origin it can run script against the console (stored XSS). The default
	// group allows svg uploads and /i/ is same-origin with the console, so any
	// uploader can reach this. Sandbox the response: without allow-scripts no
	// script, inline handler or external script runs, while allow-same-origin
	// keeps resource loading intact.
	//
	// Deliberately not Content-Disposition: attachment — that would turn every
	// existing <iframe>/<object>/direct SVG link into a download and break
	// stored users. Sandboxing removes the script execution that makes the XSS
	// possible and leaves rendering untouched.
	if isSVGMime(mimetype) {
		h.Set("Content-Security-Policy", "sandbox allow-same-origin")
	}
	setImageCacheControl(h, public)
}

func setImageCacheControl(h http.Header, public bool) {
	if public {
		h.Set("Cache-Control", "public, max-age=2592000, s-maxage=60")
	} else {
		h.Set("Cache-Control", "private, no-cache, no-store, must-revalidate")
	}
}

// If-None-Match uses weak comparison. Match whole quoted tags, allowing
// commas inside opaque tags and repeated header fields.
func matchesImageETag(values []string, tag string) bool {
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "*" {
			return true
		}
		for value != "" {
			value = strings.TrimPrefix(value, "W/")
			if !strings.HasPrefix(value, `"`) {
				break
			}
			end := strings.IndexByte(value[1:], '"')
			if end < 0 {
				break
			}
			candidate := value[:end+2]
			rest := strings.TrimSpace(value[end+2:])
			if rest != "" && rest[0] != ',' {
				break
			}
			if candidate == tag {
				return true
			}
			value = strings.TrimSpace(strings.TrimPrefix(rest, ","))
		}
	}
	return false
}

// parseProcessingParams extracts the file extension and image processing
// parameters from the URL ext segment.  The format is:
//
//	{ext}[@w_{width},h_{height},q_{quality},f_{format}]
//
// Examples:
//
//	"jpg"                → ext="jpg", no processing
//	"jpg@w_300"          → ext="jpg", resize width 300
//	"png@w_800,h_600"    → ext="png", fit within 800×600
//	"jpg@q_80,f_webp"    → ext="jpg", quality 80, output webp
//	"jpg@w_300,q_60,f_webp" → all combined
func parseProcessingParams(raw string) (ext string, params service.ProcessingParams) {
	baseExt, variant, hasVariant := strings.Cut(strings.ToLower(strings.TrimSpace(raw)), "@")
	ext = strings.TrimPrefix(baseExt, ".")
	if !hasVariant || variant == "" {
		return ext, params
	}

	for _, part := range strings.Split(variant, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		k, v, ok := strings.Cut(part, "_")
		if !ok || v == "" {
			continue
		}
		switch k {
		case "w":
			if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 10000 {
				params.Width = n
			}
		case "h":
			if n, err := strconv.Atoi(v); err == nil && n > 0 && n <= 10000 {
				params.Height = n
			}
		case "q":
			if n, err := strconv.Atoi(v); err == nil && n >= 1 && n <= 100 {
				params.Quality = n
			}
		case "f":
			f := strings.ToLower(v)
			if f == "jpg" {
				f = "jpeg"
			}
			if f == "jpeg" || f == "png" || f == "webp" || f == "gif" {
				params.Format = f
			}
		}
	}

	return ext, params
}

func (h *FileHandler) ServeThumbnail(w http.ResponseWriter, r *http.Request) {
	start := time.Now()
	result := "error"
	defer func() {
		picmetrics.ObserveImageServe("thumbnail", result, time.Since(start))
	}()

	md5Hash := chi.URLParam(r, "hash")
	if !md5HashRegex.MatchString(md5Hash) {
		result = "not_found"
		http.NotFound(w, r)
		return
	}

	images, err := h.db.GetImagesByMD5(r.Context(), md5Hash)
	if err != nil || len(images) == 0 {
		result = "not_found"
		http.NotFound(w, r)
		return
	}

	// A shared thumbnail needs at least one accessible, unexpired reference.
	// Keep only those references for storage lookup and regeneration as well.
	now := time.Now()
	accessible := images[:0]
	public := false
	for i := range images {
		if canServeImage(r.Context(), &images[i], now) {
			public = public || publiclyCacheable(&images[i])
			accessible = append(accessible, images[i])
		}
	}
	if len(accessible) == 0 {
		result = "denied"
		http.NotFound(w, r)
		return
	}
	images = accessible
	setImageCacheControl(w.Header(), public)

	data, found := h.loadThumbnailFromStores(r.Context(), images, md5Hash)
	if !found {
		data, found = h.loadLegacyThumbnail(md5Hash)
	}
	if !found {
		v, err, _ := h.thumbSfg.Do(md5Hash, func() (any, error) {
			// WithoutCancel: the first caller's client disconnect must not
			// abort regeneration for every waiter sharing this md5.
			ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Second)
			defer cancel()
			return h.regenerateThumbnail(ctx, images, md5Hash)
		})
		if err != nil {
			result = "not_found"
			http.NotFound(w, r)
			return
		}
		data = v.([]byte)
	}

	result = "success"
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("ETag", `"t-`+md5Hash+`"`)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(data))
}

// loadThumbnailFromStores reads the persisted thumbnail from each distinct
// image strategy in order; the first successful read wins.
func (h *FileHandler) loadThumbnailFromStores(ctx context.Context, images []sqlc.Image, md5 string) ([]byte, bool) {
	objPath := service.ThumbnailObjectPath(md5)
	seen := make(map[int64]bool)
	for _, img := range images {
		if !img.StrategyID.Valid || seen[img.StrategyID.Int64] {
			continue
		}
		seen[img.StrategyID.Int64] = true
		strategy, err := h.db.GetStrategyByID(ctx, img.StrategyID.Int64)
		if err != nil {
			continue
		}
		store, err := service.GetStorageForStrategy(strategy)
		if err != nil {
			continue
		}
		data, err := store.Read(ctx, objPath)
		_ = store.Close()
		if err == nil {
			return data, true
		}
	}
	return nil, false
}

// loadLegacyThumbnail falls back to the pre-storage thumbnail directory for
// installs that still have on-disk thumbnails.
func (h *FileHandler) loadLegacyThumbnail(md5 string) ([]byte, bool) {
	if h.thumbDir == "" {
		return nil, false
	}
	data, err := os.ReadFile(filepath.Join(h.thumbDir, md5+".png"))
	if err != nil {
		return nil, false
	}
	return data, true
}

// regenerateThumbnail lazily rebuilds a thumbnail from the first readable
// original object and best-effort writes it back into that image's storage
// strategy so subsequent requests are served from storage.
func (h *FileHandler) regenerateThumbnail(ctx context.Context, images []sqlc.Image, md5 string) ([]byte, error) {
	for _, img := range images {
		if !img.StrategyID.Valid {
			continue
		}
		strategy, err := h.db.GetStrategyByID(ctx, img.StrategyID.Int64)
		if err != nil {
			continue
		}
		store, err := service.GetStorageForStrategy(strategy)
		if err != nil {
			continue
		}
		pathname := img.Name
		if img.Path != "" && img.Path != "." {
			pathname = img.Path + "/" + img.Name
		}
		data, err := store.Read(ctx, pathname)
		if err != nil {
			_ = store.Close()
			continue
		}
		png, err := service.RenderThumbnail(data, img.Extension)
		if err != nil {
			_ = store.Close()
			return nil, err
		}
		if !domain.ParseStrategyUploadSettings(json.RawMessage(strategy.UploadSettings)).DisableThumbnails {
			if err := store.Write(ctx, service.ThumbnailObjectPath(md5), png, "image/png"); err != nil {
				slog.Warn("thumbnail write-back failed", "md5", md5, "error", err)
			}
		}
		_ = store.Close()
		return png, nil
	}
	return nil, errors.New("no readable source object")
}
