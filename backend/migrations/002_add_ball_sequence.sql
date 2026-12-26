
ALTER TABLE matches
ADD COLUMN IF NOT EXISTS last_ball_seq BIGINT NOT NULL DEFAULT 0;

UPDATE matches m
SET last_ball_seq = COALESCE(
    (SELECT MAX(b.seq) FROM balls b WHERE b.match_id = m.id),
    0
);
