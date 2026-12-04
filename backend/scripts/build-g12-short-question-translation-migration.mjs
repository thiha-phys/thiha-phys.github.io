import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sourcePath = path.join(root, 'import-source/educational/G12sq-data.js');
const translationsPath = path.join(root, 'import-source/educational/G12sq-translations.json');
const migrationPath = path.join(root, 'backend/migrations/024_translate_g12_short_questions.sql');
const sourceWindow = {};

vm.runInNewContext(fs.readFileSync(sourcePath, 'utf8'), { window: sourceWindow }, { timeout: 5000 });
const chapters = sourceWindow.G12_SHORT_QUESTIONS;
const translations = JSON.parse(fs.readFileSync(translationsPath, 'utf8'));
const expectedUntranslatedAnswers = new Set(['7:9', '12:11', '13:3', '13:4']);
const expectedSourceOverrides = new Set(['12:11']);
const sqlString = (value) => `'${String(value).replaceAll("'", "''")}'`;
const jsonb = (value) => value === null
  ? 'NULL::jsonb'
  : `${sqlString(JSON.stringify(value))}::jsonb`;

if (!Array.isArray(chapters) || chapters.length !== 13) {
  throw new Error('Expected exactly 13 Grade 12 short-question chapters.');
}

const values = [];
for (let chapterIndex = 0; chapterIndex < chapters.length; chapterIndex += 1) {
  const chapterNumber = chapterIndex + 1;
  const sourceItems = chapters[chapterIndex];
  const translatedItems = translations[String(chapterNumber)];
  if (!Array.isArray(sourceItems) || !Array.isArray(translatedItems) || sourceItems.length !== translatedItems.length) {
    throw new Error(`Translation count does not match source records in Chapter ${chapterNumber}.`);
  }

  for (let sortOrder = 0; sortOrder < sourceItems.length; sortOrder += 1) {
    const sourceItem = sourceItems[sortOrder];
    const translation = translatedItems[sortOrder];
    const title = String(sourceItem.label || sourceItem.title || '');
    const recordKey = `${chapterNumber}:${sortOrder}`;
    if (!title || !Array.isArray(translation.question) || !translation.question.length) {
      throw new Error(`Missing question translation for Chapter ${chapterNumber}, item ${sortOrder + 1}.`);
    }
    if (translation.answer !== null && (!Array.isArray(translation.answer) || !translation.answer.length)) {
      throw new Error(`Invalid answer translation for Chapter ${chapterNumber}, item ${sortOrder + 1}.`);
    }
    if ((translation.answer === null) !== expectedUntranslatedAnswers.has(recordKey)) {
      throw new Error(`Unexpected untranslated-answer status for Chapter ${chapterNumber}, item ${sortOrder + 1} (${title}).`);
    }
    const hasSourceOverride = translation.sourceQuestion !== undefined || translation.sourceAnswer !== undefined;
    if (hasSourceOverride !== expectedSourceOverrides.has(recordKey)) {
      throw new Error(`Unexpected source override for Chapter ${chapterNumber}, item ${sortOrder + 1} (${title}).`);
    }

    for (const paragraph of [...translation.question, ...(translation.answer || [])]) {
      if (typeof paragraph !== 'string' || /[\u0400-\u04ff\u3040-\u30ff\u3400-\u9fff]/.test(paragraph)) {
        throw new Error(`Invalid Burmese translation text for Chapter ${chapterNumber}, item ${sortOrder + 1} (${title}).`);
      }
    }
    if (!translation.question.some((paragraph) => /[\u1000-\u109f]/.test(paragraph))) {
      throw new Error(`Question translation is not Burmese for Chapter ${chapterNumber}, item ${sortOrder + 1} (${title}).`);
    }

    values.push(`      (${sqlString(String(chapterNumber))}, ${sqlString(title)}, ${sortOrder}, ${jsonb(translation.question)}, ${jsonb(translation.answer)}, ${jsonb(translation.sourceQuestion ?? null)}, ${jsonb(translation.sourceAnswer ?? null)})`);
  }
}

const expectedCount = values.length;
const migration = `-- Adds Burmese translations only to the existing Grade 12 short-question records.
-- Safe to rerun: updates matched JSON fields without inserting or deleting content.
BEGIN;
DO $$
DECLARE
  updated_count integer;
BEGIN
  WITH translations (chapter, title, sort_order, question_translation, answer_translation, source_question, source_answer) AS (
    VALUES
${values.join(',\n')}
  )
  UPDATE educational_content AS content
  SET content = ((content.content - 'questionTranslation' - 'answerTranslation')
    || jsonb_build_object('questionTranslation', translations.question_translation)
    || CASE
      WHEN translations.answer_translation IS NULL THEN '{}'::jsonb
      ELSE jsonb_build_object('answerTranslation', translations.answer_translation)
    END
    || CASE
      WHEN translations.source_question IS NULL AND translations.source_answer IS NULL THEN '{}'::jsonb
      ELSE jsonb_strip_nulls(jsonb_build_object('question', translations.source_question, 'answer', translations.source_answer))
    END),
    updated_at = now()
  FROM translations
  WHERE content.grade = 12
    AND content.category = 'short_questions'
    AND content.chapter = translations.chapter
    AND content.title = translations.title
    AND content.sort_order = translations.sort_order;

  GET DIAGNOSTICS updated_count = ROW_COUNT;
  IF updated_count <> ${expectedCount} THEN
    RAISE EXCEPTION 'Expected to update ${expectedCount} Grade 12 short-question records, updated %.', updated_count;
  END IF;
END $$;
COMMIT;

SELECT chapter, COUNT(*) AS translated_question_count,
       COUNT(*) FILTER (WHERE content ? 'answerTranslation') AS translated_answer_count
FROM educational_content
WHERE grade = 12 AND category = 'short_questions'
  AND content ? 'questionTranslation'
GROUP BY chapter
ORDER BY chapter::integer;
`;

fs.writeFileSync(migrationPath, migration);
console.log(`Wrote ${expectedCount} scoped Grade 12 short-question translations to ${path.relative(root, migrationPath)}.`);
