-- Never silently discard the only record of a pending physical deletion.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM image_cleanup_jobs) THEN
        RAISE EXCEPTION 'Drain image_cleanup_jobs before rolling back migration 039';
    END IF;
END $$;
DROP TABLE image_cleanup_jobs;
DROP INDEX idx_images_strategy_name;
