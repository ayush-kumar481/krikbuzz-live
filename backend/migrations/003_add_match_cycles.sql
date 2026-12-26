BEGIN;

ALTER TABLE matches
ADD COLUMN IF NOT EXISTS cycle_number INTEGER NOT NULL DEFAULT 1;

ALTER TABLE balls
ADD COLUMN IF NOT EXISTS cycle_number INTEGER NOT NULL DEFAULT 1;

CREATE INDEX IF NOT EXISTS balls_match_cycle_innings_seq_idx
ON balls (match_id, cycle_number, innings, seq);

COMMIT;
