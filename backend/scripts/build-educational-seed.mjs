import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const root = process.cwd();
const pages = path.join(root, 'customer/page');
const sourcePages = path.join(root, 'import-source/educational');
const seedDirectory = path.join(root, 'backend/seeds');
const gradeArgument = process.argv[2];
const selectedGrade = gradeArgument === undefined ? null : Number(gradeArgument);
if (selectedGrade !== null && ![10, 11, 12].includes(selectedGrade)) {
  throw new Error(`Unsupported grade: ${gradeArgument}`);
}
const shouldBuildGrade = (grade) => selectedGrade === null || selectedGrade === grade;
const rows = [];
const gradeNumber = (value) => Number(String(value).replace(/\D/g, ''));

function readWindow(file) {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(sourcePages, file), 'utf8'), { window }, { timeout: 5000 });
  return window;
}
function chapterTitle(grade, category, chapter) {
  const names = {
    10:['Units and Measurements','Motion','Forces','Pressure','Work and Energy','Heat and Temperature','Wave and Sound','Light','Electricity','Magnetism','Quantum and Atomic Physics'],
    11:['Physical Quantities','Motion','Force','Work, Energy and Power','Circular Motion','Gravitation','Properties of Matter','Heat','Waves','Sound','Light','Electricity'],
    12:['Rotational Motion','Forces in Circular Motion','Fluid Dynamics','Sources of Energy and Environmental Impacts','Heat Transfer and Thermodynamics','Effects and Characteristics of Sound','Applications of Light and Optical Instruments','Interference and Diffraction of Light','Capacitor and Capacitance','Electrical Energy, Power and Heating Effect of electric Current','Electromagnetic Induction, Generation and Distribution of Electricity','Digital Electronics and Communication System','Modern Physics']
  };
  return names[grade]?.[chapter - 1] || `Chapter ${chapter}`;
}
function sqlString(value) {
  return `'${String(value).replaceAll("'", "''")}'`;
}
function add(grade, category, chapter, title, content, sortOrder = 0) {
  rows.push({ grade, category, chapter: String(chapter), title: String(title || `Chapter ${chapter}`), content, sortOrder });
}
function addChapterData(grade, category, chapters, titleKey = 'title') {
  chapters.forEach((items, index) => {
    const chapter = index + 1;
    const list = Array.isArray(items) ? items : [items];
    list.forEach((entry, itemIndex) => {
      const title = entry?.[titleKey] || entry?.label || entry?.title || `${category.replaceAll('_',' ')} ${itemIndex + 1}`;
      add(grade, category, chapter, title, entry, itemIndex);
    });
  });
}
function extractCards(html) {
  return [...html.matchAll(/<article\b(?=[^>]*\bproblem-card\b)[^>]*>[\s\S]*?<\/article>/gi)].map((match) => match[0]);
}
// Objective quiz records are split into editable question rows while preserving section/type data.
const objectiveData = readWindow('objective-quiz-data.js').OBJECTIVE_QUIZ_DATA;
for (const [gradeKey, chapters] of Object.entries(objectiveData)) {
  const grade = gradeNumber(gradeKey);
  chapters.forEach((entry) => {
    const chapter = Number(entry.chapter);
    let order = 0;
    for (const section of entry.sections || []) {
      (section.questions || []).forEach((question) => {
        order += 1;
        add(grade, 'objectives', chapter, `${section.type} · ${question.number ?? order}`, { section: section.type, ...question }, order);
      });
    }
  });
}

