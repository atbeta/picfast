package handler

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"strconv"
	"strings"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/go-chi/chi/v5"
	"golang.org/x/crypto/bcrypt"
)

type AdminUserHandler struct {
	db *sqlc.Queries
}

func NewAdminUserHandler(db *sqlc.Queries) *AdminUserHandler {
	return &AdminUserHandler{db: db}
}

func (h *AdminUserHandler) List(w http.ResponseWriter, r *http.Request) {
	keyword := r.URL.Query().Get("keyword")
	statusStr := r.URL.Query().Get("status")
	page, pageSize := parsePagination(r)

	users, err := h.db.ListAllUsers(r.Context())
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to list users")
		return
	}

	// Filter in Go for simplicity (private deployment scale).
	// Full result set is loaded into memory; pagination is applied after filtering
	// so that keyword/status filters produce correct totals.
	if keyword != "" || statusStr != "" {
		filtered := make([]sqlc.User, 0, len(users))
		for _, u := range users {
			if keyword != "" && !strings.Contains(strings.ToLower(u.Email), strings.ToLower(keyword)) &&
				!strings.Contains(strings.ToLower(u.Name), strings.ToLower(keyword)) {
				continue
			}
			if statusStr != "" {
				s, err := strconv.ParseInt(statusStr, 10, 16)
				if err == nil && u.Status != int16(s) {
					continue
				}
			}
			filtered = append(filtered, u)
		}
		users = filtered
	}

	total := int64(len(users))

	start := (page - 1) * pageSize
	if start >= int32(len(users)) {
		users = nil
	} else {
		end := start + pageSize
		if end > int32(len(users)) {
			end = int32(len(users))
		}
		users = users[start:end]
	}

	items := make([]map[string]interface{}, 0, len(users))
	for _, u := range users {
		usedCapacity, err := h.db.GetUserUsedCapacity(r.Context(), domain.PgInt8(u.ID))
		if err != nil {
			slog.Warn("failed to get user used capacity", "error", err, "user_id", u.ID)
			usedCapacity = 0
		}
		items = append(items, userJSON(u, usedCapacity))
	}

	Paginated(w, items, total, page, pageSize)
}

func (h *AdminUserHandler) Get(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "user not found")
		return
	}

	usedCapacity, err := h.db.GetUserUsedCapacity(r.Context(), domain.PgInt8(user.ID))
	if err != nil {
		slog.Warn("failed to get user used capacity", "error", err, "user_id", user.ID)
		usedCapacity = 0
	}
	Success(w, userJSON(user, usedCapacity))
}

type adminUpdateUserRequest struct {
	Name          *string          `json:"name"`
	Password      *string          `json:"password"`
	GroupID       *int64           `json:"group_id"`
	CapacityBytes *int64           `json:"capacity_bytes"`
	Status        *int16           `json:"status"`
	Settings      *json.RawMessage `json:"settings"`
}

func (h *AdminUserHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	var req adminUpdateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "user not found")
		return
	}

	name := user.Name
	password := user.Password
	groupID := user.GroupID
	capacityBytes := user.CapacityBytes
	status := user.Status
	settings := user.Settings
	var credentialsChanged bool

	if req.Name != nil {
		name = *req.Name
	}
	if req.Password != nil {
		hash, err := bcrypt.GenerateFromPassword([]byte(*req.Password), bcryptCost)
		if err != nil {
			Fail(w, http.StatusInternalServerError, "failed to hash password")
			return
		}
		password = pgtype.Text{String: string(hash), Valid: true}
		credentialsChanged = true
	}
	if req.GroupID != nil {
		groupID = domain.PgInt8(*req.GroupID)
	}
	if req.CapacityBytes != nil {
		capacityBytes = *req.CapacityBytes
	}
	if req.Status != nil {
		if *req.Status != user.Status {
			credentialsChanged = true
		}
		status = *req.Status
	}
	if req.Settings != nil {
		settings = *req.Settings
	}

	updated, err := h.db.UpdateUser(r.Context(), sqlc.UpdateUserParams{
		ID:            id,
		Name:          name,
		Password:      password,
		GroupID:       groupID,
		CapacityBytes: capacityBytes,
		Status:        status,
		Settings:      settings,
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to update user")
		return
	}
	// Freezing a user or resetting their password has to end their sessions.
	// Access tokens are validated from claims alone and carry no status check,
	// so without this the account keeps working until the token expires and can
	// then renew indefinitely — the admin action would look effective while
	// doing nothing.
	if credentialsChanged {
		if err := h.db.DeleteAllUserRefreshTokens(r.Context(), id); err != nil {
			slog.Error("failed to revoke refresh tokens after admin user update", "user_id", id, "error", err)
		}
	}
	writeAuditLog(h.db, r, "admin.user.update", "user", strconv.FormatInt(updated.ID, 10), updated.Email, map[string]any{
		"before_status": user.Status,
		"after_status":  updated.Status,
		"before_group":  user.GroupID.Int64,
		"after_group":   updated.GroupID.Int64,
	})

	usedCapacity, err := h.db.GetUserUsedCapacity(r.Context(), domain.PgInt8(updated.ID))
	if err != nil {
		slog.Warn("failed to get user used capacity", "error", err, "user_id", updated.ID)
		usedCapacity = 0
	}
	Success(w, userJSON(updated, usedCapacity))
}

func (h *AdminUserHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		Fail(w, http.StatusBadRequest, "invalid id")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), id)
	if err != nil {
		Fail(w, http.StatusNotFound, "user not found")
		return
	}

	if user.Role == string(domain.RoleAdmin) {
		Fail(w, http.StatusForbidden, "cannot delete admin user")
		return
	}

	if err := h.db.DeleteUser(r.Context(), id); err != nil {
		Fail(w, http.StatusInternalServerError, "failed to delete user")
		return
	}
	writeAuditLog(h.db, r, "admin.user.delete", "user", strconv.FormatInt(id, 10), user.Email, nil)

	SuccessMessage(w, "deleted")
}

func userJSON(u sqlc.User, usedCapacity int64) map[string]interface{} {
	return map[string]interface{}{
		"id":             u.ID,
		"email":          u.Email,
		"name":           u.Name,
		"role":           u.Role,
		"group_id":       domain.PgInt8PtrVal(u.GroupID),
		"capacity_bytes": u.CapacityBytes,
		"used_capacity":  usedCapacity,
		"image_num":      u.ImageNum,
		"album_num":      u.AlbumNum,
		"status":         u.Status,
		"email_verified": u.EmailVerified,
		"settings":       json.RawMessage(u.Settings),
		"created_at":     u.CreatedAt,
	}
}

func parsePagination(r *http.Request) (page, pageSize int32) {
	page = 1
	pageSize = 20

	if p := r.URL.Query().Get("page"); p != "" {
		if v, err := strconv.ParseInt(p, 10, 32); err == nil && v > 0 {
			page = int32(v)
		}
	}
	if ps := r.URL.Query().Get("page_size"); ps != "" {
		if v, err := strconv.ParseInt(ps, 10, 32); err == nil && v > 0 && v <= 100 {
			pageSize = int32(v)
		}
	}
	return
}
