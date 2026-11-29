-- Release Checklist Tool - PostgreSQL Schema & Seed Data

DO $$
BEGIN
    CREATE TYPE release_status AS ENUM ('planned', 'ongoing', 'done');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END
$$;

CREATE TABLE IF NOT EXISTS releases (
    id SERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    date TIMESTAMPTZ NOT NULL,
    status release_status NOT NULL DEFAULT 'planned',
    additional_info TEXT DEFAULT '',
    completed_steps INT[] NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_releases_date ON releases (date DESC);
CREATE INDEX IF NOT EXISTS idx_releases_status ON releases (status);

-- Seed two realistic releases only if the table is currently empty
INSERT INTO releases (name, date, status, additional_info, completed_steps)
SELECT * FROM (
    VALUES
        (
            'v2.4.0 - Core API & Billing Optimization',
            CURRENT_TIMESTAMP + INTERVAL '2 days',
            'ongoing'::release_status,
            'Includes pg.Pool tuning, webhook retry backoff, and invoice PDF caching. Coordinate with SRE before Step 6.',
            ARRAY[1, 2]::INT[]
        ),
        (
            'v2.5.0 - Multi-Region Failover & Audit Logs',
            CURRENT_TIMESTAMP + INTERVAL '14 days',
            'planned'::release_status,
            'Pending security review for cross-region replication credentials.',
            ARRAY[]::INT[]
        )
) AS seed(name, date, status, additional_info, completed_steps)
WHERE NOT EXISTS (SELECT 1 FROM releases);
