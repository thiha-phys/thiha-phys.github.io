import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const sourcePath = fileURLToPath(new URL('../../customer/page/calculation-format.js', import.meta.url));
const source = readFileSync(sourcePath, 'utf8');
const conciseQuestionLabel = runInNewContext(`${source}\nconciseQuestionLabel`, {
  document: { querySelectorAll: () => [] }
});

test('answer labels drop possessive filler from angular-acceleration questions', () => {
  assert.equal(
    conciseQuestionLabel('What is its average angular acceleration?'),
    'average angular acceleration'
  );
});

test('answer labels reduce a long how-many question to the requested quantity', () => {
  assert.equal(
    conciseQuestionLabel('Through how many revolutions has the centrifuge rotor turned during its acceleration period?'),
    'revolutions'
  );
});
