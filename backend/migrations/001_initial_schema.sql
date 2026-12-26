
BEGIN;

-- Users and server-enforced roles
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(80) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'fan',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT users_name_check
        CHECK (char_length(trim(name)) BETWEEN 1 AND 80),

    CONSTRAINT users_role_check
        CHECK (role IN ('fan', 'admin'))
);

CREATE UNIQUE INDEX users_email_lower_unique
    ON users (LOWER(email));


-- Matches
CREATE TABLE matches (
    id VARCHAR(50) PRIMARY KEY,
    team_a VARCHAR(100) NOT NULL,
    team_b VARCHAR(100) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'live',
    current_innings SMALLINT NOT NULL DEFAULT 1,
    overs_limit SMALLINT NOT NULL DEFAULT 20,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT matches_different_teams
        CHECK (team_a <> team_b),

    CONSTRAINT matches_status_check
        CHECK (status IN ('upcoming', 'live', 'completed')),

    CONSTRAINT matches_innings_check
        CHECK (current_innings IN (1, 2)),

    CONSTRAINT matches_overs_limit_check
        CHECK (overs_limit BETWEEN 1 AND 50)
);


-- Every delivery is persisted, including wides and no-balls.
CREATE TABLE balls (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    match_id VARCHAR(50) NOT NULL REFERENCES matches(id)
        ON DELETE CASCADE,

    seq BIGINT NOT NULL,
    innings SMALLINT NOT NULL,
    over_number SMALLINT NOT NULL,
    delivery_number SMALLINT NOT NULL,

    batter VARCHAR(100),
    bowler VARCHAR(100),

    batter_runs SMALLINT NOT NULL DEFAULT 0,
    extra_runs SMALLINT NOT NULL DEFAULT 0,
    total_runs SMALLINT NOT NULL DEFAULT 0,

    extras_type VARCHAR(20),
    is_legal BOOLEAN NOT NULL DEFAULT TRUE,

    is_wicket BOOLEAN NOT NULL DEFAULT FALSE,
    wicket_type VARCHAR(30),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT balls_match_sequence_unique
        UNIQUE (match_id, seq),

    CONSTRAINT balls_sequence_positive
        CHECK (seq > 0),

    CONSTRAINT balls_innings_check
        CHECK (innings IN (1, 2)),

    CONSTRAINT balls_over_check
        CHECK (over_number >= 0),

    CONSTRAINT balls_delivery_check
        CHECK (delivery_number > 0),

    CONSTRAINT balls_runs_check
        CHECK (
            batter_runs >= 0
            AND extra_runs >= 0
            AND total_runs = batter_runs + extra_runs
        ),

    CONSTRAINT balls_extras_check
        CHECK (
            extras_type IS NULL
            OR extras_type IN ('wide', 'no_ball', 'bye', 'leg_bye', 'penalty')
        ),

    CONSTRAINT balls_wicket_check
        CHECK (
            (is_wicket = FALSE AND wicket_type IS NULL)
            OR
            (is_wicket = TRUE AND wicket_type IS NOT NULL)
        )
);


-- Indexes for replay, scoreboard and match history queries
CREATE INDEX balls_match_innings_sequence_idx
    ON balls (match_id, innings, seq);

CREATE INDEX balls_match_created_at_idx
    ON balls (match_id, created_at);


-- Seed the always-live demo match
INSERT INTO matches (
    id,
    team_a,
    team_b,
    status,
    current_innings,
    overs_limit
)
VALUES (
    'demo',
    'India',
    'Australia',
    'live',
    1,
    20
)
ON CONFLICT (id) DO NOTHING;

COMMIT;
