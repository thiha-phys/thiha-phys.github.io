-- Run only before any draft or non-baseline version has been created.
-- Published educational_content rows are not changed by migration 028.
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM educational_content_drafts)
     OR EXISTS (
       SELECT 1 FROM educational_content_versions
       WHERE change_type <> 'baseline'
     ) THEN
    RAISE EXCEPTION
      'Rollback refused: drafts or published versions exist. Export them before rollback.';
  END IF;
END $$;

DROP TABLE educational_content_drafts;
DROP TABLE educational_content_versions;

COMMIT;
