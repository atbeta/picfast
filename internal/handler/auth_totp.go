package handler

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	picmetrics "github.com/atbeta/picfast/internal/metrics"
	"github.com/atbeta/picfast/internal/secret"
	totpservice "github.com/atbeta/picfast/internal/service/totp"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"golang.org/x/crypto/bcrypt"
)

var (
	errTOTPLocked      = errors.New("totp verification locked")
	errTOTPInvalid     = errors.New("invalid verification code")
	errTOTPUnavailable = errors.New("two-factor verification unavailable")
)

// --- request/response types ---

type totpSetupRequest struct {
	Password string `json:"password"`
}

type totpCodeRequest struct {
	Code string `json:"code"`
}

type totpDisableRequest struct {
	Code         string `json:"code"`
	RecoveryCode string `json:"recovery_code"`
}

type loginTOTPRequest struct {
	ChallengeToken string `json:"challenge_token"`
	Code           string `json:"code"`
	RecoveryCode   string `json:"recovery_code"`
}

func (h *AuthHandler) totpKey() []byte {
	return h.config.SecretKeyBytes()
}

func decryptTOTPSecret(ciphertext, key []byte) (string, error) {
	plain, err := secret.Decrypt(ciphertext, key)
	if err != nil {
		slog.Warn("totp: failed to decrypt secret; if jwt.secret was rotated, existing TOTP secrets become undecryptable — users must use a recovery code or an admin must clear user_totp", "error", err)
		return "", err
	}
	return string(plain), nil
}

func totpLocked(row sqlc.UserTotp) bool {
	if row.FailedAttempts < totpservice.LockThreshold {
		return false
	}
	return row.LastFailedAt.Valid && time.Since(row.LastFailedAt.Time) < totpservice.LockWindow
}

// verifyTOTPSecondFactor validates exactly one of code/recoveryCode against the
// user's enabled TOTP row. On failure it increments the per-user failure
// counter (persisted outside any transaction) and returns errTOTPInvalid,
// errTOTPLocked or errTOTPUnavailable. usedRecovery reports whether a
// recovery code was consumed.
//
// It is package-level so the OAuth link gate enforces exactly the same
// lockout, replay and recovery-code rules as the password-login second step.
func verifyTOTPSecondFactor(ctx context.Context, db *sqlc.Queries, key []byte, userID int64, code, recoveryCode string) (usedRecovery bool, err error) {
	if (code == "") == (recoveryCode == "") {
		return false, errTOTPInvalid
	}
	row, err := db.GetUserTOTP(ctx, userID)
	if err != nil || !row.EnabledAt.Valid {
		return false, errTOTPInvalid
	}
	if totpLocked(row) {
		return false, errTOTPLocked
	}

	if recoveryCode != "" {
		normalized := totpservice.NormalizeRecoveryCode(recoveryCode)
		hash := totpservice.HashRecoveryCode(normalized)
		if _, err := db.UseUserRecoveryCode(ctx, sqlc.UseUserRecoveryCodeParams{
			UserID:   userID,
			CodeHash: hash,
		}); err != nil {
			_ = db.IncrementUserTOTPFailure(ctx, userID)
			return false, errTOTPInvalid
		}
		// Recovery codes bypass the secret entirely so they keep working
		// after a jwt.secret rotation; reset the failure counter on success.
		_ = db.ResetUserTOTPFailures(ctx, userID)
		return true, nil
	}

	secretBase32, err := decryptTOTPSecret(row.SecretCiphertext, key)
	if err != nil {
		return false, errTOTPUnavailable
	}
	step, ok := totpservice.Validate(secretBase32, code, time.Now())
	if !ok {
		_ = db.IncrementUserTOTPFailure(ctx, userID)
		return false, errTOTPInvalid
	}
	rows, err := db.ConsumeUserTOTPStep(ctx, sqlc.ConsumeUserTOTPStepParams{
		UserID:       userID,
		LastUsedStep: pgtype.Int8{Int64: step, Valid: true},
	})
	if err != nil || rows == 0 {
		// 0 rows: the step was already consumed (replay) or the row is no
		// longer enabled.
		_ = db.IncrementUserTOTPFailure(ctx, userID)
		return false, errTOTPInvalid
	}
	return false, nil
}

