package handler

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/events"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/service"
	"github.com/atbeta/picfast/internal/service/moderation"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type ModerationHandler struct {
	db      *sqlc.Queries
	pool    *pgxpool.Pool
	baseURL string
	emitter events.Emitter
}

func NewModerationHandler(db *sqlc.Queries, pool *pgxpool.Pool, baseURL string, emitter events.Emitter) *ModerationHandler {
	return &ModerationHandler{db: db, pool: pool, baseURL: baseURL, emitter: emitter}
}

// ListPending returns images awaiting moderation review.
func (h *ModerationHandler) ListPending(w http.ResponseWriter, r *http.Request) {
	page, pageSize := parsePagination(r)

	images, err := h.db.ListPendingImages(r.Context(), sqlc.ListPendingImagesParams{
		Limit:  pageSize,
		Offset: (page - 1) * pageSize,
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to list pending images")
		return
	}

	total, err := h.db.CountPendingImages(r.Context())
	if err != nil {
		slog.Warn("failed to count pending images", "error", err)
		total = 0
	}

	items := make([]ImageListItem, len(images))
	linkBuilder := service.LinkBuilder{BaseURL: h.baseURL}
	for i, img := range images {
		links := linkBuilder.BuildImageLinks(img.Key, img.Extension, img.Md5, img.OriginName)
		items[i] = ImageListItem{
			ID:               img.ID,
			Key:              img.Key,
			OriginName:       img.OriginName,
			SizeBytes:        img.SizeBytes,
			Mimetype:         img.Mimetype,
			Extension:        img.Extension,
			Width:            img.Width,
			Height:           img.Height,
			Permission:       img.Permission,
			AlbumID:          domain.PgInt8PtrVal(img.AlbumID),
			URL:              links.URL,
			ThumbnailURL:     links.ThumbnailURL,
			Links:            links,
			ModerationStatus: img.ModerationStatus,
			CreatedAt:        img.CreatedAt,
		}
	}

	Paginated(w, items, total, page, pageSize)
}

func (h *ModerationHandler) Approve(w http.ResponseWriter, r *http.Request) {
	h.review(w, r, moderation.StatusApproved, "approve", "approved by admin")
}

func (h *ModerationHandler) Reject(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Reason string `json:"reason"`
	}
	_ = decodeJSON(r, &body)
	h.review(w, r, moderation.StatusRejected, "reject", body.Reason)
}

func (h *ModerationHandler) review(w http.ResponseWriter, r *http.Request, status moderation.Status, action, reason string) {
	adminID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	idStr := chi.URLParam(r, "id")
	id, err := strconv.ParseInt(idStr, 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid image id")
		return
	}
	changed, err := moderation.Review(r.Context(), h.pool, h.emitter, id, status, adminID, reason)
	if err != nil {
		picmetrics.ObserveModerationAction("manual", action, "error")
		switch {
		case errors.Is(err, pgx.ErrNoRows):
			Fail(w, http.StatusNotFound, "image or moderation record not found")
		case errors.Is(err, moderation.ErrAlreadyReviewed):
			Fail(w, http.StatusConflict, "image has already been reviewed")
		default:
			Fail(w, http.StatusInternalServerError, "failed to "+action+" image")
		}
		return
	}
	if changed {
		picmetrics.ObserveModerationAction("manual", action, "success")
		details := map[string]any{"moderation_status": string(status)}
		if status == moderation.StatusRejected && reason != "" {
			details["reason"] = reason
		}
		writeAuditLog(h.db, r, "admin.moderation."+action, "image", idStr, "", details)
	}
	SuccessMessage(w, "image "+string(status))
}

func decodeJSON(r *http.Request, v any) error {
	return json.NewDecoder(r.Body).Decode(v)
}
