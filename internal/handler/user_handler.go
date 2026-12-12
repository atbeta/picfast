package handler

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"strconv"

	"github.com/atbeta/picfast/internal/domain"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/crypto/bcrypt"
)

var (
	errUnknownSettingsKey  = errors.New("unknown settings key")
	errInvalidSettingsType = errors.New("invalid settings value type")
)

var validImageFormats = map[string]bool{"": true, "origin": true, "jpeg": true, "jpg": true, "png": true, "webp": true}

var knownUserSettingsKeys = map[string]bool{
	"default_strategy":   true,
	"default_album":      true,
	"default_permission": true,
	"image_processing":   true,
	"language":           true,
}

func validateUserSettings(raw json.RawMessage) error {
	if len(raw) == 0 || string(raw) == "null" || string(raw) == "{}" {
		return nil
	}

	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return errInvalidSettingsType
	}

	for key := range m {
		if !knownUserSettingsKeys[key] {
			return fmt.Errorf("%w: %s", errUnknownSettingsKey, key)
		}
	}

	if rawIP, ok := m["image_processing"]; ok {
		if err := validateImageProcessing(rawIP); err != nil {
			return err
		}
	}

	return nil
}

func validateImageProcessing(raw json.RawMessage) error {
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return fmt.Errorf("image_processing: %w", errInvalidSettingsType)
	}
	for key := range m {
		switch key {
		case "image_save_quality", "image_save_format", "is_strip_exif", "is_enable_watermark", "watermark_configs":
		default:
			return fmt.Errorf("%w: image_processing.%s", errUnknownSettingsKey, key)
		}
	}
	if rawFmt, ok := m["image_save_format"]; ok {
		var fmtStr string
		if err := json.Unmarshal(rawFmt, &fmtStr); err != nil {
			return fmt.Errorf("image_processing.image_save_format: %w", errInvalidSettingsType)
		}
		if !validImageFormats[fmtStr] {
			return fmt.Errorf("image_processing.image_save_format: must be origin, jpeg, png, or webp")
		}
	}
	return nil
}

func mustMap(raw json.RawMessage) map[string]json.RawMessage {
	var m map[string]json.RawMessage
	json.Unmarshal(raw, &m)
	return m
}

type UserHandler struct {
	db *sqlc.Queries
}

func NewUserHandler(db *sqlc.Queries) *UserHandler {
	return &UserHandler{db: db}
}

func (h *UserHandler) GetProfile(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), userID)
	if err != nil {
		Fail(w, http.StatusNotFound, "user not found")
		return
	}

	usedCapacity, err := h.db.GetUserUsedCapacity(r.Context(), pgtype.Int8{Int64: userID, Valid: true})
	if err != nil {
		slog.Warn("failed to load user used capacity", "error", err, "user_id", userID)
		usedCapacity = 0
	}

	Success(w, map[string]interface{}{
		"id":             user.ID,
		"email":          user.Email,
		"name":           user.Name,
		"role":           user.Role,
		"status":         user.Status,
		"capacity_bytes": user.CapacityBytes,
		"used_bytes":     usedCapacity,
		"image_num":      user.ImageNum,
		"album_num":      user.AlbumNum,
		"settings":       json.RawMessage(user.Settings),
		"has_password":   user.Password.Valid && user.Password.String != "",
		"email_verified": user.EmailVerified,
		"created_at":     user.CreatedAt,
	})
}

type UpdateProfileRequest struct {
	Name            *string          `json:"name"`
	Password        *string          `json:"password"`
	CurrentPassword *string          `json:"current_password"`
	Settings        *json.RawMessage `json:"settings"`
}

func (h *UserHandler) UpdateProfile(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req UpdateProfileRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), userID)
	if err != nil {
		Fail(w, http.StatusNotFound, "user not found")
		return
	}

	name := user.Name
	password := user.Password
	var settings json.RawMessage = user.Settings
	var passwordChanged bool

	if req.Name != nil {
		name = *req.Name
	}
	if req.Password != nil {
		if len(*req.Password) < 8 {
			Fail(w, http.StatusBadRequest, "password must be at least 8 characters")
			return
		}
		// Accounts created through OAuth have no password, so there is nothing
		// to re-verify: this is setting one, not changing one. Accounts that do
		// have a password must prove they know it — otherwise a leaked access
		// token or a stored-XSS payload is enough to take the account over
		// permanently, with no way for the owner to notice.
		if user.Password.Valid && user.Password.String != "" {
			if req.CurrentPassword == nil || *req.CurrentPassword == "" {
				Fail(w, http.StatusForbidden, "current password is required")
				return
			}
			if err := bcrypt.CompareHashAndPassword([]byte(user.Password.String), []byte(*req.CurrentPassword)); err != nil {
				picmetrics.ObserveAuthAttempt("password_change", "denied", "bad_current_password")
				Fail(w, http.StatusForbidden, "current password is incorrect")
				return
			}
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(*req.Password), bcryptCost)
		if err != nil {
			Fail(w, http.StatusInternalServerError, "failed to hash password")
			return
		}
		password = pgtype.Text{String: string(hash), Valid: true}
		passwordChanged = true
	}
	if req.Settings != nil {
		if err := validateUserSettings(*req.Settings); err != nil {
			Fail(w, http.StatusBadRequest, err.Error())
			return
		}
		settings = *req.Settings
	}

	updated, err := h.db.UpdateUser(r.Context(), sqlc.UpdateUserParams{
		ID:            userID,
		Name:          name,
		Password:      password,
		GroupID:       user.GroupID,
		CapacityBytes: user.CapacityBytes,
		Status:        user.Status,
		Settings:      settings,
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to update user")
		return
	}

	usedCapacity, err := h.db.GetUserUsedCapacity(r.Context(), pgtype.Int8{Int64: userID, Valid: true})
	if err != nil {
		slog.Warn("failed to load user used capacity", "error", err, "user_id", userID)
		usedCapacity = 0
	}

	if passwordChanged {
		// A password change has to end every other session: an attacker who
		// already holds a refresh token would otherwise keep access for the
		// full 7-day refresh TTL, and the owner would have no way to cut it
		// off. The browser must lose its cookies too: the access cookie would
		// otherwise remain acceptable for its remaining TTL and silently bypass
		// the forced re-authentication signalled by reauth_required. The caller
		// is logged out as well and must sign in again.
		if err := h.db.DeleteAllUserRefreshTokens(r.Context(), userID); err != nil {
			slog.Error("failed to revoke refresh tokens after password change", "user_id", userID, "error", err)
		}
		clearAccessTokenCookie(w, r)
		clearRefreshTokenCookie(w, r)
		writeAuditLog(h.db, r, "user.password_change", "user", strconv.FormatInt(userID, 10), updated.Email, nil)
	}

	Success(w, map[string]interface{}{
		"id":              updated.ID,
		"email":           updated.Email,
		"name":            updated.Name,
		"role":            updated.Role,
		"status":          updated.Status,
		"capacity_bytes":  updated.CapacityBytes,
		"used_bytes":      usedCapacity,
		"image_num":       updated.ImageNum,
		"album_num":       updated.AlbumNum,
		"settings":        json.RawMessage(updated.Settings),
		"has_password":    updated.Password.Valid && updated.Password.String != "",
		"reauth_required": passwordChanged,
		"updated_at":      updated.UpdatedAt,
	})
}