func (h *AuthHandler) verifySecondFactor(ctx context.Context, userID int64, code, recoveryCode string) (bool, error) {
	return verifyTOTPSecondFactor(ctx, h.db, h.totpKey(), userID, code, recoveryCode)
}

func writeTOTPVerifyError(w http.ResponseWriter, err error, invalidMessage string) {
	switch {
	case errors.Is(err, errTOTPLocked):
		Fail(w, http.StatusTooManyRequests, "too many failed attempts")
	case errors.Is(err, errTOTPUnavailable):
		Fail(w, http.StatusInternalServerError, "two-factor verification unavailable")
	default:
		Fail(w, http.StatusBadRequest, invalidMessage)
	}
}

// --- management endpoints (JWT required) ---

// GetTOTPStatus returns the caller's two-factor state.
func (h *AuthHandler) GetTOTPStatus(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	user, err := h.db.GetUserByID(r.Context(), userID)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to load user")
		return
	}

	resp := map[string]any{
		"enabled":                  false,
		"enabled_at":               nil,
		"recovery_codes_remaining": 0,
		"available":                domain.UserRole(user.Role) == domain.RoleAdmin && user.Password.Valid,
	}
	row, err := h.db.GetUserTOTP(r.Context(), userID)
	if err == nil && row.EnabledAt.Valid {
		resp["enabled"] = true
		resp["enabled_at"] = row.EnabledAt.Time.Format(time.RFC3339)
		if n, cntErr := h.db.CountUnusedUserRecoveryCodes(r.Context(), userID); cntErr == nil {
			resp["recovery_codes_remaining"] = n
		}
	}
	Success(w, resp)
}

// SetupTOTP starts enrollment: verifies the password and returns a fresh secret + QR.
func (h *AuthHandler) SetupTOTP(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req totpSetupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	user, err := h.db.GetUserByID(r.Context(), userID)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to load user")
		return
	}
	if !user.Password.Valid {
		Fail(w, http.StatusBadRequest, "password login required")
		return
	}
	if err := bcrypt.CompareHashAndPassword([]byte(user.Password.String), []byte(req.Password)); err != nil {
		Fail(w, http.StatusUnauthorized, "invalid password")
		return
	}
	if row, err := h.db.GetUserTOTP(r.Context(), userID); err == nil && row.EnabledAt.Valid {
		Fail(w, http.StatusConflict, "two-factor authentication is already enabled")
		return
	}

	issuer := h.config.AppSnapshot().Name
	secretBase32, otpauthURL, qr, err := totpservice.GenerateKey(issuer, user.Email)
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to generate key")
		return
	}
	ciphertext, err := secret.Encrypt([]byte(secretBase32), h.totpKey())
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to protect secret")
		return
	}
	if _, err := h.db.UpsertUserTOTPPending(r.Context(), sqlc.UpsertUserTOTPPendingParams{
		UserID:           userID,
		SecretCiphertext: ciphertext,
	}); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			// The row became enabled concurrently.
			Fail(w, http.StatusConflict, "two-factor authentication is already enabled")
			return
		}
		Fail(w, http.StatusInternalServerError, "failed to save setup")
		return
	}
	Success(w, map[string]any{
		"secret":      secretBase32,
		"otpauth_url": otpauthURL,
		"qr_code":     qr,
	})
}

