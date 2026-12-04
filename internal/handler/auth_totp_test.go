package handler_test

import (
	"fmt"
	"net/http"
	"sync/atomic"
	"testing"
	"time"

	"github.com/atbeta/picfast/internal/domain"
	"github.com/atbeta/picfast/internal/testutil"
	pqtotp "github.com/pquerna/otp/totp"
)

var totpTestIPCounter atomic.Int64

// uniqueIPReq isolates rate-limiter buckets per request.
func uniqueIPReq(t *testing.T, method, path string, body interface{}) *http.Request {
	t.Helper()
	req := newJSONReq(t, method, path, body)
	n := totpTestIPCounter.Add(1)
	req.RemoteAddr = fmt.Sprintf("10.200.%d.%d:12345", n/256%256, n%256)
	return req
}

func totpCode(t *testing.T, secret string) string {
	t.Helper()
	return totpCodeAt(t, secret, 0)
}

// totpCodeAt generates a code offset by steps*30s from now. The validator
// accepts ±1 step of skew, so offset +1 yields a fresh, unused step right
// after enrollment consumed the current one.
func totpCodeAt(t *testing.T, secret string, steps int) string {
	t.Helper()
	code, err := pqtotp.GenerateCode(secret, time.Now().Add(time.Duration(steps)*30*time.Second))
	if err != nil {
		t.Fatalf("generate totp code: %v", err)
	}
	return code
}

func setupPendingTOTP(t *testing.T, env *testEnv, userID int64, role domain.UserRole, groupID int64, password string) string {
	t.Helper()
	req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/setup", map[string]string{"password": password}, userID, role, groupID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("setup status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	secret, _ := data["secret"].(string)
	if secret == "" {
		t.Fatalf("missing secret in setup response: %v", data)
	}
	if data["otpauth_url"] == nil || data["qr_code"] == nil {
		t.Fatalf("missing otpauth_url/qr_code: %v", data)
	}
	return secret
}

func enableTOTP(t *testing.T, env *testEnv, userID int64, role domain.UserRole, groupID int64, secret string) []string {
	t.Helper()
	req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/enable", map[string]string{"code": totpCode(t, secret)}, userID, role, groupID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("enable status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	rawCodes, ok := data["recovery_codes"].([]interface{})
	if !ok || len(rawCodes) != 10 {
		t.Fatalf("expected 10 recovery codes, got %v", data["recovery_codes"])
	}
	codes := make([]string, 0, len(rawCodes))
	for _, c := range rawCodes {
		codes = append(codes, c.(string))
	}
	return codes
}

func loginChallenge(t *testing.T, env *testEnv, email, password string) string {
	t.Helper()
	req := uniqueIPReq(t, http.MethodPost, "/api/v1/auth/login", map[string]string{"email": email, "password": password})
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("login status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	if data["totp_required"] != true {
		t.Fatalf("expected totp_required, got %v", data)
	}
	token, _ := data["challenge_token"].(string)
	if token == "" {
		t.Fatalf("missing challenge_token: %v", data)
	}
	if data["access_token"] != nil || data["refresh_token"] != nil {
		t.Fatalf("tokens must not be issued at step 1: %v", data)
	}
	for _, c := range rec.Result().Cookies() {
		if c.Name == "picfast_token" && c.Value != "" {
			t.Fatal("picfast_token cookie must not be set at step 1")
		}
	}
	return token
}

func verifyLoginTOTP(t *testing.T, env *testEnv, body map[string]string) (int, map[string]interface{}) {
	t.Helper()
	req := uniqueIPReq(t, http.MethodPost, "/api/v1/auth/login/totp", body)
	rec := doReq(env.Router, req)
	var data map[string]interface{}
	if rec.Code == http.StatusOK {
		data = respDataMap(t, parseResp(t, rec))
	}
	return rec.Code, data
}

func TestLoginWithoutTOTPUnchanged(t *testing.T) {
	env := newTestEnv(t)
	env.seedSetup(t)

	req := uniqueIPReq(t, http.MethodPost, "/api/v1/auth/login", map[string]string{
		"email": "test@example.com", "password": "password123",
	})
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	if data["access_token"] == nil || data["refresh_token"] == nil {
		t.Fatalf("missing tokens: %v", data)
	}
	if _, ok := data["totp_required"]; ok {
		t.Fatalf("totp_required key must not appear: %v", data)
	}
}

