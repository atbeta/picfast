-- name: EnqueueImageCleanup :exec
INSERT INTO image_cleanup_jobs (image_id, strategy_id, target_digest, path, name, md5, stored_object_id)
VALUES ($1, $2, $3, $4, $5, $6, $7);

-- name: ListDueImageCleanups :many
SELECT image_id FROM image_cleanup_jobs
WHERE next_attempt_at <= NOW() AND lease_until <= NOW()
ORDER BY next_attempt_at, image_id
LIMIT $1;

-- name: ClaimImageCleanup :one
UPDATE image_cleanup_jobs SET lease_until = clock_timestamp() + interval '1 minute'
WHERE image_id IN (SELECT j.image_id FROM image_cleanup_jobs j
    WHERE j.image_id = $1 AND next_attempt_at <= NOW() AND lease_until <= NOW()
    FOR UPDATE SKIP LOCKED)
RETURNING *;

-- name: ReleaseImageCleanup :exec
UPDATE image_cleanup_jobs SET lease_until = 'epoch'
WHERE image_id = $1 AND lease_until = $2;

-- name: RetryImageCleanup :execrows
UPDATE image_cleanup_jobs
SET attempts = attempts + 1, lease_until = 'epoch',
    next_attempt_at = clock_timestamp() + make_interval(mins => LEAST(60, 1 << LEAST(attempts, 6)))
WHERE image_id = $1 AND lease_until = $2;

-- name: CompleteImageCleanup :execrows
DELETE FROM image_cleanup_jobs WHERE image_id = $1 AND lease_until = $2;

-- name: HasImageCleanupByStrategy :one
SELECT EXISTS (SELECT 1 FROM image_cleanup_jobs WHERE strategy_id = $1);

-- name: LockImageObject :exec
SELECT pg_advisory_xact_lock(727006, hashtext(sqlc.arg(object_key)::text));

-- name: ImageCleanupReferences :one
SELECT
    (EXISTS (SELECT 1 FROM images i WHERE i.strategy_id = sqlc.arg(strategy_id)
            AND i.name = sqlc.arg(name)
            AND COALESCE(NULLIF(i.path, ''), '.') = COALESCE(NULLIF(sqlc.arg(path)::text, ''), '.'))
     OR EXISTS (SELECT 1 FROM stored_objects o WHERE o.strategy_id = sqlc.arg(strategy_id)
            AND o.path = COALESCE(NULLIF(sqlc.arg(path)::text, ''), '.') AND o.name = sqlc.arg(name)
            AND o.id IS DISTINCT FROM sqlc.narg(stored_object_id)::bigint))::boolean AS original,
    (EXISTS (SELECT 1 FROM images i WHERE i.strategy_id = sqlc.arg(strategy_id)
            AND i.md5 = sqlc.arg(md5))
     OR EXISTS (SELECT 1 FROM stored_objects o WHERE o.strategy_id = sqlc.arg(strategy_id)
            AND o.md5 = sqlc.arg(md5) AND o.state = 'writing'))::boolean AS thumbnail,
    (EXISTS (SELECT 1 FROM images i WHERE i.md5 = sqlc.arg(md5))
     OR EXISTS (SELECT 1 FROM stored_objects o WHERE o.md5 = sqlc.arg(md5) AND o.state = 'writing'))::boolean AS legacy;

-- name: CountPendingImageCleanups :one
SELECT COUNT(*) FROM image_cleanup_jobs j
WHERE NOT EXISTS (SELECT 1 FROM stored_objects o WHERE o.id = j.stored_object_id AND o.state = 'writing'
    AND j.next_attempt_at > NOW());
