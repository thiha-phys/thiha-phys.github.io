const VALID_CATEGORIES = new Set([
  'old_questions', 'one_mark', 'objectives', 'calculations',
  'short_questions', 'definitions'
]);
const CALCULATION_SECTIONS = new Set(['given', 'find', 'solution', 'answer']);
const MATH_TOKEN = /\s+|(?:\d+(?:\.\d*)?|\.\d+)|(?:[\p{Script=Latin}\p{Script=Greek}]+)|[α-ωΑ-Ωϕφπ°%]|[()+\-−×*·/=<>≤≥≈_^\u2212]/uy;

function parseMathInput(source) {
  const text = String(source || '')
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => `_${'₀₁₂₃₄₅₆₇₈₉'.indexOf(digit)}`)
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => `^${'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(digit)}`)
    .replace(/⁻/g, '^-')
    .replace(/⁺/g, '^+');
  const tokens = [];
  let offset = 0;
  while (offset < text.length) {
    MATH_TOKEN.lastIndex = offset;
    const match = MATH_TOKEN.exec(text);
    if (!match) throw new Error(`Unsupported character “${text[offset]}” in equation.`);
    offset = MATH_TOKEN.lastIndex;
    if (!/^\s+$/.test(match[0])) tokens.push(match[0]);
  }
  if (!tokens.length) throw new Error('Equation cannot be empty.');
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  const parseAtom = () => {
    const token = take();
    if (!token) throw new Error('Equation is incomplete.');
    if (token === '(') {
      const value = parseRelation();
      if (take() !== ')') throw new Error('Equation has an unmatched parenthesis.');
      return value;
    }
    if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token) || /^[\p{Script=Latin}\p{Script=Greek}α-ωΑ-Ωϕφπ°%]+$/u.test(token)) {
      return token;
    }
    throw new Error(`Expected a number, symbol, or parenthesis before “${token}”.`);
  };
  const parsePower = () => {
    let value = parseAtom();
    while (peek() === '_' || peek() === '^') {
      const operator = take();
      let sign = '';
      if (peek() === '-' || peek() === '−') sign = take();
      const exponent = parseAtom();
      value = `${value}${operator}${sign}${exponent}`;
    }
    return value;
  };
  const startsAtom = (token) => token === '(' ||
    (token && (/^(?:\d|\.|[\p{Script=Latin}\p{Script=Greek}α-ωΑ-Ωϕφπ°%])/u.test(token)));
  const parseProduct = () => {
    let value = parsePower();
    while (true) {
      if (peek() === '/' || peek() === '*' || peek() === '×' || peek() === '·') {
        const operator = take();
        const right = parsePower();
        value = `${value}${operator}${right}`;
      } else if (startsAtom(peek())) {
        value = `${value} ${parsePower()}`;
      } else {
        return value;
      }
    }
  };
  const parseSum = () => {
    let value = parseProduct();
    while (peek() === '+' || peek() === '-' || peek() === '−') {
      value = `${value}${take()}${parseProduct()}`;
    }
    return value;
  };
  const parseRelation = () => {
    let value = parseSum();
    while (['=', '<', '>', '≤', '≥', '≈'].includes(peek())) {
      value = `${value}${take()}${parseSum()}`;
    }
    return value;
  };
  parseRelation();
  if (index !== tokens.length) {
    const token = peek();
    throw new Error(`Unexpected “${token}” in equation.`);
  }
  return true;
}

function requireText(value, label, maximum = 20000) {
  if (typeof value !== 'string' || value.length > maximum) {
    throw new Error(`${label} must be text no longer than ${maximum} characters.`);
  }
  return value;
}

function validateBlocks(blocks, label, { required = false } = {}) {
  if (!Array.isArray(blocks)) throw new Error(`${label} must be a list of blocks.`);
  if (blocks.length > 200) throw new Error(`${label} has too many blocks.`);
  let hasContent = false;
  for (const [index, block] of blocks.entries()) {
    if (!block || !['text', 'equation'].includes(block.type)) {
      throw new Error(`${label} block ${index + 1} has an invalid type.`);
    }
    const value = requireText(block.text, `${label} block ${index + 1}`);
    if (block.type === 'equation') {
      const lines = value.split(/\r?\n/);
      if (!lines.length || lines.some((line) => !line.trim())) {
        throw new Error(`${label} contains an empty equation line.`);
      }
      lines.forEach(parseMathInput);
      hasContent = true;
    } else if (value.trim()) {
      hasContent = true;
    }
  }
  if (required && !hasContent) throw new Error(`${label} is required.`);
}