func TestTOTPSetupEnableFlow(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	normalUser := testutil.SeedUser(t, env.DB, group.ID, "user2@example.com", "password123", string(domain.RoleUser))

	// create a refresh token for the admin so we can verify revocation on enable
	loginReq := uniqueIPReq(t, http.MethodPost, "/api/v1/auth/login", map[string]string{"email": "admin@example.com", "password": "password123"})
	if rec := doReq(env.Router, loginReq); rec.Code != http.StatusOK {
		t.Fatalf("admin login failed: %s", rec.Body.String())
	}

	t.Run("non-admin setup forbidden", func(t *testing.T) {
		req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/setup", map[string]string{"password": "password123"}, normalUser.ID, domain.RoleUser, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("status = %d, want 403; body: %s", rec.Code, rec.Body.String())
		}
	})

	t.Run("wrong password", func(t *testing.T) {
		req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/setup", map[string]string{"password": "wrongpass"}, admin.ID, domain.RoleAdmin, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("status = %d, want 401", rec.Code)
		}
	})

	t.Run("setup and enable", func(t *testing.T) {
		secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")

		// wrong code → 400
		req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/enable", map[string]string{"code": "000000"}, admin.ID, domain.RoleAdmin, group.ID)
		rec := doReq(env.Router, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("enable wrong code status = %d, want 400", rec.Code)
		}

		codes := enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)
		if len(codes) != 10 {
			t.Fatalf("expected 10 recovery codes")
		}

		// refresh tokens revoked
		var n int
		if err := env.Pool.QueryRow(t.Context(), "SELECT COUNT(*) FROM refresh_tokens WHERE user_id = $1", admin.ID).Scan(&n); err != nil {
			t.Fatalf("count refresh tokens: %v", err)
		}
		if n != 0 {
			t.Fatalf("expected refresh tokens deleted, got %d", n)
		}

		// second setup → 409
		req = env.authReq(t, http.MethodPost, "/api/v1/auth/totp/setup", map[string]string{"password": "password123"}, admin.ID, domain.RoleAdmin, group.ID)
		rec = doReq(env.Router, req)
		if rec.Code != http.StatusConflict {
			t.Fatalf("second setup status = %d, want 409; body: %s", rec.Code, rec.Body.String())
		}
	})
}

func TestTOTPLoginVerifyAndReplay(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	challenge := loginChallenge(t, env, "admin@example.com", "password123")

	code := totpCodeAt(t, secret, 1)
	status, data := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": code})
	if status != http.StatusOK {
		t.Fatalf("verify status = %d, want 200", status)
	}
	if data["access_token"] == nil || data["refresh_token"] == nil {
		t.Fatalf("missing tokens after verify: %v", data)
	}

	// reusing the same challenge → 401
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": totpCode(t, secret)})
	if status != http.StatusUnauthorized {
		t.Fatalf("reused challenge status = %d, want 401", status)
	}

	// same code with a fresh challenge → 401 (replay guard)
	challenge2 := loginChallenge(t, env, "admin@example.com", "password123")
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge2, "code": code})
	if status != http.StatusUnauthorized {
		t.Fatalf("replay status = %d, want 401", status)
	}

	// bogus challenge → 401
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": "deadbeef", "code": totpCode(t, secret)})
	if status != http.StatusUnauthorized {
		t.Fatalf("bogus challenge status = %d, want 401", status)
	}
}

func TestTOTPChallengeAttemptLimit(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	challenge := loginChallenge(t, env, "admin@example.com", "password123")
	for i := 0; i < 5; i++ {
		status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": "000000"})
		if status != http.StatusUnauthorized {
			t.Fatalf("wrong code attempt %d status = %d, want 401", i, status)
		}
	}
	// 6th attempt: even the correct code is rejected
	status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": totpCode(t, secret)})
	if status != http.StatusUnauthorized {
		t.Fatalf("exhausted challenge status = %d, want 401", status)
	}
}

func TestTOTPPerUserLockout(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	// 10 failures spread across 5 challenges (2 per challenge)
	for c := 0; c < 5; c++ {
		challenge := loginChallenge(t, env, "admin@example.com", "password123")
		for i := 0; i < 2; i++ {
			status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": "000000"})
			if status != http.StatusUnauthorized {
				t.Fatalf("challenge %d wrong code status = %d, want 401", c, status)
			}
		}
	}

	challenge := loginChallenge(t, env, "admin@example.com", "password123")
	status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": totpCode(t, secret)})
	if status != http.StatusTooManyRequests {
		t.Fatalf("locked status = %d, want 429", status)
	}
}

