-- name: GetUploadStrategy :one
SELECT * FROM strategies WHERE id = $1 FOR SHARE;

-- name: ObjectWriteBusy :one
SELECT (EXISTS (SELECT 1 FROM stored_objects o
    WHERE o.strategy_id = $1 AND o.md5 = $2 AND o.state = 'writing')
    OR EXISTS (SELECT 1 FROM image_cleanup_jobs j
    WHERE j.strategy_id = $1 AND j.md5 = $2 AND j.lease_until > clock_timestamp()))::boolean AS busy;

-- name: FindReusableObject :one
SELECT o.* FROM stored_objects o
WHERE o.strategy_id = $1 AND o.md5 = $2 AND o.sha1 = $3 AND o.size_bytes = $4
    AND o.target_digest = $5
    AND o.state = 'ready'
    AND EXISTS (SELECT 1 FROM images i WHERE i.stored_object_id = o.id)
ORDER BY o.id LIMIT 1;

-- name: ObjectPathTaken :one
SELECT (EXISTS (SELECT 1 FROM stored_objects o WHERE o.strategy_id = $1 AND o.path = $2 AND o.name = $3)
    OR EXISTS (SELECT 1 FROM images i WHERE i.strategy_id = $1 AND COALESCE(NULLIF(i.path,''),'.') = $2 AND i.name = $3)
    OR EXISTS (SELECT 1 FROM image_cleanup_jobs j WHERE j.strategy_id = $1 AND COALESCE(NULLIF(j.path,''),'.') = $2 AND j.name = $3))::boolean AS taken;

-- name: ReserveStoredObject :one
INSERT INTO stored_objects (strategy_id, path, name, md5, sha1, size_bytes, target_digest, state)
VALUES ($1,$2,$3,$4,$5,$6,$7,'writing') RETURNING *;

-- name: ScheduleWriteRecovery :one
INSERT INTO image_cleanup_jobs (image_id, stored_object_id, strategy_id, target_digest, path, name, md5, next_attempt_at)
SELECT nextval('images_id_seq'), id, strategy_id, target_digest, path, name, md5, NOW() + INTERVAL '10 minutes'
FROM stored_objects WHERE id = $1 AND state = 'writing'
RETURNING image_id;

-- name: ExpediteWriteRecovery :execrows
UPDATE image_cleanup_jobs j SET next_attempt_at = NOW()
WHERE j.image_id = $1 AND j.stored_object_id = $2 AND j.lease_until <= NOW()
    AND EXISTS (SELECT 1 FROM stored_objects o WHERE o.id = j.stored_object_id AND o.state = 'writing');

-- name: PublishStoredObject :one
WITH released AS (
    DELETE FROM image_cleanup_jobs
    WHERE image_id = $1 AND stored_object_id = $2 AND lease_until <= clock_timestamp()
        AND next_attempt_at > clock_timestamp()
    RETURNING stored_object_id
)
UPDATE stored_objects o SET state = 'ready' FROM released r
WHERE o.id = r.stored_object_id AND o.state = 'writing' RETURNING o.id;

-- name: RetireStoredObject :exec
UPDATE stored_objects o SET state = 'deleting'
WHERE o.id = $1 AND NOT EXISTS (SELECT 1 FROM images i WHERE i.stored_object_id = o.id);

-- name: ForgetStoredObject :exec
DELETE FROM stored_objects WHERE id = $1 AND state = 'deleting';

-- name: LockUserCapacity :one
SELECT capacity_bytes FROM users WHERE id = $1 FOR NO KEY UPDATE;

-- name: LockGuestCapacity :exec
SELECT pg_advisory_xact_lock(727007::bigint);

-- name: GetStoredObjectTarget :one
SELECT target_digest FROM stored_objects WHERE id = $1;
