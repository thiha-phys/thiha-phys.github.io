# Import Grade 10–12 learning content into Neon

Run these in the Neon SQL Editor, in this order:

1. `migrations/005_educational_content_categories.sql`
2. `seeds/003_educational_content_g10.sql`
3. `seeds/003_educational_content_g11.sql`
4. `seeds/003_educational_content_g12.sql`

Each seed is a one-time import for a new database. Do not rerun a seed after administrators have edited records, because it adds duplicate rows. The import includes 4,729 records: Grade 10 (1,188), Grade 11 (1,380), and Grade 12 (2,161). Grade 12 includes 13 old-question chapter summaries and 23 paper/sample entries.

Grade 12 definition translations are stored alongside their source paragraphs in `G12def-data.js`, and new database seeds include them in each definition's `paragraphTranslations` field. To add the 473 translated paragraphs to an existing database, run `migrations/026_backfill_g12_definition_translations.sql` in Neon SQL Editor after the Grade 12 definitions have been imported and before deploying code that reads translations only from the database. The migration updates only Grade 12 definition rows, preserves existing non-empty translations, and checks that every source title matches exactly one database row. The customer and admin apps no longer load a static translation map.

Public Chapter 1 preview pages load active Grade 10–12 definitions, objectives, and calculations from `/api/public/educational-preview`. The endpoint is limited to those three categories and Chapter 1; preview page layout and interface labels remain static.

## Replace Grade 12 calculations in an existing database

Run only the latest scoped replacement migration in Neon SQL Editor: `migrations/021_rebuild_g12_calculations_worked_example_layout.sql`. It includes the DOCX content, grouped equation layout, and Burmese question translations, and supersedes migrations 019 and 020 for this content. It replaces only rows with `grade=12` and `category='calculations'`, in one transaction, and then returns the per-chapter counts. It does not touch other Grade 12 categories or any other grade. Expected calculation counts are 225 total across Chapters 1–13.

## Replace Grade 11 calculations in an existing database

Run only `migrations/022_rebuild_g11_calculations_from_docx.sql` in Neon SQL Editor. It replaces records scoped to `grade=11` and `category='calculations'` in one transaction, is safe to rerun without duplicates, and leaves Grade 10, Grade 12, and every other category untouched. It returns active per-chapter counts. The migration contains 346 calculation records across Chapters 1–12, generated from `G11cal-data.json` and `G11cal-translations.json`.

## Replace Grade 10 calculations in an existing database

Run only `migrations/023_rebuild_g10_calculations_from_docx.sql` in Neon SQL Editor. It replaces records scoped to `grade=10` and `category='calculations'` in one transaction, is safe to rerun without duplicates, and leaves Grade 11, Grade 12, and every other category untouched. It returns active per-chapter counts. The migration contains 263 calculation records across Chapters 1–11, generated from `G10cal-data.json` and `G10cal-translations.json`. Two source items have no answer in the document text; they are retained without invented answers and are listed in the source warnings.

The customer app reads educational content through the authenticated API. The admin app provides the Learning Content page for adding, editing, hiding, and deleting records. Grade 12 calculation cards are generated from `G12cal-data.json`, which was extracted from the supplied DOCX files. It preserves the source's line order and native equations as MathML and excludes embedded pictures. Grade 10 and 11 source cards use the same calculation-card styling and answer disclosure as the Grade 12 page. Equation continuations keep the left-hand expression, equals sign, and right-hand expression together on one line. Numerical result rows use the solved variable and source final value. Conceptual and choice answers are shown as translated Burmese paragraphs, without a separate calculation-result card or horizontal answer scrolling. Source images are ignored completely; no text or answers are inferred from them.


The Grade 10 calculation sources are the 11 chapter-specific `.2 sol.docx` files supplied by the user. Extracted text and native equations are stored in `import-source/educational/G10cal-data.json`; Burmese question and short-answer translations are stored in `G10cal-translations.json`. Pass the Grade 10 files in chapter order with `--grade 10 --chapters 1,2,...,11`, provide `--docx` once per file, and use `--translations import-source/educational/G10cal-translations.json --require-translations`. The Grade 11 calculation sources are the 12 chapter-specific `.2 sol.docx` files supplied by the user. Their extracted data and translations are stored in `G11cal-data.json` and `G11cal-translations.json`; the two bare-numbered source items in Chapter 6 are preserved. Grade 12 records and translations are stored in `G12cal-data.json` and `G12cal-translations.json`. After extracting a source set, run `node backend/scripts/build-educational-seed.mjs 10` to rebuild only Grade 10's seed and migration; running the builder without a grade continues to rebuild all three grades. Extraction preserves text/equation order and native Word equations as MathML, excludes embedded pictures, and records image warnings without inferring image content. The `import-source` folder is outside the Vercel customer, admin, and backend project roots. Raw SQL seeds and migration files are excluded from the backend deployment.