func TestTOTPRecoveryCodes(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	codes := enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	// recovery code logs in once
	challenge := loginChallenge(t, env, "admin@example.com", "password123")
	status, data := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "recovery_code": codes[0]})
	if status != http.StatusOK {
		t.Fatalf("recovery login status = %d, want 200", status)
	}
	if data["access_token"] == nil {
		t.Fatal("missing access token")
	}

	// second use fails
	challenge = loginChallenge(t, env, "admin@example.com", "password123")
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "recovery_code": codes[0]})
	if status != http.StatusUnauthorized {
		t.Fatalf("recovery reuse status = %d, want 401", status)
	}

	// corrupt the ciphertext (simulated jwt.secret rotation): recovery still works
	if _, err := env.Pool.Exec(t.Context(), "UPDATE user_totp SET secret_ciphertext = $1 WHERE user_id = $2", []byte("corrupted-ciphertext"), admin.ID); err != nil {
		t.Fatalf("corrupt ciphertext: %v", err)
	}
	challenge = loginChallenge(t, env, "admin@example.com", "password123")
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "recovery_code": codes[1]})
	if status != http.StatusOK {
		t.Fatalf("recovery after rotation status = %d, want 200", status)
	}

	// but a TOTP code now returns 500
	challenge = loginChallenge(t, env, "admin@example.com", "password123")
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": totpCode(t, secret)})
	if status != http.StatusInternalServerError {
		t.Fatalf("totp after rotation status = %d, want 500", status)
	}
}

func TestTOTPFrozenUserBetweenSteps(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	challenge := loginChallenge(t, env, "admin@example.com", "password123")
	if _, err := env.Pool.Exec(t.Context(), "UPDATE users SET status = 0 WHERE id = $1", admin.ID); err != nil {
		t.Fatalf("freeze user: %v", err)
	}
	status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "code": totpCode(t, secret)})
	if status != http.StatusForbidden {
		t.Fatalf("frozen user status = %d, want 403", status)
	}
}

func TestTOTPDisable(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	// disable without valid code fails
	req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/disable", map[string]string{"code": "000000"}, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code == http.StatusOK {
		t.Fatalf("disable with wrong code should fail")
	}

	// disable with valid code succeeds
	req = env.authReq(t, http.MethodPost, "/api/v1/auth/totp/disable", map[string]string{"code": totpCodeAt(t, secret, 1)}, admin.ID, domain.RoleAdmin, group.ID)
	rec = doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("disable status = %d; body: %s", rec.Code, rec.Body.String())
	}

	// login returns tokens directly afterwards
	req2 := uniqueIPReq(t, http.MethodPost, "/api/v1/auth/login", map[string]string{"email": "admin@example.com", "password": "password123"})
	rec2 := doReq(env.Router, req2)
	if rec2.Code != http.StatusOK {
		t.Fatalf("login status = %d", rec2.Code)
	}
	data := respDataMap(t, parseResp(t, rec2))
	if data["access_token"] == nil {
		t.Fatalf("expected direct tokens after disable: %v", data)
	}
	if _, ok := data["totp_required"]; ok {
		t.Fatalf("unexpected totp_required after disable")
	}
}

func TestTOTPRegenerateRecoveryCodes(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))
	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	codes := enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	req := env.authReq(t, http.MethodPost, "/api/v1/auth/totp/recovery-codes", map[string]string{"code": totpCodeAt(t, secret, 1)}, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("regenerate status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	rawCodes, ok := data["recovery_codes"].([]interface{})
	if !ok || len(rawCodes) != 10 {
		t.Fatalf("expected 10 new recovery codes")
	}
	newCode := rawCodes[0].(string)

	// old codes no longer work
	challenge := loginChallenge(t, env, "admin@example.com", "password123")
	status, _ := verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "recovery_code": codes[0]})
	if status != http.StatusUnauthorized {
		t.Fatalf("old recovery code status = %d, want 401", status)
	}

	// new codes work
	challenge = loginChallenge(t, env, "admin@example.com", "password123")
	status, _ = verifyLoginTOTP(t, env, map[string]string{"challenge_token": challenge, "recovery_code": newCode})
	if status != http.StatusOK {
		t.Fatalf("new recovery code status = %d, want 200", status)
	}
}

func TestTOTPStatus(t *testing.T) {
	env := newTestEnv(t)
	group, _, _ := env.seedSetup(t)
	admin := testutil.SeedUser(t, env.DB, group.ID, "admin@example.com", "password123", string(domain.RoleAdmin))

	req := env.authReq(t, http.MethodGet, "/api/v1/auth/totp", nil, admin.ID, domain.RoleAdmin, group.ID)
	rec := doReq(env.Router, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d; body: %s", rec.Code, rec.Body.String())
	}
	data := respDataMap(t, parseResp(t, rec))
	if data["enabled"] != false || data["available"] != true {
		t.Fatalf("unexpected status: %v", data)
	}

	secret := setupPendingTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, "password123")
	enableTOTP(t, env, admin.ID, domain.RoleAdmin, group.ID, secret)

	req = env.authReq(t, http.MethodGet, "/api/v1/auth/totp", nil, admin.ID, domain.RoleAdmin, group.ID)
	rec = doReq(env.Router, req)
	data = respDataMap(t, parseResp(t, rec))
	if data["enabled"] != true {
		t.Fatalf("expected enabled: %v", data)
	}
	if data["recovery_codes_remaining"].(float64) != 10 {
		t.Fatalf("expected 10 remaining codes: %v", data)
	}
}