// Definition and Grade 12 short question content already exists as structured JS data.
for (const [file, globalName, grade, category] of [
  ['G10def-data.js','G10_DEFINITIONS',10,'definitions'],
  ['G11def-data.js','G11_DEFINITION_CHAPTERS',11,'definitions'],
  ['G12def-data.js','G12_DEFINITIONS',12,'definitions'],
  ['G12sq-data.js','G12_SHORT_QUESTIONS',12,'short_questions'],
  ['G12oq-data.js','G12_OLD_QUESTIONS',12,'old_questions']
]) {
  const data = readWindow(file)[globalName];
  if (grade === 12 && category === 'definitions') {
    const translationRows = [];
    data.forEach((items, index) => {
      items.filter((entry) => entry.paragraphTranslations?.some(Boolean)).forEach((entry) => {
        translationRows.push({
          chapter: index + 1,
          title: entry.title,
          translations: entry.paragraphTranslations
        });
      });
    });
    const values = translationRows.map(({ chapter, title, translations }) =>
      `(${chapter},${sqlString(title)},${sqlString(JSON.stringify(translations))}::jsonb)`
    );
    const inserts = [];
    for (let index = 0; index < values.length; index += 25) {
      inserts.push(`INSERT INTO g12_definition_translation_backfill (chapter,title,paragraph_translations) VALUES\n${values.slice(index,index+25).join(',\n')};`);
    }
    const migrationPath = path.join(root, 'backend/migrations/026_backfill_g12_definition_translations.sql');
    const migration = [
      '-- Backfills Grade 12 definition translations into existing database rows.',
      '-- Run after migration 005 and after the Grade 12 definitions have been imported.',
      '-- Apply before deploying code that reads translations only from the database.',
      '-- Existing non-empty paragraphTranslations arrays are preserved.',
      'BEGIN;',
      'CREATE TEMP TABLE g12_definition_translation_backfill (chapter integer,title text,paragraph_translations jsonb) ON COMMIT DROP;',
      ...inserts,
      `DO $$
DECLARE mismatches integer;
BEGIN
  SELECT COUNT(*) INTO mismatches
  FROM (
    SELECT source.chapter,source.title,COUNT(target.id) AS matching_rows
    FROM g12_definition_translation_backfill AS source
    LEFT JOIN educational_content AS target
      ON target.grade=12 AND target.category='definitions'
      AND target.chapter=source.chapter::text AND target.title=source.title
    GROUP BY source.chapter,source.title
    HAVING COUNT(target.id) <> 1
  ) AS unmatched;
  IF mismatches > 0 THEN
    RAISE EXCEPTION 'Expected exactly one Grade 12 definition row for each translation; found % mismatched titles.',mismatches;
  END IF;
END $$;`,
      `UPDATE educational_content AS target
SET content=jsonb_set(COALESCE(target.content,'{}'::jsonb),'{paragraphTranslations}',source.paragraph_translations,true),
    updated_at=now()
FROM g12_definition_translation_backfill AS source
WHERE target.grade=12 AND target.category='definitions'
  AND target.chapter=source.chapter::text AND target.title=source.title
  AND NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(target.content->'paragraphTranslations')='array'
        THEN target.content->'paragraphTranslations' ELSE '[]'::jsonb END
    ) AS existing(translation)
    WHERE NULLIF(btrim(existing.translation),'') IS NOT NULL
  );`,
      'COMMIT;',
      '',
      `SELECT chapter,COUNT(*) AS definitions_with_translations
FROM educational_content
WHERE grade=12 AND category='definitions'
  AND jsonb_typeof(content->'paragraphTranslations')='array'
  AND jsonb_array_length(content->'paragraphTranslations')>0
GROUP BY chapter ORDER BY chapter::integer;`,
      ''
    ].join('\n');
    fs.writeFileSync(migrationPath, migration);
    console.log(`Wrote ${translationRows.length} Grade 12 definition translations to ${path.relative(root, migrationPath)}.`);
  }
  if (category === 'old_questions') {
    data.forEach((entry) => add(grade, category, entry.chapter, `Chapter ${entry.chapter}`, entry, 0));
  } else addChapterData(grade, category, data);
}

// Grade 12 calculations are rebuilt from editable DOCX content, excluding
// embedded pictures and preserving native equations as MathML.
const grade12Calculations = JSON.parse(fs.readFileSync(path.join(sourcePages, 'G12cal-data.json'), 'utf8'));
grade12Calculations.forEach((record) => {
  add(12, 'calculations', record.chapter, record.title, record.content, record.sortOrder);
});

// Grade 10 calculations are rebuilt from the supplied editable DOCX content.
const g10Calculations = JSON.parse(fs.readFileSync(path.join(sourcePages, 'G10cal-data.json'), 'utf8'));
g10Calculations.forEach((record) => {
  add(10, 'calculations', record.chapter, record.title, record.content, record.sortOrder);
});
const g11Calculations = JSON.parse(fs.readFileSync(path.join(sourcePages, 'G11cal-data.json'), 'utf8'));
g11Calculations.forEach((record) => {
  add(11, 'calculations', record.chapter, record.title, record.content, record.sortOrder);
});

