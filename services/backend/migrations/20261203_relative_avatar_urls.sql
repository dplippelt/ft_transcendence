-- Uploaded avatars used to be stored as absolute URLs on the old backend origin
-- (http://localhost:8000/...), which no longer serves anything now that the app
-- sits behind the HTTPS proxy. Keep only the path. External avatars (e.g.
-- Google) don't match and are left alone. Safe to run more than once.
UPDATE users
SET avatar_url = regexp_replace(
    avatar_url,
    '^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?(/uploads/avatars/)',
    '\3'
)
WHERE avatar_url ~ '^https?://(localhost|127\.0\.0\.1)(:[0-9]+)?/uploads/avatars/';
