-- Usernames become case-insensitively unique. Accounts whose username
-- differs from an older account's only in case are renamed to
-- <username>_<id>; the oldest account keeps its name.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
DECLARE
    dup RECORD;
    new_name text;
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
            -- Truncate so the suffixed name still fits in VARCHAR(50).
            new_name := left(dup.username, 50 - length('_' || dup.id)) || '_' || dup.id;

            IF EXISTS (SELECT 1 FROM users WHERE lower(username) = lower(new_name)) THEN
                RAISE EXCEPTION 'Cannot rename user % (%): % is already taken',
                    dup.id, dup.username, new_name;
            END IF;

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
