-- Usernames become case-insensitively unique. Accounts whose username
-- differs from an older account's only in case are renamed to
-- <username>_<id> (or <username>_<id>_<n> if that is taken too); the oldest
-- account keeps its name.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    dup RECORD;
    new_name text;
    suffix text;
    attempt integer;
    renamed_count bigint := 0;
BEGIN
    LOCK TABLE users IN ACCESS EXCLUSIVE MODE;

    IF to_regclass('uq_users_username_lower') IS NULL THEN
        FOR dup IN
            SELECT id, username
            FROM (
                SELECT
                    id,
                    username,
                    ROW_NUMBER() OVER (
                        PARTITION BY lower(username)
                        ORDER BY id
                    ) AS rn
                FROM users
                WHERE username IS NOT NULL
            ) AS ranked
            WHERE rn > 1
        LOOP
            -- Try <username>_<id> first; if another account already has that
            -- name, append a counter (<username>_<id>_2, _3, ...) until free.
            -- Truncate so the suffixed name still fits in VARCHAR(50).
            suffix := '_' || dup.id;
            attempt := 1;
            LOOP
                new_name := left(dup.username, 50 - length(suffix)) || suffix;
                EXIT WHEN NOT EXISTS (
                    SELECT 1 FROM users WHERE lower(username) = lower(new_name)
                );
                attempt := attempt + 1;
                suffix := '_' || dup.id || '_' || attempt;
            END LOOP;

            UPDATE users SET username = new_name WHERE id = dup.id;
            renamed_count := renamed_count + 1;
            RAISE NOTICE 'Renamed user % from % to %', dup.id, dup.username, new_name;
        END LOOP;

        CREATE UNIQUE INDEX uq_users_username_lower ON users (lower(username));

        RAISE NOTICE 'Renamed % users; case-insensitive username index created', renamed_count;
    ELSE
        RAISE NOTICE 'Case-insensitive username index already exists; skipping';
    END IF;
END $$;

COMMIT;
