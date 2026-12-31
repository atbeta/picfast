-- Stop writers before rollback. The original image columns remain populated.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM image_cleanup_jobs) THEN
        RAISE EXCEPTION 'Drain image_cleanup_jobs before rolling back migration 040';
    END IF;
END $$;
DROP INDEX idx_cleanup_path;
ALTER TABLE image_cleanup_jobs DROP COLUMN lease_until, DROP COLUMN stored_object_id;
ALTER TABLE images DROP COLUMN stored_object_id;
DROP TABLE stored_objects;
