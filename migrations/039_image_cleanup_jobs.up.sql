-- A job must outlive its image. The image ID is only an idempotency key.
CREATE TABLE image_cleanup_jobs (
    image_id       BIGINT PRIMARY KEY,
    strategy_id    BIGINT REFERENCES strategies(id) ON DELETE RESTRICT,
    target_digest  BYTEA NOT NULL,
    path           TEXT NOT NULL,
    name           VARCHAR(255) NOT NULL,
    md5            CHAR(32) NOT NULL,
    attempts       INTEGER NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_image_cleanup_due ON image_cleanup_jobs(next_attempt_at, image_id);
CREATE INDEX idx_image_cleanup_strategy ON image_cleanup_jobs(strategy_id);
-- An old cleanup may encounter a different file reusing the same object key.
CREATE INDEX idx_images_strategy_name ON images(strategy_id, name);
