// Package totp implements TOTP two-factor authentication primitives:
// key generation, code validation with a ±1 step skew window, and
// recovery-code generation/normalization. It is pure (no DB access).
package totp

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base32"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"image/png"
	"strings"
	"time"

	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"
)

const (
	// ChallengeTTL is how long a login second-step challenge stays valid.
	ChallengeTTL = 5 * time.Minute
	// ChallengeMaxAttempts bounds wrong codes per challenge before it is rejected.
	ChallengeMaxAttempts = 5
	// LockThreshold is the number of failed attempts within LockWindow that locks verification.
	LockThreshold = 10
	// LockWindow is the sliding window for counting failures.
	LockWindow = 15 * time.Minute

	// RecoveryCodeCount is how many recovery codes are issued per batch.
	RecoveryCodeCount = 10
	// recoveryCodeLen is the base32 character count of one code. 16 characters
	// carry 80 bits, which keeps an offline search of a leaked code_hash
	// infeasible (the hash is unsalted SHA-256, so entropy is the only defence).
	recoveryCodeLen = 16
	// PurposeLoginTOTP marks auth challenges created for the login second step.
	PurposeLoginTOTP = "login_totp"

	period  = 30
	digits  = 6
	skew    = 1
	keySize = 20
)

// GenerateKey creates a new TOTP key for the given issuer/account and returns
// the base32 secret, the otpauth:// URL, and a PNG QR code as a data URL.
func GenerateKey(issuer, account string) (secretBase32, otpauthURL, qrPNGDataURL string, err error) {
	key, err := totp.Generate(totp.GenerateOpts{
		Issuer:      issuer,
		AccountName: account,
		Period:      period,
		Digits:      otp.DigitsSix,
		Algorithm:   otp.AlgorithmSHA1,
		SecretSize:  keySize,
	})
	if err != nil {
		return "", "", "", fmt.Errorf("totp: generate key: %w", err)
	}
	img, err := key.Image(256, 256)
	if err != nil {
		return "", "", "", fmt.Errorf("totp: render qr image: %w", err)
	}
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		return "", "", "", fmt.Errorf("totp: encode qr png: %w", err)
	}
	qr := "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())
	return key.Secret(), key.URL(), qr, nil
}

// Validate checks code against the secret for steps t-1, t, t+1 using
// constant-time comparison, and returns the matched step.
func Validate(secret, code string, now time.Time) (step int64, ok bool) {
	code = strings.TrimSpace(code)
	if len(code) != digits {
		return 0, false
	}
	current := now.Unix() / period
	for offset := int64(-skew); offset <= skew; offset++ {
		s := current + offset
		expected, err := totp.GenerateCodeCustom(secret, time.Unix(s*period, 0), totp.ValidateOpts{
			Period:    period,
			Skew:      0,
			Digits:    otp.DigitsSix,
			Algorithm: otp.AlgorithmSHA1,
		})
		if err != nil {
			return 0, false
		}
		if subtle.ConstantTimeCompare([]byte(expected), []byte(code)) == 1 {
			return s, true
		}
	}
	return 0, false
}

var recoveryAlphabet = base32.StdEncoding.WithPadding(base32.NoPadding)

// GenerateRecoveryCodes returns RecoveryCodeCount plaintext codes, each
// displayed as xxxx-xxxx-xxxx-xxxx (lowercase base32, 80 bits of entropy).
func GenerateRecoveryCodes() ([]string, error) {
	codes := make([]string, 0, RecoveryCodeCount)
	for i := 0; i < RecoveryCodeCount; i++ {
		buf := make([]byte, recoveryCodeLen*5/8)
		if _, err := rand.Read(buf); err != nil {
			return nil, fmt.Errorf("totp: generate recovery code: %w", err)
		}
		// 10 random bytes always encode to exactly 16 base32 characters.
		raw := strings.ToLower(recoveryAlphabet.EncodeToString(buf))
		codes = append(codes, groupRecoveryCode(raw))
	}
	return codes, nil
}

// groupRecoveryCode inserts a dash every four characters for readability.
// NormalizeRecoveryCode strips them again, so the grouping is display-only.
func groupRecoveryCode(raw string) string {
	var b strings.Builder
	for i := 0; i < len(raw); i++ {
		if i > 0 && i%4 == 0 {
			b.WriteByte('-')
		}
		b.WriteByte(raw[i])
	}
	return b.String()
}

// NormalizeRecoveryCode lowercases the input and strips dashes and spaces.
func NormalizeRecoveryCode(input string) string {
	input = strings.ToLower(strings.TrimSpace(input))
	input = strings.ReplaceAll(input, "-", "")
	input = strings.ReplaceAll(input, " ", "")
	return input
}

// HashRecoveryCode returns the sha256 hex of the normalized code, the same
// hashing scheme used for refresh tokens.
func HashRecoveryCode(normalized string) string {
	h := sha256.Sum256([]byte(normalized))
	return hex.EncodeToString(h[:])
}
