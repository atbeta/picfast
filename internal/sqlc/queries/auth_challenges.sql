-- name: CreateAuthChallenge :one
INSERT INTO auth_challenges (user_id, token_hash, purpose, expires_at)
VALUES ($1, $2, $3, $4)
RETURNING *;

-- name: GetAuthChallengeByHash :one
SELECT * FROM auth_challenges WHERE token_hash = $1 AND purpose = $2;

-- name: ConsumeAuthChallenge :one
UPDATE auth_challenges
SET consumed_at = NOW()
WHERE id = $1 AND consumed_at IS NULL AND expires_at > NOW() AND attempts < $2
RETURNING *;

-- name: IncrementAuthChallengeAttempts :exec
UPDATE auth_challenges
SET attempts = attempts + 1
WHERE id = $1;

-- name: DeleteAuthChallengesByUser :exec
DELETE FROM auth_challenges WHERE user_id = $1;

-- name: DeleteOldAuthChallenges :execrows
DELETE FROM auth_challenges
WHERE expires_at < NOW() - INTERVAL '1 day';
