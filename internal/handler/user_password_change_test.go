package handler_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/sqlc"
	"github.com/jackc/pgx/v5/pgtype"
)

// tokenField pulls a string field out of a token response body.
func tokenField(t *testing.T, rec *httptest.ResponseRecorder, key string) string {
	t.Helper()
	data := respDataMap(t, parseResp(t, rec))
	v, ok := data[key].(string)
	if !ok || v == "" {
		t.Fatalf("response has no %s: %s", key, rec.Body.String())
	}
	return v
}

func requireClearedCookie(t *testing.T, rec *httptest.ResponseRecorder, name string) {
	t.Helper()
	cookies := rec.Result().Cookies()
	var found *http.Cookie
	for _, cookie := range cookies {
		if cookie.Name == name {
			found = cookie
			break
		}
	}
	if found == nil {
		t.Fatalf("missing %s clearing cookie", name)
	}
	if found.Value != "" && found.MaxAge >= 0 {
		t.Fatalf("%s cookie is not cleared: value=%q max_age=%d", name, found.Value, found.MaxAge)
	}
}

func loginAs(t *testing.T, env *testEnv, email, password string) *httptest.ResponseRecorder {
	t.Helper()
	rec := doReq(env.Router, newJSONReq(t, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"email":    email,
		"password": password,
	}))
	if rec.Code != http.StatusOK {
		t.Fatalf("login status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}
	return rec
}

// A leaked access token or a stored-XSS payload must not be enough to take the
// account over: changing the password requires proving the current one.
func TestUpdateProfilePasswordRequiresCurrentPassword(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)

	withoutCurrent := doReq(env.Router, env.authReq(t, http.MethodPut, "/api/v1/users/me", map[string]string{
		"password": "brandnewpassword",
	}, user.ID, domain.RoleUser, group.ID))
	if withoutCurrent.Code != http.StatusForbidden {
		t.Fatalf("status without current password = %d, want 403; body: %s", withoutCurrent.Code, withoutCurrent.Body.String())
	}

	wrongCurrent := doReq(env.Router, env.authReq(t, http.MethodPut, "/api/v1/users/me", map[string]string{
		"password":         "brandnewpassword",
		"current_password": "not-the-password",
	}, user.ID, domain.RoleUser, group.ID))
	if wrongCurrent.Code != http.StatusForbidden {
		t.Fatalf("status with wrong current password = %d, want 403; body: %s", wrongCurrent.Code, wrongCurrent.Body.String())
	}

	// The original password must still work after both rejections.
	loginAs(t, env, "test@example.com", "password123")

	ok := doReq(env.Router, env.authReq(t, http.MethodPut, "/api/v1/users/me", map[string]string{
		"password":         "brandnewpassword",
		"current_password": "password123",
	}, user.ID, domain.RoleUser, group.ID))
	if ok.Code != http.StatusOK {
		t.Fatalf("status with correct current password = %d, want 200; body: %s", ok.Code, ok.Body.String())
	}
	requireClearedCookie(t, ok, "picfast_token")
	requireClearedCookie(t, ok, "picfast_refresh")

	data := respDataMap(t, parseResp(t, ok))
	if data["reauth_required"] != true {
		t.Errorf("reauth_required = %v, want true", data["reauth_required"])
	}

	loginAs(t, env, "test@example.com", "brandnewpassword")
}

// A password change has to end every other session, otherwise an attacker who
// already holds a refresh token keeps access for the full 7-day refresh TTL.
func TestUpdateProfilePasswordRevokesRefreshTokens(t *testing.T) {
	env := newTestEnv(t)
	group, _, user := env.seedSetup(t)

	refreshToken := tokenField(t, loginAs(t, env, "test@example.com", "password123"), "refresh_token")

	rec := doReq(env.Router, env.authReq(t, http.MethodPut, "/api/v1/users/me", map[string]string{
		"password":         "brandnewpassword",
		"current_password": "password123",
	}, user.ID, domain.RoleUser, group.ID))
	if rec.Code != http.StatusOK {
		t.Fatalf("password change status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	refreshRec := doReq(env.Router, newJSONReq(t, http.MethodPost, "/api/v1/auth/refresh", map[string]string{
		"refresh_token": refreshToken,
	}))
	if refreshRec.Code != http.StatusUnauthorized {
		t.Fatalf("refresh after password change = %d, want 401; body: %s", refreshRec.Code, refreshRec.Body.String())
	}
}

// Accounts created through OAuth have no password, so there is nothing to
// re-verify: they must still be able to set one.
func TestUpdateProfileOAuthAccountCanSetPassword(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)

	settings, _ := json.Marshal(domain.UserSettings{})
	oauthUser, err := env.DB.CreateUser(t.Context(), sqlc.CreateUserParams{
		GroupID:       domain.PgInt8(group.ID),
		Email:         "oauth@example.com",
		Password:      pgtype.Text{}, // no password, as created by the OAuth flow
		Name:          "oauth",
		Role:          string(domain.RoleUser),
		CapacityBytes: 524288000,
		Settings:      settings,
		Status:        int16(domain.UserStatusActive),
		EmailVerified: true,
		RegisteredIp:  "127.0.0.1",
	})
	if err != nil {
		t.Fatalf("create oauth user: %v", err)
	}

	rec := doReq(env.Router, env.authReq(t, http.MethodPut, "/api/v1/users/me", map[string]string{
		"password": "brandnewpassword",
	}, oauthUser.ID, domain.RoleUser, group.ID))
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body: %s", rec.Code, rec.Body.String())
	}

	loginAs(t, env, "oauth@example.com", "brandnewpassword")
}
