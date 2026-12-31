package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/service/storage"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

type AdminStrategyHandler struct {
	db *sqlc.Queries
}

func NewAdminStrategyHandler(db *sqlc.Queries) *AdminStrategyHandler {
	return &AdminStrategyHandler{db: db}
}

type createStrategyRequest struct {
	Name           string          `json:"name"`
	StrategyType   string          `json:"strategy_type"`
	Configs        json.RawMessage `json:"configs"`
	UploadSettings json.RawMessage `json:"upload_settings"`
}

// validateUploadSettings decodes admin-provided upload overrides strictly
// (unknown keys are rejected) and returns the canonical JSON to store. A nil
// or JSON null input means "not provided" and yields nil, so update callers
// can tell it apart from an explicit empty object.
func validateUploadSettings(raw json.RawMessage) (json.RawMessage, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	var settings domain.StrategyUploadSettings
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&settings); err != nil {
		return nil, fmt.Errorf("invalid upload_settings: %w", err)
	}
	if err := settings.Validate(); err != nil {
		return nil, err
	}
	canonical, err := json.Marshal(settings)
	if err != nil {
		return nil, err
	}
	return canonical, nil
}

func (h *AdminStrategyHandler) List(w http.ResponseWriter, r *http.Request) {
	strategies, err := h.db.ListStrategies(r.Context())
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to list strategies")
		return
	}
	Success(w, strategies)
}

// ListAvailable is the user-facing counterpart of List. It never exposes
// configs: those hold bucket credentials and WebDAV passwords that must stay
// admin-only. Non-admin callers only see the strategies bound to their group.
func (h *AdminStrategyHandler) ListAvailable(w http.ResponseWriter, r *http.Request) {
	var (
		strategies []sqlc.Strategy
		err        error
	)
	if role, _ := r.Context().Value(domain.ContextKeyRole).(domain.UserRole); role == domain.RoleAdmin {
		// Admins may target any strategy on upload, so keep the full set.
		strategies, err = h.db.ListStrategies(r.Context())
	} else {
		strategies, err = h.db.GetGroupStrategies(r.Context(), groupIDFromContext(r.Context()))
	}
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to list strategies")
		return
	}

	out := make([]AvailableStrategyResponse, 0, len(strategies))
	for _, s := range strategies {
		out = append(out, AvailableStrategyResponse{
			ID:           s.ID,
			Name:         s.Name,
			StrategyType: s.StrategyType,
		})
	}
	Success(w, out)
}

// groupIDFromContext reads the group id stored by the auth middlewares. JWT
// sessions store an int64 while API tokens store a pgtype.Int8, so accept both.
func groupIDFromContext(ctx context.Context) int64 {
	switch v := ctx.Value(domain.ContextKeyGroupID).(type) {
	case int64:
		return v
	case pgtype.Int8:
		return domain.PgInt8Val(v)
	default:
		return 0
	}
}

func (h *AdminStrategyHandler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	s, err := h.db.GetStrategyByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "strategy not found")
		return
	}

	Success(w, strategyJSON(s))
}

func (h *AdminStrategyHandler) Create(w http.ResponseWriter, r *http.Request) {
	var req createStrategyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}

	if req.Name == "" {
		Fail(w, http.StatusBadRequest, "name is required")
		return
	}

	if !storage.IsKnownType(req.StrategyType) {
		Fail(w, http.StatusBadRequest, "unknown strategy_type")
		return
	}

	if len(req.Configs) == 0 {
		Fail(w, http.StatusBadRequest, "configs is required")
		return
	}

	if err := storage.ValidateConfig(req.StrategyType, req.Configs); err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}

	uploadSettings, err := validateUploadSettings(req.UploadSettings)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}

	s, err := h.db.CreateStrategy(r.Context(), sqlc.CreateStrategyParams{
		Name:           req.Name,
		StrategyType:   req.StrategyType,
		Configs:        req.Configs,
		UploadSettings: uploadSettings,
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to create strategy")
		return
	}

	Created(w, strategyJSON(s))
	writeAuditLog(h.db, r, "admin.strategy.create", "strategy", strconv.FormatInt(s.ID, 10), s.Name, map[string]any{
		"strategy_type":   s.StrategyType,
		"upload_settings": json.RawMessage(s.UploadSettings),
	})
}

func (h *AdminStrategyHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	var req createStrategyRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}

	existing, err := h.db.GetStrategyByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "strategy not found")
		return
	}

	name := existing.Name
	strategyType := existing.StrategyType
	configs := existing.Configs

	if req.Name != "" {
		name = req.Name
	}
	if req.StrategyType != "" {
		if !storage.IsKnownType(req.StrategyType) {
			Fail(w, http.StatusBadRequest, "unknown strategy_type")
			return
		}
		if req.StrategyType != existing.StrategyType && len(req.Configs) == 0 {
			Fail(w, http.StatusBadRequest, "configs is required when strategy_type changes")
			return
		}
		strategyType = req.StrategyType
	}
	if len(req.Configs) > 0 {
		if err := storage.ValidateConfig(strategyType, req.Configs); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		configs = req.Configs
	}

	uploadSettings, err := validateUploadSettings(req.UploadSettings)
	if err != nil {
		Fail(w, http.StatusBadRequest, err.Error())
		return
	}

	s, err := h.db.UpdateStrategy(r.Context(), sqlc.UpdateStrategyParams{
		ID:             id,
		Name:           name,
		StrategyType:   strategyType,
		Configs:        configs,
		UploadSettings: uploadSettings,
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to update strategy")
		return
	}

	Success(w, strategyJSON(s))
	writeAuditLog(h.db, r, "admin.strategy.update", "strategy", strconv.FormatInt(s.ID, 10), s.Name, map[string]any{
		"before_name":          existing.Name,
		"after_name":           s.Name,
		"before_strategy_type": existing.StrategyType,
		"after_strategy_type":  s.StrategyType,
		"upload_settings":      json.RawMessage(s.UploadSettings),
	})
}

func (h *AdminStrategyHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	existing, err := h.db.GetStrategyByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "strategy not found")
		return
	}

	count, err := h.db.CountImagesByStrategy(r.Context(), domain.PgInt8(id))
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to check strategy usage")
		return
	}
	if count > 0 {
		Fail(w, http.StatusConflict, "cannot delete strategy: images are still using it")
		return
	}

	pending, err := h.db.HasImageCleanupByStrategy(r.Context(), domain.PgInt8(id))
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to check pending storage cleanup")
		return
	}
	if pending {
		Fail(w, http.StatusConflict, "cannot delete strategy: image cleanup is still pending")
		return
	}
	if err := h.db.DeleteStrategy(r.Context(), id); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to delete strategy")
		return
	}
	writeAuditLog(h.db, r, "admin.strategy.delete", "strategy", strconv.FormatInt(id, 10), existing.Name, nil)

	SuccessMessage(w, "deleted")
}

func strategyJSON(s sqlc.Strategy) AdminStrategyResponse {
	return AdminStrategyResponse{
		ID:             s.ID,
		Name:           s.Name,
		StrategyType:   s.StrategyType,
		Configs:        json.RawMessage(s.Configs),
		UploadSettings: json.RawMessage(s.UploadSettings),
		CreatedAt:      s.CreatedAt,
		UpdatedAt:      s.UpdatedAt,
	}
}
