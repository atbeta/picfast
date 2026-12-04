-- name: GetUserTOTP :one
SELECT * FROM user_totp WHERE user_id = $1;

-- name: UpsertUserTOTPPending :one
INSERT INTO user_totp (user_id, secret_ciphertext)
VALUES ($1, $2)
ON CONFLICT (user_id) DO UPDATE
SET secret_ciphertext = EXCLUDED.secret_ciphertext,
    failed_attempts = 0,
    last_failed_at = NULL,
    updated_at = NOW()
WHERE user_totp.enabled_at IS NULL
RETURNING *;

-- name: EnableUserTOTP :one
UPDATE user_totp
SET enabled_at = NOW(),
    last_used_step = $2,
    failed_attempts = 0,
    last_failed_at = NULL,
    updated_at = NOW()
WHERE user_id = $1 AND enabled_at IS NULL
RETURNING *;

-- name: DeleteUserTOTP :exec
DELETE FROM user_totp WHERE user_id = $1;

-- name: ConsumeUserTOTPStep :execrows
UPDATE user_totp
SET last_used_step = $2,
    failed_attempts = 0,
    last_failed_at = NULL,
    updated_at = NOW()
WHERE user_id = $1
  AND enabled_at IS NOT NULL
  AND (last_used_step IS NULL OR last_used_step < $2);

-- name: IncrementUserTOTPFailure :exec
UPDATE user_totp
SET failed_attempts = CASE
        WHEN last_failed_at IS NULL OR last_failed_at < NOW() - INTERVAL '15 minutes' THEN 1
        ELSE failed_attempts + 1
    END,
    last_failed_at = NOW(),
    updated_at = NOW()
WHERE user_id = $1;

-- name: ResetUserTOTPFailures :exec
UPDATE user_totp
SET failed_attempts = 0,
    last_failed_at = NULL,
    updated_at = NOW()
WHERE user_id = $1;

-- name: DeleteUserRecoveryCodes :exec
DELETE FROM user_recovery_codes WHERE user_id = $1;

-- name: CreateUserRecoveryCode :exec
INSERT INTO user_recovery_codes (user_id, code_hash)
VALUES ($1, $2);

-- name: UseUserRecoveryCode :one
UPDATE user_recovery_codes
SET used_at = NOW()
WHERE user_id = $1 AND code_hash = $2 AND used_at IS NULL
RETURNING id;

-- name: CountUnusedUserRecoveryCodes :one
SELECT COUNT(*) FROM user_recovery_codes
WHERE user_id = $1 AND used_at IS NULL;