// Grade 12 old-question papers: 23 paper records, retaining original HTML layout.
const setData = readWindow('G12oqSet-data.js').G12_QUESTION_PAPERS;
const setFiles = fs.readdirSync(pages).filter((name) => /^G12oq(?:24|25|26)Set\d+\.html$/.test(name));
for (const file of setFiles) {
  const html = fs.readFileSync(path.join(pages, file), 'utf8');
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.replace(/&amp;/g,'&').trim() || file.replace('.html','');
  const match = file.match(/G12oq(\d{2})Set(\d+)/);
  const year = match ? Number(`20${match[1]}`) : 0;
  const setNo = match ? Number(match[2]) : 0;
  const source = setData.find((paper) => Number(paper.year) === year && Number(paper.set) === setNo);
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1] || html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1] || html;
  add(12, 'old_questions', `Set ${year} · ${setNo}`, title, { html: main, paper: source || null }, setNo);
}
const samplePaper = setData.find((paper) => paper.sample === true || /sample/i.test(String(paper.key || '')));
if (samplePaper) add(12, 'old_questions', 'Set 2024 · SQ', '2024 Sample Question', { html: '', paper: samplePaper }, 0);

for (const grade of [10, 11, 12]) {
  if (!shouldBuildGrade(grade)) continue;
  const seedPath = path.join(seedDirectory, `003_educational_content_g${grade}.sql`);
  const gradeRows = rows.filter((row) => row.grade === grade);
  const values = gradeRows.map((row) => {
    const chapter = String(row.chapter).replaceAll("'", "''");
    const title = row.title.replaceAll("'", "''");
    const content = JSON.stringify(row.content).replaceAll("'", "''");
    return `(${row.grade},'${row.category}','${title}','${chapter}','${content}'::jsonb,${row.sortOrder},true)`;
  });
  const insertStatements = [];
  for (let index=0; index<values.length; index+=25) {
    insertStatements.push(`INSERT INTO educational_content (grade,category,title,chapter,content,sort_order,active) VALUES\n${values.slice(index,index+25).join(',\n')};`);
  }
  const sqlText = insertStatements.join('\n');
  const sourceNote = grade === 12
    ? '-- Generated from educational source data. Grade 12 calculations come from DOCX-derived G12cal-data.json.\n'
    : grade === 11
      ? '-- Generated from educational source data. Grade 11 calculations come from DOCX-derived G11cal-data.json.\n'
      : '-- Generated from educational source data. Grade 10 calculations come from DOCX-derived G10cal-data.json.\n';
  fs.writeFileSync(seedPath, `${sourceNote}-- Run migration 005 before this seed.\n-- One-time import: do not rerun after editing these records in the admin app.\nBEGIN;\n${sqlText}\nCOMMIT;\n`);
  console.log(`Wrote ${gradeRows.length} Grade ${grade} rows to ${path.relative(root, seedPath)}.`);
}

if (shouldBuildGrade(12)) {
// Existing production databases need a scoped replacement, not a full Grade
// 12 reseed. Keep this migration generated from the same DOCX-derived records.
const g12CalculationRows = rows.filter((row) => row.grade === 12 && row.category === 'calculations');
const g12CalculationValues = g12CalculationRows.map((row) => {
  const chapter = String(row.chapter).replaceAll("'", "''");
  const title = row.title.replaceAll("'", "''");
  const content = JSON.stringify(row.content).replaceAll("'", "''");
  return `(12,'calculations','${title}','${chapter}','${content}'::jsonb,${row.sortOrder},true)`;
});
const g12CalculationInserts = [];
for (let index = 0; index < g12CalculationValues.length; index += 25) {
  g12CalculationInserts.push(`INSERT INTO educational_content (grade,category,title,chapter,content,sort_order,active) VALUES\n${g12CalculationValues.slice(index,index+25).join(',\n')};`);
}
const migrationPath = path.join(root, 'backend/migrations/021_rebuild_g12_calculations_worked_example_layout.sql');
fs.writeFileSync(migrationPath, `-- Replaces only Grade 12 calculation content, sourced from the supplied DOCX files.\n-- Run after migration 018. The transaction restores the old rows if any insert fails.\nBEGIN;\nDELETE FROM educational_content WHERE grade=12 AND category='calculations';\n${g12CalculationInserts.join('\n')}\nCOMMIT;\n\nSELECT chapter, COUNT(*) AS calculation_count\nFROM educational_content\nWHERE grade=12 AND category='calculations' AND active=true\nGROUP BY chapter ORDER BY chapter::integer;\n`);
console.log(`Wrote ${g12CalculationRows.length} Grade 12 calculation replacement rows to ${path.relative(root, migrationPath)}.`);
}

