-- Add private attachment metadata, linked to an existing support message.
-- Objects are held in the configured private object storage, not the database.
CREATE TABLE platform_support_attachments (
    id UUID PRIMARY KEY,
    message_id UUID NOT NULL REFERENCES platform_support_messages(id) ON DELETE RESTRICT,
    storage_key TEXT NOT NULL UNIQUE,
    original_name VARCHAR(180) NOT NULL,
    mime_type VARCHAR(50) NOT NULL CHECK (mime_type IN ('image/jpeg','image/png','image/webp','application/pdf')),
    size_bytes INTEGER NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 10485760),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX platform_support_attachments_message_idx ON platform_support_attachments(message_id);