function validateCalculation(content) {
  if (content.academicSchemaVersion !== 1 || !content.sections || typeof content.sections !== 'object') {
    throw new Error('Calculation content must use the supported structured schema.');
  }
  const { question, ...sections } = content.sections;
  if (!question || typeof question !== 'object') throw new Error('Question section is required.');
  validateBlocks(question.english, 'English question', { required: true });
  validateBlocks(question.myanmar || [], 'Myanmar question');
  for (const section of CALCULATION_SECTIONS) {
    validateBlocks(sections[section] || [], section, {
      required: section === 'solution' || section === 'answer'
    });
  }
  const unexpected = Object.keys(sections).filter((key) => !CALCULATION_SECTIONS.has(key));
  if (unexpected.length) throw new Error(`Unknown calculation section: ${unexpected[0]}.`);
}

function validateObjective(content) {
  const type = content.section;
  if (!['trueFalse', 'fillBlank', 'multipleChoice'].includes(type)) {
    throw new Error('Choose a supported objective question type.');
  }
  requireText(content.text, 'Question');
  if (!content.text.trim()) throw new Error('Question is required.');
  if (type === 'trueFalse' && typeof content.answer !== 'boolean') {
    throw new Error('True/False questions require a valid answer.');
  }
  if (type === 'fillBlank' &&
      (!Array.isArray(content.answer) || !content.answer.length ||
       content.answer.some((answer) => typeof answer !== 'string' || !answer.trim()))) {
    throw new Error('Fill-in-the-blank questions require at least one accepted answer.');
  }
  if (type === 'multipleChoice') {
    if (!Array.isArray(content.options) || content.options.length < 2 ||
        content.options.some((option) => typeof option !== 'string' || !option.trim())) {
      throw new Error('Multiple-choice questions require at least two non-empty options.');
    }
    const distinct = new Set(content.options.map((option) => option.trim().toLocaleLowerCase()));
    if (distinct.size !== content.options.length) throw new Error('Answer options must not be duplicated.');
    if (!Number.isInteger(content.correct) || content.correct < 0 || content.correct >= content.options.length) {
      throw new Error('Choose a valid correct answer option.');
    }
  }
}

export function validateAcademicRecord(record) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error('Academic record is required.');
  }
  const grade = Number(record.grade);
  const category = String(record.category || '');
  const chapter = String(record.chapter || '').trim();
  const title = String(record.title || '').trim();
  const content = record.content;
  if (![10, 11, 12].includes(grade)) throw new Error('Choose Grade 10, 11, or 12.');
  if (!VALID_CATEGORIES.has(category)) throw new Error('Choose a supported academic content type.');
  if (!chapter || chapter.length > 120) throw new Error('Chapter or set is required.');
  if (!title || title.length > 300) throw new Error('Title is required and must be under 300 characters.');
  if (!content || typeof content !== 'object' || Array.isArray(content)) {
    throw new Error('Content must be a JSON object.');
  }
  if (Buffer.byteLength(JSON.stringify(content), 'utf8') > 1024 * 1024) {
    throw new Error('Academic content exceeds the 1 MB limit.');
  }
  if (category === 'calculations' && content.academicSchemaVersion === 1) {
    validateCalculation(content);
  } else if (category === 'objectives') {
    validateObjective(content);
  } else if (category === 'definitions' && content.academicSchemaVersion === 1) {
    if (!Array.isArray(content.englishParagraphs) || !Array.isArray(content.myanmarParagraphs)) {
      throw new Error('Definitions require separate English and Myanmar paragraph lists.');
    }
    if (!content.englishParagraphs.some((item) => String(item).trim()) &&
        !content.myanmarParagraphs.some((item) => String(item).trim())) {
      throw new Error('Add at least one definition paragraph.');
    }
  } else if (category === 'short_questions' && content.academicSchemaVersion === 1) {
    if (!Array.isArray(content.englishQuestion) || !content.englishQuestion.some((item) => String(item).trim())) {
      throw new Error('English question is required.');
    }
    if (!Array.isArray(content.myanmarQuestion) || !Array.isArray(content.answerParagraphs)) {
      throw new Error('Short questions require Myanmar translation and answer paragraph lists.');
    }
  } else if (category === 'one_mark') {
    const question = String(content.question || content.text || '').trim();
    if (!question || !String(content.answer || '').trim()) {
      throw new Error('One-mark question and answer are required.');
    }
  }
  const sortOrder = Number(record.sortOrder ?? 0);
  if (!Number.isSafeInteger(sortOrder)) throw new Error('Sort order must be a whole number.');
  return {
    id: record.id ? String(record.id) : undefined,
    grade,
    category,
    chapter,
    title,
    content,
    sortOrder,
    active: record.active !== false
  };
}

export function validateEquationInput(value) {
  return parseMathInput(value);
}
