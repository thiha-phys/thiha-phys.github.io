-- Drafts are stored separately from educational_content so customer queries
-- continue to read only published content. Baseline snapshots make every
-- existing published record restorable without changing its current row.
BEGIN;

CREATE TABLE IF NOT EXISTS educational_content_drafts (
  content_id uuid PRIMARY KEY REFERENCES educational_content(id) ON DELETE CASCADE,
  record_data jsonb NOT NULL CHECK (jsonb_typeof(record_data) = 'object'),
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS educational_content_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  content_id uuid NOT NULL REFERENCES educational_content(id) ON DELETE CASCADE,
  version_number bigint GENERATED ALWAYS AS IDENTITY,
  record_data jsonb NOT NULL CHECK (jsonb_typeof(record_data) = 'object'),
  change_type text NOT NULL CHECK (change_type IN ('baseline', 'publish', 'restore')),
  restored_from uuid REFERENCES educational_content_versions(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS educational_content_versions_record_idx
  ON educational_content_versions(content_id, version_number DESC);

INSERT INTO educational_content_versions
  (content_id, record_data, change_type)
SELECT id,
  jsonb_build_object(
    'id', id,
    'grade', grade,
    'category', category,
    'title', title,
    'chapter', chapter,
    'content', content,
    'sortOrder', sort_order,
    'active', active
  ),
  'baseline'
FROM educational_content
WHERE NOT EXISTS (
  SELECT 1
  FROM educational_content_versions existing
  WHERE existing.content_id = educational_content.id
    AND existing.change_type = 'baseline'
);

COMMIT;
