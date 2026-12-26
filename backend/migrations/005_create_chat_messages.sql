
CREATE TABLE chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    match_id VARCHAR(100) NOT NULL
        REFERENCES matches(id) ON DELETE CASCADE,

    user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

    text VARCHAR(500) NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chat_message_length_check
        CHECK (LENGTH(TRIM(text)) BETWEEN 1 AND 500)
);

CREATE INDEX idx_chat_messages_match_created
    ON chat_messages (match_id, created_at DESC);

CREATE INDEX idx_chat_messages_user
    ON chat_messages (user_id);
