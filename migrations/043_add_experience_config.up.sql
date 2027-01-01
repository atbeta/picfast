ALTER TABLE site_settings
    ADD COLUMN experience_config JSONB NOT NULL DEFAULT '{}'::jsonb;
