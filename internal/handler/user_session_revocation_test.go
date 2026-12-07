package handler_test

import (
	"net/http"
	"strconv"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
)

// Freezing an account has to actually end its access. Access tokens are
// validated from claims alone, so without revoking refresh tokens the frozen
// user could keep renewing indefinitely.
func TestFreezeUserRevokesSessions(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))

	refreshToken := tokenField(t, loginAs(t, env, "test@example.com", "password123"), "refresh_token")

	freezeRec := doReq(env.Router, env.authReq(t, http.MethodPut,
		"/api/v1/admin/users/"+strconv.FormatInt(user.ID, 10),
		map[string]int16{"status": int16(domain.UserStatusFrozen)},
		admin.ID, domain.RoleAdmin, group.ID))
	if freezeRec.Code != http.StatusOK {
		t.Fatalf("freeze status = %d, want 200; body: %s", freezeRec.Code, freezeRec.Body.String())
	}

	refreshRec := doReq(env.Router, newJSONReq(t, http.MethodPost, "/api/v1/auth/refresh", map[string]string{
		"refresh_token": refreshToken,
	}))
	if refreshRec.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after freeze = %d, want 401; body: %s", refreshRec.Code, refreshRec.Body.String())
	}
}

// Tokens that survived a failed revocation must not be renewable either: this
// isolates the status check inside Refresh, bypassing the admin handler.
func TestRefreshRejectsFrozenUser(t *testing.T) {
	env := newTestEnv(t)
	_, _, user := env.seedSetup(t)

	refreshToken := tokenField(t, loginAs(t, env, "test@example.com", "password123"), "refresh_token")

	if _, err := env.Pool.Exec(t.Context(),
		"UPDATE users SET status = $2 WHERE id = $1", user.ID, int16(domain.UserStatusFrozen)); err != nil {
		t.Fatalf("freeze user in db: %v", err)
	}

	refreshRec := doReq(env.Router, newJSONReq(t, http.MethodPost, "/api/v1/auth/refresh", map[string]string{
		"refresh_token": refreshToken,
	}))
	if refreshRec.Code != http.StatusForbidden {
		t.Fatalf("refresh for frozen user = %d, want 403; body: %s", refreshRec.Code, refreshRec.Body.String())
	}
}
