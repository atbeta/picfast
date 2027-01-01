ALTER TABLE site_settings
    ADD COLUMN interface_config JSONB NOT NULL DEFAULT '{}'::jsonb;
