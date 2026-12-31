-- The id is the generation of an original at a particular storage key.
-- References are the images themselves, never a second mutable counter.
CREATE TABLE stored_objects (
    id BIGSERIAL PRIMARY KEY,
    strategy_id BIGINT NOT NULL REFERENCES strategies(id) ON DELETE RESTRICT,
    path TEXT NOT NULL,
    name VARCHAR(255) NOT NULL,
    md5 CHAR(32) NOT NULL,
    sha1 CHAR(40) NOT NULL,
    size_bytes BIGINT NOT NULL,
    target_digest BYTEA NOT NULL,
    state TEXT NOT NULL CHECK (state IN ('writing', 'ready', 'deleting')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (strategy_id, path, name)
);
CREATE INDEX idx_stored_objects_content ON stored_objects(md5, strategy_id, sha1);
ALTER TABLE images ADD COLUMN stored_object_id BIGINT REFERENCES stored_objects(id) ON DELETE RESTRICT;
CREATE INDEX idx_images_stored_object ON images(stored_object_id);

-- Keep legacy cleanup intents, including jobs whose image is already gone.
-- The generation must survive acknowledgement of another job for the same object.
ALTER TABLE image_cleanup_jobs ADD COLUMN stored_object_id BIGINT;
ALTER TABLE image_cleanup_jobs ADD COLUMN lease_until TIMESTAMPTZ NOT NULL DEFAULT 'epoch';
CREATE INDEX idx_cleanup_content ON image_cleanup_jobs(md5, lease_until);
CREATE INDEX idx_cleanup_path ON image_cleanup_jobs(strategy_id, name);

-- Same bytes at different keys are different files. Never guess which bytes
-- are present when rows disagree about a key. Leave those rows on legacy reads.
-- Match cleanupTarget in internal/service/image_cleanup.go. Hash each
-- destination once without copying credentials into the object inventory.
WITH targets AS MATERIALIZED (
    SELECT s.id, sha256(convert_to(s.strategy_type, 'UTF8') ||
        string_agg(decode('00','hex') || convert_to(COALESCE((s.configs -> f.key)::text, ''), 'UTF8'),
                   ''::bytea ORDER BY f.pos)) AS digest
    FROM strategies s
    CROSS JOIN unnest(ARRAY['root','endpoint','bucket','bucket_url','region','zone','username','use_path_style'])
        WITH ORDINALITY AS f(key,pos)
    GROUP BY s.id
), files AS (
    SELECT strategy_id, COALESCE(NULLIF(path,''),'.') AS path, name, MIN(md5) AS md5,
           MIN(sha1) AS sha1, MIN(size_bytes) AS size_bytes, MIN(created_at) AS created_at
    FROM images
    WHERE strategy_id IS NOT NULL
    GROUP BY strategy_id, COALESCE(NULLIF(path,''),'.'), name
    HAVING MIN(md5) = MAX(md5) AND MIN(sha1) = MAX(sha1) AND MIN(size_bytes) = MAX(size_bytes)
)
INSERT INTO stored_objects (strategy_id, path, name, md5, sha1, size_bytes, state, created_at, target_digest)
SELECT f.strategy_id, f.path, f.name, f.md5, f.sha1, f.size_bytes, 'ready', f.created_at, t.digest
FROM files f JOIN targets t ON t.id = f.strategy_id;

UPDATE images i SET stored_object_id = o.id
FROM stored_objects o
WHERE o.strategy_id = i.strategy_id AND o.name = i.name
  AND o.path = COALESCE(NULLIF(i.path,''),'.');
