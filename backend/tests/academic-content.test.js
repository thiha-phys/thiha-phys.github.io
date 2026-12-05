import test from 'node:test';
import assert from 'node:assert/strict';
import { validateAcademicRecord } from '../lib/academic-content.js';

const calculationRecord = (sections) => ({
  grade: 12,
  category: 'calculations',
  chapter: 'Chapter 1',
  title: 'Example 1',
  content: {
    academicSchemaVersion: 1,
    sections: {
      question: {
        english: [{ type: 'text', text: 'Find angular acceleration.' }],
        myanmar: [{ type: 'text', text: 'Angular acceleration ကိုရှာပါ။' }]
      },
      given: [{ type: 'text', text: 'ω = 5 rad/s' }],
      find: [{ type: 'text', text: 'α = ?' }],
      solution: [{ type: 'equation', text: 'α = (ω − ω_0) / t' }],
      answer: [{ type: 'equation', text: 'α = 1.5 rad s^-2' }],
      ...sections
    }
  }
});

test('validates mobile equation syntax without rewriting calculation blocks', () => {
  const record = calculationRecord({
    solution: [
      { type: 'equation', text: 'a_0 = 1' },
      { type: 'equation', text: 'a^2 = m/s^2' },
      { type: 'equation', text: 'α = (ω − ω_0) / t' },
      { type: 'equation', text: 'α = (ω − ω₀) / t' },
      { type: 'equation', text: 'v = m/s²' },
      { type: 'equation', text: 'F = 1/2 mv^2' }
    ]
  });
  const original = structuredClone(record.content);

  assert.deepEqual(validateAcademicRecord(record).content, original);
});

test('rejects invalid equation syntax and leaves the input unchanged', () => {
  const record = calculationRecord({
    solution: [{ type: 'equation', text: 'α = / t' }]
  });
  const original = structuredClone(record.content);

  assert.throws(() => validateAcademicRecord(record), /incomplete|Expected|Unexpected/);
  assert.deepEqual(record.content, original);
});

test('validates objective choices and correct-answer index', () => {
  const record = {
    grade: 10,
    category: 'objectives',
    chapter: '1',
    title: 'Question 1',
    content: {
      section: 'multipleChoice',
      text: 'Which option is correct?',
      options: ['A', 'B', 'C'],
      correct: 1
    }
  };
  assert.equal(validateAcademicRecord(record).content.correct, 1);
  assert.throws(() => validateAcademicRecord({
    ...record,
    content: { ...record.content, options: ['A', 'A'], correct: 0 }
  }), /duplicated/);
  assert.throws(() => validateAcademicRecord({
    ...record,
    content: { ...record.content, correct: 3 }
  }), /valid correct answer/);
});

test('keeps definition and short-question languages in separate schema fields', () => {
  const definition = {
    grade: 12,
    category: 'definitions',
    chapter: '1',
    title: 'Angular displacement',
    content: {
      academicSchemaVersion: 1,
      englishParagraphs: ['English paragraph'],
      myanmarParagraphs: ['မြန်မာစာပိုဒ်']
    }
  };
  const question = {
    grade: 12,
    category: 'short_questions',
    chapter: '1',
    title: 'Question 1',
    content: {
      academicSchemaVersion: 1,
      englishQuestion: ['English question'],
      myanmarQuestion: ['မြန်မာဘာသာပြန်'],
      answerParagraphs: ['Answer']
    }
  };

  assert.deepEqual(validateAcademicRecord(definition).content, definition.content);
  assert.deepEqual(validateAcademicRecord(question).content, question.content);
});

test('accepts untouched legacy calculations without converting their HTML', () => {
  const legacy = '<article class="problem-card"><math><mi>α</mi></math></article>';
  const record = {
    grade: 12,
    category: 'calculations',
    chapter: 'Chapter 1',
    title: 'Example 1',
    content: { html: legacy }
  };
  assert.equal(validateAcademicRecord(record).content.html, legacy);
});