if (shouldBuildGrade(11)) {
// Rebuild only Grade 11 calculations from the supplied DOCX-derived records.
const g11CalculationRows = rows.filter((row) => row.grade === 11 && row.category === 'calculations');
const g11CalculationValues = g11CalculationRows.map((row) => {
  const chapter = String(row.chapter).replaceAll("'", "''");
  const title = row.title.replaceAll("'", "''");
  const content = JSON.stringify(row.content).replaceAll("'", "''");
  return `(${row.grade},'calculations','${title}','${chapter}','${content}'::jsonb,${row.sortOrder},true)`;
});
const g11CalculationInserts = [];
for (let index = 0; index < g11CalculationValues.length; index += 25) {
  g11CalculationInserts.push(`INSERT INTO educational_content (grade,category,title,chapter,content,sort_order,active) VALUES\n${g11CalculationValues.slice(index,index+25).join(',\n')};`);
}
const g11MigrationPath = path.join(root, 'backend/migrations/022_rebuild_g11_calculations_from_docx.sql');
fs.writeFileSync(g11MigrationPath, `-- Replaces only Grade 11 calculation content, extracted from the supplied DOCX files.\n-- The transaction restores the old rows if any insert fails; safe to rerun without duplicates.\nBEGIN;\nDELETE FROM educational_content WHERE grade=11 AND category='calculations';\n${g11CalculationInserts.join('\n')}\nCOMMIT;\n\nSELECT chapter, COUNT(*) AS calculation_count\nFROM educational_content\nWHERE grade=11 AND category='calculations' AND active=true\nGROUP BY chapter ORDER BY chapter::integer;\n`);
console.log(`Wrote ${g11CalculationRows.length} Grade 11 calculation replacement rows to ${path.relative(root, g11MigrationPath)}.`);
}

if (shouldBuildGrade(10)) {
// Rebuild only Grade 10 calculations from the supplied DOCX-derived records.
const g10CalculationRows = rows.filter((row) => row.grade === 10 && row.category === 'calculations');
const g10CalculationValues = g10CalculationRows.map((row) => {
  const chapter = String(row.chapter).replaceAll("'", "''");
  const title = row.title.replaceAll("'", "''");
  const content = JSON.stringify(row.content).replaceAll("'", "''");
  return `(10,'calculations','${title}','${chapter}','${content}'::jsonb,${row.sortOrder},true)`;
});
const g10CalculationInserts = [];
for (let index = 0; index < g10CalculationValues.length; index += 25) {
  g10CalculationInserts.push(`INSERT INTO educational_content (grade,category,title,chapter,content,sort_order,active) VALUES\n${g10CalculationValues.slice(index,index+25).join(',\n')};`);
}
const g10MigrationPath = path.join(root, 'backend/migrations/023_rebuild_g10_calculations_from_docx.sql');
fs.writeFileSync(g10MigrationPath, `-- Replaces only Grade 10 calculation content, extracted from the supplied DOCX files.\n-- The transaction restores the old rows if any insert fails; safe to rerun without duplicates.\nBEGIN;\nDELETE FROM educational_content WHERE grade=10 AND category='calculations';\n${g10CalculationInserts.join('\n')}\nCOMMIT;\n\nSELECT chapter, COUNT(*) AS calculation_count\nFROM educational_content\nWHERE grade=10 AND category='calculations' AND active=true\nGROUP BY chapter ORDER BY chapter::integer;\n`);
console.log(`Wrote ${g10CalculationRows.length} Grade 10 calculation replacement rows to ${path.relative(root, g10MigrationPath)}.`);
}
console.log(`Total: ${rows.length} rows (${setFiles.length} old-question paper files found).`);
