-- name: EnqueueImageCleanup :exec
INSERT INTO image_cleanup_jobs (image_id, strategy_id, target_digest, path, name, md5)
VALUES ($1, $2, $3, $4, $5, $6);

-- name: ListDueImageCleanups :many
SELECT image_id FROM image_cleanup_jobs
WHERE next_attempt_at <= NOW()
ORDER BY next_attempt_at, image_id
LIMIT $1;

-- name: ClaimImageCleanup :one
SELECT * FROM image_cleanup_jobs
WHERE image_id = $1 AND next_attempt_at <= NOW()
FOR UPDATE SKIP LOCKED;

-- name: RetryImageCleanup :exec
UPDATE image_cleanup_jobs
SET attempts = attempts + 1,
    next_attempt_at = clock_timestamp() + make_interval(mins => LEAST(60, 1 << LEAST(attempts, 6)))
WHERE image_id = $1;

-- name: CompleteImageCleanup :exec
DELETE FROM image_cleanup_jobs WHERE image_id = $1;

-- name: HasImageCleanupByStrategy :one
SELECT EXISTS (SELECT 1 FROM image_cleanup_jobs WHERE strategy_id = $1);

-- name: LockImageObject :exec
SELECT pg_advisory_xact_lock(727006, hashtext(sqlc.arg(object_key)::text));

-- name: ImageCleanupReferences :one
SELECT
    EXISTS (SELECT 1 FROM images i WHERE i.strategy_id = sqlc.arg(strategy_id)
            AND i.name = sqlc.arg(name)
            AND COALESCE(NULLIF(i.path, ''), '.') = COALESCE(NULLIF(sqlc.arg(path)::text, ''), '.')) AS original,
    EXISTS (SELECT 1 FROM images i WHERE i.strategy_id = sqlc.arg(strategy_id)
            AND i.md5 = sqlc.arg(md5)) AS thumbnail,
    EXISTS (SELECT 1 FROM images i WHERE i.md5 = sqlc.arg(md5)) AS legacy;

-- name: CountPendingImageCleanups :one
SELECT COUNT(*) FROM image_cleanup_jobs;
