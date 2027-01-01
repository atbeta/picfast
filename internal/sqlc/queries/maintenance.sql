-- name: GetJobBacklog :many
-- A future write-recovery reservation protects an in-progress upload.
-- Match CountPendingImageCleanups, including retries during backoff.
SELECT 'image_cleanup'::text AS queue, count(*) AS pending,
       count(*) FILTER (WHERE j.next_attempt_at <= now() AND j.lease_until <= now()) AS due,
       count(*) FILTER (WHERE j.attempts > 0) AS retrying,
       greatest(0, floor(extract(epoch FROM now() - min(j.created_at))))::bigint AS oldest_seconds
FROM image_cleanup_jobs j
WHERE NOT EXISTS (SELECT 1 FROM stored_objects o WHERE o.id = j.stored_object_id
                  AND o.state = 'writing' AND j.next_attempt_at > now())
UNION ALL
SELECT 'outbox', count(*), count(*), 0,
       greatest(0, floor(extract(epoch FROM now() - min(created_at))))::bigint
FROM outbox_events WHERE status = 'pending'
UNION ALL
SELECT 'webhook', count(*), count(*) FILTER (WHERE next_retry_at <= now()),
       count(*) FILTER (WHERE status = 'retrying'),
       greatest(0, floor(extract(epoch FROM now() - min(created_at))))::bigint
FROM webhook_deliveries WHERE status IN ('pending', 'retrying')
UNION ALL
SELECT 'expired_images', count(*), count(*), 0,
       greatest(0, floor(extract(epoch FROM now() - min(expires_at))))::bigint
FROM images WHERE expires_at <= now();

-- name: CheckDataConsistency :many
-- One statement gives all checks the same PostgreSQL snapshot. Only return
-- aggregate counts and a bounded set of IDs, never image names or storage paths.
WITH findings AS (
    SELECT 'user_image_count'::text AS code, u.id AS entity_id
    FROM users u LEFT JOIN (
        SELECT user_id, count(*) AS actual FROM images GROUP BY user_id
    ) i ON i.user_id = u.id
    WHERE u.image_num <> coalesce(i.actual, 0)
    UNION ALL
    SELECT 'user_album_count', u.id
    FROM users u LEFT JOIN (
        SELECT user_id, count(*) AS actual FROM albums GROUP BY user_id
    ) a ON a.user_id = u.id
    WHERE u.album_num <> coalesce(a.actual, 0)
    UNION ALL
    SELECT 'album_image_count', a.id
    FROM albums a LEFT JOIN (
        SELECT album_id, count(*) AS actual FROM images WHERE album_id IS NOT NULL GROUP BY album_id
    ) i ON i.album_id = a.id
    WHERE a.image_num <> coalesce(i.actual, 0)
    UNION ALL
    SELECT 'image_album_owner', i.id
    FROM images i JOIN albums a ON i.album_id = a.id
    WHERE i.user_id IS DISTINCT FROM a.user_id
    UNION ALL
    SELECT 'image_moderation', i.id
    FROM images i LEFT JOIN (
        SELECT image_id, count(*) AS reviews, min(status) AS status FROM image_moderations GROUP BY image_id
    ) m ON m.image_id = i.id
    WHERE (i.moderation_status = 'pending' AND m.image_id IS NULL)
       OR m.reviews > 1 OR m.status <> i.moderation_status
    UNION ALL
    -- Migration 040 deliberately leaves ambiguous historical paths unlinked.
    SELECT 'legacy_image', id FROM images WHERE stored_object_id IS NULL
    UNION ALL
    SELECT 'image_object', i.id
    FROM images i JOIN stored_objects o ON o.id = i.stored_object_id
    WHERE o.state <> 'ready' OR i.strategy_id IS DISTINCT FROM o.strategy_id
       OR coalesce(nullif(i.path, ''), '.') <> o.path OR i.name <> o.name
       OR i.md5 <> o.md5 OR i.sha1 <> o.sha1 OR i.size_bytes <> o.size_bytes
    UNION ALL
    SELECT 'unreferenced_object', o.id FROM stored_objects o
    WHERE o.state = 'ready' AND NOT EXISTS (SELECT 1 FROM images i WHERE i.stored_object_id = o.id)
    UNION ALL
    SELECT 'missing_cleanup', o.id FROM stored_objects o
    WHERE o.state IN ('writing', 'deleting') AND NOT EXISTS (
        SELECT 1 FROM image_cleanup_jobs j WHERE j.stored_object_id = o.id
    )
), ranked AS (
    SELECT code, entity_id, row_number() OVER (PARTITION BY code ORDER BY entity_id) AS rn
    FROM findings
)
SELECT code, count(*) AS total,
       (array_agg(entity_id ORDER BY entity_id) FILTER (WHERE rn <= 10))::bigint[] AS sample_ids
FROM ranked GROUP BY code ORDER BY code;
