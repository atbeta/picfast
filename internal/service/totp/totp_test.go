package totp

import (
	"strings"
	"testing"
	"time"

	pqtotp "github.com/pquerna/otp/totp"
)

func testSecret(t *testing.T) string {
	t.Helper()
	secret, _, _, err := GenerateKey("PicFast", "user@example.com")
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	return secret
}

func TestGenerateKey(t *testing.T) {
	secret, url, qr, err := GenerateKey("PicFast", "user@example.com")
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	if len(secret) == 0 {
		t.Fatal("empty secret")
	}
	if !strings.HasPrefix(url, "otpauth://totp/") {
		t.Fatalf("unexpected otpauth url: %s", url)
	}
	if !strings.Contains(url, "PicFast") {
		t.Fatalf("issuer missing from url: %s", url)
	}
	if !strings.HasPrefix(qr, "data:image/png;base64,") {
		t.Fatalf("qr is not a png data url")
	}
}

func TestValidateCurrentStep(t *testing.T) {
	secret := testSecret(t)
	now := time.Now()
	code, err := pqtotp.GenerateCode(secret, now)
	if err != nil {
		t.Fatalf("generate code: %v", err)
	}
	step, ok := Validate(secret, code, now)
	if !ok {
		t.Fatal("expected valid code")
	}
	if step != now.Unix()/30 {
		t.Fatalf("unexpected step: got %d want %d", step, now.Unix()/30)
	}
}

func TestValidateSkewWindow(t *testing.T) {
	secret := testSecret(t)
	now := time.Now()
	for _, offset := range []int64{-1, 1} {
		at := time.Unix((now.Unix()/30+offset)*30+15, 0)
		code, err := pqtotp.GenerateCode(secret, at)
		if err != nil {
			t.Fatalf("generate code: %v", err)
		}
		step, ok := Validate(secret, code, now)
		if !ok {
			t.Fatalf("expected valid code at offset %d", offset)
		}
		if step != at.Unix()/30 {
			t.Fatalf("offset %d: got step %d want %d", offset, step, at.Unix()/30)
		}
	}
}

func TestValidateRejectsOutsideWindow(t *testing.T) {
	secret := testSecret(t)
	now := time.Now()
	at := time.Unix((now.Unix()/30-2)*30+15, 0)
	code, err := pqtotp.GenerateCode(secret, at)
	if err != nil {
		t.Fatalf("generate code: %v", err)
	}
	if _, ok := Validate(secret, code, now); ok {
		t.Fatal("expected rejection for step outside skew window")
	}
}

func TestValidateRejectsGarbage(t *testing.T) {
	secret := testSecret(t)
	if _, ok := Validate(secret, "abcdef", time.Now()); ok {
		t.Fatal("expected rejection for non-numeric code")
	}
	if _, ok := Validate(secret, "123", time.Now()); ok {
		t.Fatal("expected rejection for short code")
	}
}

func TestRecoveryCodes(t *testing.T) {
	codes, err := GenerateRecoveryCodes()
	if err != nil {
		t.Fatalf("generate recovery codes: %v", err)
	}
	if len(codes) != RecoveryCodeCount {
		t.Fatalf("got %d codes, want %d", len(codes), RecoveryCodeCount)
	}
	seen := map[string]bool{}
	for _, c := range codes {
		if len(c) != 19 || c[4] != '-' || c[9] != '-' || c[14] != '-' {
			t.Fatalf("bad format: %q", c)
		}
		if normalized := NormalizeRecoveryCode(c); len(normalized) != 16 {
			t.Fatalf("expected 16 base32 characters (80 bits), got %d in %q", len(normalized), c)
		}
		if c != strings.ToLower(c) {
			t.Fatalf("not lowercase: %q", c)
		}
		if seen[c] {
			t.Fatalf("duplicate code: %q", c)
		}
		seen[c] = true
	}
}

func TestNormalizeRecoveryCode(t *testing.T) {
	cases := map[string]string{
		// Legacy 10-character codes keep working after the entropy bump.
		"abcde-fghij":    "abcdefghij",
		"ABCDE-FGHIJ":    "abcdefghij",
		"abcde fghij":    "abcdefghij",
		"  abcde-fghij ": "abcdefghij",
		// Current 16-character codes.
		"abcd-efgh-ijkl-mnop": "abcdefghijklmnop",
		"ABCD-EFGH-IJKL-MNOP": "abcdefghijklmnop",
		"abcd efgh ijkl mnop": "abcdefghijklmnop",
	}
	for in, want := range cases {
		if got := NormalizeRecoveryCode(in); got != want {
			t.Errorf("NormalizeRecoveryCode(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestHashRecoveryCodeStable(t *testing.T) {
	if HashRecoveryCode("abcdefghij") != HashRecoveryCode("abcdefghij") {
		t.Fatal("hash not stable")
	}
	if HashRecoveryCode("abcdefghij") == HashRecoveryCode("abcdefghik") {
		t.Fatal("hash collision on distinct inputs")
	}
	if len(HashRecoveryCode("abcdefghij")) != 64 {
		t.Fatal("expected sha256 hex length 64")
	}
}
