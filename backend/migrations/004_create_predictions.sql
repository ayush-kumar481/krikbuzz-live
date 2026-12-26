
CREATE TABLE predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    match_id VARCHAR(100) NOT NULL
        REFERENCES matches(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    cycle_number INTEGER NOT NULL,
    innings SMALLINT NOT NULL,
    over_number SMALLINT NOT NULL,

    bucket VARCHAR(10) NOT NULL,

    points INTEGER NOT NULL DEFAULT 0,
    settled BOOLEAN NOT NULL DEFAULT FALSE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    settled_at TIMESTAMPTZ,

    CONSTRAINT predictions_bucket_check
        CHECK (bucket IN ('0-5', '6-10', '11+')),

    CONSTRAINT predictions_cycle_check
        CHECK (cycle_number >= 1),

    CONSTRAINT predictions_innings_check
        CHECK (innings IN (1, 2)),

    CONSTRAINT predictions_over_check
        CHECK (over_number >= 0),

    CONSTRAINT predictions_points_check
        CHECK (points >= 0),

    CONSTRAINT predictions_unique_user_over
        UNIQUE (match_id, user_id, cycle_number, innings, over_number)
);

CREATE INDEX idx_predictions_match_cycle
    ON predictions (match_id, cycle_number, innings, over_number);

CREATE INDEX idx_predictions_user
    ON predictions (user_id);

CREATE INDEX idx_predictions_leaderboard
    ON predictions (match_id, user_id, points);
