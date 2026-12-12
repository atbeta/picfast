ALTER TABLE strategies ADD COLUMN upload_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