// EnableTOTP confirms enrollment with a valid code and issues recovery codes.
func (h *AuthHandler) EnableTOTP(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req totpCodeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	row, err := h.db.GetUserTOTP(r.Context(), userID)
	if err != nil || row.EnabledAt.Valid {
		Fail(w, http.StatusBadRequest, "no pending two-factor setup")
		return
	}
	secretBase32, err := decryptTOTPSecret(row.SecretCiphertext, h.totpKey())
	if err != nil {
		Fail(w, http.StatusInternalServerError, "two-factor verification unavailable")
		return
	}
	step, valid := totpservice.Validate(secretBase32, req.Code, time.Now())
	if !valid {
		_ = h.db.IncrementUserTOTPFailure(r.Context(), userID)
		Fail(w, http.StatusBadRequest, "invalid verification code")
		return
	}

	codes, err := totpservice.GenerateRecoveryCodes()
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to generate recovery codes")
		return
	}
	err = sqlc.RunInTx(r.Context(), h.pool, func(qtx *sqlc.Queries) error {
		if _, err := qtx.EnableUserTOTP(r.Context(), sqlc.EnableUserTOTPParams{
			UserID:       userID,
			LastUsedStep: pgtype.Int8{Int64: step, Valid: true},
		}); err != nil {
			return err
		}
		if err := qtx.DeleteUserRecoveryCodes(r.Context(), userID); err != nil {
			return err
		}
		for _, c := range codes {
			if err := qtx.CreateUserRecoveryCode(r.Context(), sqlc.CreateUserRecoveryCodeParams{
				UserID:   userID,
				CodeHash: totpservice.HashRecoveryCode(totpservice.NormalizeRecoveryCode(c)),
			}); err != nil {
				return err
			}
		}
		return qtx.DeleteAllUserRefreshTokens(r.Context(), userID)
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to enable two-factor authentication")
		return
	}
	writeAuditLog(h.db, r, "user.totp.enabled", "user", strconv.FormatInt(userID, 10), "", nil)
	Success(w, map[string]any{"recovery_codes": codes})
}

