-- Remove unused leaderboard/score and dungeon catalog persistence.
-- Destructive cleanup: back up the database and stop the backend before applying.
BEGIN;
SET LOCAL lock_timeout = '5s';

-- Drop the dependent table first (scores references dungeons and users).
DROP TABLE IF EXISTS scores;
DROP TABLE IF EXISTS dungeons;

COMMIT;
