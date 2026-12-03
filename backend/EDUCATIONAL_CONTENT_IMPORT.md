# Import Grade 10–12 learning content into Neon

Run these in the Neon SQL Editor, in this order:

1. `migrations/005_educational_content_categories.sql`
2. `seeds/003_educational_content_g10.sql`
3. `seeds/003_educational_content_g11.sql`
4. `seeds/003_educational_content_g12.sql`

Each seed is a one-time import for a new database. Do not rerun a seed after administrators have edited records, because it adds duplicate rows. The import includes 4,722 records: Grade 10 (1,182), Grade 11 (1,379), and Grade 12 (2,161). Grade 12 includes 13 old-question chapter summaries and 23 paper/sample entries.

## Replace Grade 12 calculations in an existing database

Run only the latest scoped replacement migration in Neon SQL Editor: `migrations/021_rebuild_g12_calculations_worked_example_layout.sql`. It includes the DOCX content, grouped equation layout, and Burmese question translations, and supersedes migrations 019 and 020 for this content. It replaces only rows with `grade=12` and `category='calculations'`, in one transaction, and then returns the per-chapter counts. It does not touch other Grade 12 categories or any other grade. Expected calculation counts are 225 total across Chapters 1–13.

The customer app reads educational content through the authenticated API. The admin app provides the Learning Content page for adding, editing, hiding, and deleting records. Grade 12 calculation cards are generated from `G12cal-data.json`, which was extracted from the supplied DOCX files. It preserves the source's line order and native equations as MathML and excludes embedded pictures. Grade 10 and 11 calculation cards retain their existing source HTML.


The original Grade 12 calculation sources are the two DOCX files supplied by the user; image-free extracted records are stored in `import-source/educational/G12cal-data.json` and Burmese translations in `G12cal-translations.json`. To rebuild the JSON, run `backend/scripts/extract-g12-calculations.py` with both source DOCX files, an output path, and `--translations import-source/educational/G12cal-translations.json`; then run `node backend/scripts/build-educational-seed.mjs` to regenerate the seeds and replacement migration. The extraction preserves source line order and groups equation fragments within each `(i)`, `(ii)`, etc. solution section. The `import-source` folder is outside the Vercel customer, admin, and backend project roots. Raw SQL seeds and migration files are excluded from the backend deployment.