// DisableTOTP turns off two-factor authentication after a successful second-factor check.
func (h *AuthHandler) DisableTOTP(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req totpDisableRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	row, err := h.db.GetUserTOTP(r.Context(), userID)
	if err != nil || !row.EnabledAt.Valid {
		Fail(w, http.StatusBadRequest, "two-factor authentication is not enabled")
		return
	}
	if _, err := h.verifySecondFactor(r.Context(), userID, strings.TrimSpace(req.Code), strings.TrimSpace(req.RecoveryCode)); err != nil {
		writeTOTPVerifyError(w, err, "invalid verification code")
		return
	}
	err = sqlc.RunInTx(r.Context(), h.pool, func(qtx *sqlc.Queries) error {
		if err := qtx.DeleteUserTOTP(r.Context(), userID); err != nil {
			return err
		}
		if err := qtx.DeleteUserRecoveryCodes(r.Context(), userID); err != nil {
			return err
		}
		return qtx.DeleteAuthChallengesByUser(r.Context(), userID)
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to disable two-factor authentication")
		return
	}
	writeAuditLog(h.db, r, "user.totp.disabled", "user", strconv.FormatInt(userID, 10), "", nil)
	SuccessMessage(w, "two-factor authentication disabled")
}

// RegenerateRecoveryCodes replaces the recovery-code batch after a TOTP check.
func (h *AuthHandler) RegenerateRecoveryCodes(w http.ResponseWriter, r *http.Request) {
	userID, ok := r.Context().Value(domain.ContextKeyUserID).(int64)
	if !ok {
		Fail(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var req totpCodeRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	row, err := h.db.GetUserTOTP(r.Context(), userID)
	if err != nil || !row.EnabledAt.Valid {
		Fail(w, http.StatusBadRequest, "two-factor authentication is not enabled")
		return
	}
	if _, err := h.verifySecondFactor(r.Context(), userID, strings.TrimSpace(req.Code), ""); err != nil {
		writeTOTPVerifyError(w, err, "invalid verification code")
		return
	}
	codes, err := totpservice.GenerateRecoveryCodes()
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to generate recovery codes")
		return
	}
	err = sqlc.RunInTx(r.Context(), h.pool, func(qtx *sqlc.Queries) error {
		if err := qtx.DeleteUserRecoveryCodes(r.Context(), userID); err != nil {
			return err
		}
		for _, c := range codes {
			if err := qtx.CreateUserRecoveryCode(r.Context(), sqlc.CreateUserRecoveryCodeParams{
				UserID:   userID,
				CodeHash: totpservice.HashRecoveryCode(totpservice.NormalizeRecoveryCode(c)),
			}); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		Fail(w, http.StatusInternalServerError, "failed to regenerate recovery codes")
		return
	}
	writeAuditLog(h.db, r, "user.totp.recovery_codes_regenerated", "user", strconv.FormatInt(userID, 10), "", nil)
	Success(w, map[string]any{"recovery_codes": codes})
}

// LoginTOTP completes the second step of a password login.
func (h *AuthHandler) LoginTOTP(w http.ResponseWriter, r *http.Request) {
	var req loginTOTPRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		Fail(w, http.StatusBadRequest, "invalid request body")
		return
	}
	req.ChallengeToken = strings.TrimSpace(req.ChallengeToken)
	if req.ChallengeToken == "" {
		Fail(w, http.StatusUnauthorized, "invalid or expired challenge")
		return
	}

	challenge, err := h.db.GetAuthChallengeByHash(r.Context(), sqlc.GetAuthChallengeByHashParams{
		TokenHash: HashRefreshToken(req.ChallengeToken),
		Purpose:   totpservice.PurposeLoginTOTP,
	})
	if err != nil || challenge.ConsumedAt.Valid || time.Now().After(challenge.ExpiresAt) || challenge.Attempts >= totpservice.ChallengeMaxAttempts {
		picmetrics.ObserveAuthAttempt("login", "error", "invalid_challenge")
		Fail(w, http.StatusUnauthorized, "invalid or expired challenge")
		return
	}

	user, err := h.db.GetUserByID(r.Context(), challenge.UserID)
	if err != nil {
		Fail(w, http.StatusUnauthorized, "invalid or expired challenge")
		return
	}
	if user.Status != int16(domain.UserStatusActive) {
		picmetrics.ObserveAuthAttempt("login", "denied", "frozen_user")
		h.auditAdminLogin(r, user, false, "frozen_user")
		Fail(w, http.StatusForbidden, "account is frozen")
		return
	}
	if h.emailVerificationEnabled() && !user.EmailVerified {
		picmetrics.ObserveAuthAttempt("login", "denied", "email_unverified")
		h.auditAdminLogin(r, user, false, "email_unverified")
		Fail(w, http.StatusForbidden, "email verification required")
		return
	}

	usedRecovery, verr := h.verifySecondFactor(r.Context(), user.ID, strings.TrimSpace(req.Code), strings.TrimSpace(req.RecoveryCode))
	if verr != nil {
		switch {
		case errors.Is(verr, errTOTPLocked):
			picmetrics.ObserveAuthAttempt("login", "denied", "totp_locked")
			h.auditAdminLogin(r, user, false, "totp_locked")
			Fail(w, http.StatusTooManyRequests, "too many failed attempts")
		case errors.Is(verr, errTOTPUnavailable):
			picmetrics.ObserveAuthAttempt("login", "error", "totp_unavailable")
			Fail(w, http.StatusInternalServerError, "two-factor verification unavailable")
		default:
			_ = h.db.IncrementAuthChallengeAttempts(r.Context(), challenge.ID)
			picmetrics.ObserveAuthAttempt("login", "error", "totp_invalid")
			h.auditAdminLogin(r, user, false, "totp_invalid")
			Fail(w, http.StatusUnauthorized, "invalid verification code")
		}
		return
	}

	groupID := domain.PgInt8Val(user.GroupID)
	var tokens *domain.AuthTokens
	err = sqlc.RunInTx(r.Context(), h.pool, func(qtx *sqlc.Queries) error {
		if _, err := qtx.ConsumeAuthChallenge(r.Context(), sqlc.ConsumeAuthChallengeParams{
			ID:       challenge.ID,
			Attempts: totpservice.ChallengeMaxAttempts,
		}); err != nil {
			return err
		}
		var terr error
		tokens, terr = h.generateTokens(r.Context(), qtx, user.ID, domain.UserRole(user.Role), groupID)
		return terr
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			picmetrics.ObserveAuthAttempt("login", "error", "invalid_challenge")
			Fail(w, http.StatusUnauthorized, "invalid or expired challenge")
			return
		}
		picmetrics.ObserveAuthAttempt("login", "error", "token_failed")
		Fail(w, http.StatusInternalServerError, "failed to generate tokens")
		return
	}

	picmetrics.ObserveAuthAttempt("login", "success", picmetrics.ReasonNone)
	h.auditAdminLogin(r, user, true, "")
	if usedRecovery {
		writeAuditLogWithActor(h.db, r, user.ID, "user.totp.recovery_code_used", "user", strconv.FormatInt(user.ID, 10), user.Email, nil)
	}
	writeAuthTokens(w, r, tokens)
}
