-- The pre-041 settings API rejects unknown theme keys, even when the
-- administrator is only switching skins. Keep the original v1 settings.
UPDATE site_settings
SET theme_config = theme_config - ARRAY[
    'skin_settings', 'font_family', 'border_radius', 'content_width', 'density', 'motion'
]
WHERE jsonb_typeof(theme_config) = 'object';

ALTER TABLE site_settings
    DROP COLUMN show_site_name,
    DROP COLUMN logo_alt,
    DROP COLUMN logo_dark_url,
    DROP COLUMN logo_url;
