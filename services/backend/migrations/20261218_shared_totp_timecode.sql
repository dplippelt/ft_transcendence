-- Share replay protection across TOTP login and account management.
-- The migration runner executes every migration again on each invocation,
-- including the original ADD COLUMN IF NOT EXISTS migration. Preserve the
-- existing high-water mark whether only the old column or both columns exist.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    LOCK TABLE users IN ACCESS EXCLUSIVE MODE;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema()
          AND table_name = 'users'
          AND column_name = 'two_factor_last_management_timecode'
    ) THEN
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = current_schema()
              AND table_name = 'users'
              AND column_name = 'two_factor_last_used_timecode'
        ) THEN
            UPDATE users
            SET two_factor_last_used_timecode = GREATEST(
                two_factor_last_used_timecode,
                two_factor_last_management_timecode
            )
            WHERE two_factor_last_management_timecode IS NOT NULL;

            ALTER TABLE users DROP COLUMN two_factor_last_management_timecode;
        ELSE
            ALTER TABLE users RENAME COLUMN two_factor_last_management_timecode
                TO two_factor_last_used_timecode;
        END IF;
    ELSE
        ALTER TABLE users ADD COLUMN IF NOT EXISTS two_factor_last_used_timecode INTEGER;
    END IF;
END $$;

COMMIT;
