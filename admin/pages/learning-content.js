const grade = document.getElementById('grade');
const category = document.getElementById('category');
const chapter = document.getElementById('chapter');
const search = document.getElementById('search');
const records = document.getElementById('records');
const message = document.getElementById('message');
const editor = document.getElementById('editor');
const workspace = document.getElementById('content-workspace');
const browser = document.querySelector('.content-browser');
const contentFields = document.getElementById('content-fields');
const titleLabel = document.getElementById('title-label');
const previewFrame = document.getElementById('customer-preview-frame');
const versionList = document.getElementById('version-list');
const discardDialog = document.getElementById('discard-dialog');
const chapterCounts = {
    10: { objectives: 11, calculations: 11, definitions: 11 },
    11: { objectives: 12, calculations: 12, definitions: 12 },
    12: { old_questions: 13, objectives: 13, calculations: 13, definitions: 13, short_questions: 13 }
};
const categoryOptions = {
    10: [['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['definitions', 'Definitions']],
    11: [['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['definitions', 'Definitions']],
    12: [['old_questions', 'Old questions'], ['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['definitions', 'Definitions'], ['short_questions', 'Short questions']]
};
const categoryLabels = Object.fromEntries(Object.values(categoryOptions).flat());
const customerPageBase = 'https://customer-three-kappa.vercel.app/page/';
const customerPreviewUrl = `${customerPageBase}admin-content-preview.html`;
let editingRow = null;
let initialContentFields = {};
let loadedRows = [];
let editorDirty = false;
let editorConversionConfirmed = false;
let editorFormatConversionConfirmed = false;
let saveInProgress = false;

function setMessage(text, isError = false) {
    message.textContent = text;
    message.classList.toggle('is-error', isError);
}

function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
}

function objectiveOptionLabel(index) {
    let value = index + 1;
    let label = '';
    while (value > 0) {
        value -= 1;
        label = String.fromCharCode(65 + (value % 26)) + label;
        value = Math.floor(value / 26);
    }
    return label;
}

function markEditorDirty() {
    if (editor.hidden) return;
    editorDirty = true;
    updateDraftCompare();
}

function makeField(labelText, value = '', options = {}) {
    const label = element('label', 'content-field', labelText);
    const control = element(options.multiline ? 'textarea' : 'input');
    if (!options.multiline) control.type = options.type || 'text';
    if (options.rows) control.rows = options.rows;
    if (options.placeholder) control.placeholder = options.placeholder;
    if (options.step) control.step = options.step;
    if (options.min !== undefined) control.min = options.min;
    if (options.max !== undefined) control.max = options.max;
    if (options.required) control.required = true;
    if (options.field) control.dataset.field = options.field;
    control.value = value ?? '';
    label.append(control);
    return label;
}

function makeSelect(labelText, choices, selected, field) {
    const label = element('label', 'content-field', labelText);
    const select = element('select');
    if (field) select.dataset.field = field;
    choices.forEach(([value, text]) => {
        const option = element('option', '', text);
        option.value = value;
        select.append(option);
    });
    select.value = selected;
    label.append(select);
    return label;
}

function makeCheckbox(labelText, checked, field) {
    const label = element('label', 'content-field');
    const input = element('input');
    input.type = 'checkbox';
    input.checked = Boolean(checked);
    input.dataset.field = field;
    label.append(input, document.createTextNode(labelText));
    return label;
}

function getField(field) {
    return contentFields.querySelector(`[data-field="${field}"]`);
}

function paragraphsToText(paragraphs) {
    if (typeof paragraphs === 'string') return paragraphs;
    if (!Array.isArray(paragraphs)) return '';
    return paragraphs.map((paragraph) => {
        const parts = typeof paragraph === 'string' ? [{ text: paragraph }]
            : Array.isArray(paragraph) ? paragraph : [paragraph];
        return parts.map((part) => part?.text ?? part?.plain ??
            (part?.image ? `[Image${part.alt ? `: ${part.alt}` : ''}]` : '')).join('');
    }).join('\n');
}

function containsRichParts(value) {
    if (Array.isArray(value)) return value.some(containsRichParts);
    if (!value || typeof value !== 'object') return false;
    if (value.math === true || value.image || value.tex) return true;
    return Object.values(value).some(containsRichParts);
}

function richContentSourceText(content) {
    return [content.paragraphs, content.question, content.answer]
        .map(paragraphsToText)
        .filter(Boolean)
        .join('\n\n');
}

function textToParagraphs(text) {
    return text.split(/\r?\n/).map((line) => [{ text: line }]);
}

function splitDefinitionLanguages(paragraphs) {
    let english = '';
    let myanmar = '';
    const append = (value) => {
        String(value).split(/([\u1000-\u109f]+)/).forEach((part) => {
            if (!part) return;
            if (/^[\u1000-\u109f]+$/.test(part)) myanmar += part;
            else english += part;
        });
    };
    (Array.isArray(paragraphs) ? paragraphs : []).forEach((paragraph) => {
        const parts = Array.isArray(paragraph) ? paragraph : [paragraph];
        parts.forEach((part) => append(part?.text ?? part?.plain ??
            (part?.image ? `[Image${part.alt ? `: ${part.alt}` : ''}]` : '')));
        english += '\n';
        myanmar += '\n';
    });
    return { english: english.trim(), myanmar: myanmar.trim() };
}

function getDefinitionTranslations(content) {
    if (Array.isArray(content.paragraphTranslations) && content.paragraphTranslations.some(Boolean)) {
        return content.paragraphTranslations;
    }
    return [];
}

function getObjectiveKind(content = {}) {
    if (['trueFalse', 'fillBlank', 'multipleChoice'].includes(content.section)) return content.section;
    if (Array.isArray(content.options)) return 'multipleChoice';
    if (Array.isArray(content.answer)) return 'fillBlank';
    if (typeof content.answer === 'boolean' || ['true', 'false'].includes(content.answer)) return 'trueFalse';
    return 'multipleChoice';
}

function addObjectiveFields(kind, content = {}) {
    const question = makeField('Question', content.text || '', {
        field: 'objective-question', multiline: true, rows: 3, required: true
    });
    contentFields.append(question);
    if (kind === 'trueFalse') {
        contentFields.append(makeSelect('Answer', [['true', 'True'], ['false', 'False']],
            String(content.answer === true), 'objective-answer'));
        return;
    }
    if (kind === 'fillBlank') {
        const answers = Array.isArray(content.answer) ? content.answer.join('\n')
            : content.answer == null ? '' : String(content.answer);
        contentFields.append(makeField('Answer (one accepted answer per line)', answers, {
            field: 'objective-answer', multiline: true, rows: 3, required: true
        }));
        return;
    }
    const optionHost = element('div', 'objective-option-editor');
    const optionRows = element('div', 'objective-option-rows');
    const correctLabel = element('label', 'content-field', 'Correct answer');
    const correctSelect = element('select');
    correctSelect.dataset.field = 'objective-correct';
    correctLabel.append(correctSelect);
    const refreshOptions = () => {
        [...optionRows.children].forEach((item, index) => {
            item.querySelector('.objective-option-letter').textContent = String.fromCharCode(65 + index);
        });
        const values = [...optionRows.querySelectorAll('[data-objective-option]')]
            .map((input) => input.value.trim());
        const selected = Number(correctSelect.value);
        correctSelect.replaceChildren();
        values.forEach((value, index) => {
            const option = element('option', '', `${objectiveOptionLabel(index)} · ${value || `Option ${index + 1}`}`);
            option.value = String(index);
            correctSelect.append(option);
        });
        if (values.length) correctSelect.value = String(Number.isInteger(selected)
            ? Math.max(0, Math.min(selected, values.length - 1))
            : Math.max(0, Math.min(Number(content.correct) || 0, values.length - 1)));
    };
    const addOption = (value = '') => {
        const row = element('div', 'objective-option-row');
        const label = element('span', 'objective-option-letter');
        const input = element('input');
        input.type = 'text';
        input.value = value;
        input.placeholder = 'Answer option';
        input.dataset.objectiveOption = 'true';
        const remove = element('button', 'secondary', 'Remove');
        remove.type = 'button';
        remove.addEventListener('click', () => {
            if (optionRows.children.length <= 2) return;
            const removedIndex = [...optionRows.children].indexOf(row);
            const selectedIndex = Number(correctSelect.value);
            row.remove();
            const nextIndex = selectedIndex > removedIndex
                ? selectedIndex - 1
                : selectedIndex === removedIndex
                    ? Math.min(removedIndex, optionRows.children.length - 1)
                    : selectedIndex;
            correctSelect.value = String(nextIndex);
            refreshOptions();
        });
        input.addEventListener('input', refreshOptions);
        row.append(label, input, remove);
        optionRows.append(row);
        [...optionRows.children].forEach((item, index) => {
            item.querySelector('.objective-option-letter').textContent = objectiveOptionLabel(index);
        });
        refreshOptions();
    };
    const existing = Array.isArray(content.options) ? [...content.options] : [];
    while (existing.length < 3) existing.push('');
    existing.forEach((value) => addOption(value));
    correctSelect.value = String(Number.isInteger(content.correct) ? content.correct : 0);
    const add = element('button', 'secondary', '+ Add option');
    add.type = 'button';
    add.addEventListener('click', () => addOption());
    optionHost.append(correctLabel, add,
        element('p', 'field-note', 'A, B, C အညွှန်းကို အလိုအလျောက်စီပေးမည်။ Correct answer ကို option စာသားထဲမှ ရွေးပါ။'));
    contentFields.append(optionHost);
}

function addSolutionLine(value = '', options = {}) {
    const line = element('div', 'line-row');
    const input = element('input');
    input.type = 'text';
    input.value = value;
    input.placeholder = `Solution line ${contentFields.querySelectorAll('[data-solution-line]').length + 1}`;
    input.dataset.solutionLine = 'true';
    if (options.protectedLine) {
        input.readOnly = true;
        input.title = 'This formula line is read-only to preserve its MathML formatting.';
    }
    const remove = element('button', 'secondary', 'Remove');
    remove.type = 'button';
    remove.disabled = Boolean(options.formatted);
    remove.addEventListener('click', () => line.remove());
    line.append(input, remove);
    return line;
}

// Structured blocks keep prose and equations in separate, ordered fields.
function renderCalculationBlocks(content) {
    const host = element('section', 'calculation-block-editor');
    const sectionNames = [
        ['given', 'ပေးထားချက်'], ['find', 'ရှာရန်'],
        ['solution', 'တွက်နည်း'], ['answer', 'အဖြေ']
    ];
    const schema = content.sections || {};
    const legacyFlat = Array.isArray(content.editorBlocks) ? content.editorBlocks : [];
    const addBlock = (section, language, kind, value = '') => {
        const card = element('article', 'editor-block');
        const head = element('div', 'editor-block-head');
        head.append(element('span', '', kind === 'equation' ? 'Equation' : 'စာသား'));
        const remove = element('button', 'secondary', 'ဖယ်ရန်');
        remove.type = 'button';
        remove.addEventListener('click', () => card.remove());
        head.append(remove);
        const input = element('textarea');
        input.rows = kind === 'equation' ? 2 : 3;
        input.dataset.editorBlock = section;
        if (language) input.dataset.editorLanguage = language;
        input.dataset.blockType = kind;
        input.placeholder = kind === 'equation'
            ? 'ဥပမာ α = (ω − ω_0) / t · Equation တစ်ကြောင်းစီရေးပါ'
            : 'စာသားရေးပါ။ စာပိုဒ်ခွဲရန် လိုင်းအသစ်သုံးပါ။';
        input.value = value;
        card.append(head, input);
        sectionHost(section, language).append(card);
    };
    const sectionHost = (key, language = '') =>
        host.querySelector(`[data-section="${key}"][data-language="${language}"] .editor-section-blocks`);
    const addSection = (parent, key, label, language = '', blocks = []) => {
        const section = element('section', 'editor-section');
        section.dataset.section = key;
        section.dataset.language = language;
        section.append(element('h3', '', label));
        const blockHost = element('div', 'editor-section-blocks');
        section.append(blockHost);
        const actions = element('div', 'editor-mode-bar');
        [['text', 'စာသားထည့်ရန်'], ['equation', 'Equation ထည့်ရန်']].forEach(([kind, text]) => {
            const button = element('button', 'secondary', `＋ ${text}`);
            button.type = 'button';
            button.addEventListener('click', () => {
                addBlock(key, language, kind);
                markEditorDirty();
            });
            actions.append(button);
        });
        section.append(actions);
        parent.append(section);
        blocks.forEach((block) => addBlock(key, language, block.type, block.text || ''));
    };
    const question = element('section', 'editor-section');
    question.dataset.section = 'question';
    question.append(element('h3', '', 'မေးခွန်း'));
    host.append(question);
    addSection(question, 'question', 'English question', 'english', schema.question?.english || legacyFlat
        .filter((block) => block.section === 'question').map(({ type, text }) => ({ type, text })));
    addSection(question, 'question', 'မြန်မာဘာသာပြန်', 'myanmar', schema.question?.myanmar || []);
    sectionNames.forEach(([key, label]) => {
        addSection(host, key, label, '', schema[key] || legacyFlat
            .filter((block) => block.section === key).map(({ type, text }) => ({ type, text })));
    });
    contentFields.append(host);
    return host;
}

function serializeCalculationBlocks() {
    const readBlocks = (section, language = '') => {
        const selector = `[data-editor-block="${section}"]${language ? `[data-editor-language="${language}"]` : ':not([data-editor-language])'}`;
        return [...contentFields.querySelectorAll(selector)].flatMap((field) =>
            field.dataset.blockType === 'equation'
                ? field.value.split(/\r?\n/).map((text) => ({ type: 'equation', text }))
                : [{ type: 'text', text: field.value }]
        );
    };
    return {
        question: { english: readBlocks('question', 'english'), myanmar: readBlocks('question', 'myanmar') },
        given: readBlocks('given'),
        find: readBlocks('find'),
        solution: readBlocks('solution'),
        answer: readBlocks('answer')
    };
}

function legacyMathText(node) {
    const tag = node.tagName?.toLowerCase();
    const children = [...(node.childNodes || [])].map(legacyMathText);
    if (tag === 'mfrac') return `(${children[0] || ''})/(${children[1] || ''})`;
    if (tag === 'msup') return `${children[0] || ''}^(${children[1] || ''})`;
    if (tag === 'msub') return `${children[0] || ''}_(${children[1] || ''})`;
    if (tag === 'msubsup') return `${children[0] || ''}_(${children[1] || ''})^(${children[2] || ''})`;
    if (tag === 'msqrt' || tag === 'mroot') {
        throw new Error('Legacy root notation cannot be converted automatically. Re-enter this equation in the equation editor.');
    }
    if (tag === 'math' || tag === 'mrow') return children.join('');
    if (tag === 'mi' || tag === 'mn' || tag === 'mo' || tag === 'mtext') return node.textContent || '';
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (tag === 'sup') return `^(${children.join('')})`;
    if (tag === 'sub') return `_(${children.join('')})`;
    return children.join('');
}

function legacyNodeText(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    if (node.tagName.toLowerCase() === 'math') return legacyMathText(node);
    if (node.tagName.toLowerCase() === 'br') return '\n';
    const value = [...node.childNodes].map(legacyNodeText).join('');
    if (node.tagName.toLowerCase() === 'sup') return `^(${value})`;
    if (node.tagName.toLowerCase() === 'sub') return `_(${value})`;
    return value;
}

function legacyCalculationBlocks(content) {
    if (!content.html) {
        const solution = Array.isArray(content.solution) ? content.solution
            : content.solution == null ? [] : String(content.solution).split(/\r?\n/);
        const answer = Array.isArray(content.answer) ? content.answer
            : content.answer == null ? [] : String(content.answer).split(/\r?\n/);
        return {
            question: { english: [{ type: 'text', text: String(content.question || '') }], myanmar: [] },
            given: [], find: [],
            solution: solution.map((text) => ({ type: 'text', text: String(text) })),
            answer: answer.map((text) => ({ type: 'text', text: String(text) }))
        };
    }
    const template = document.createElement('template');
    template.innerHTML = content.html;
    const blocksFrom = (selector, equation = false) => {
        const nodes = [...template.content.querySelectorAll(selector)];
        return nodes.flatMap((node) => {
            const text = legacyNodeText(node).trim();
            if (!text) return [];
            const isEquation = equation && (node.querySelector('math') || text.includes('='));
            return [{ type: isEquation ? 'equation' : 'text', text }];
        });
    };
    const directQuestion = [...template.content.querySelectorAll('.problem-question > p, .problem-question > .numbered-question')]
        .map((node) => legacyNodeText(node).trim()).filter(Boolean).join('\n');
    const translation = blocksFrom('.answer-translation');
    const solution = [...template.content.querySelectorAll('.solution-step')].flatMap((step) => {
        const heading = step.querySelector(':scope > h4');
        const lines = [...step.querySelectorAll('.equation-lines > .equation')].map((node) => {
            const text = legacyNodeText(node).trim();
            return text ? { type: 'equation', text } : null;
        }).filter(Boolean);
        return [
            ...(heading?.textContent.trim() ? [{ type: 'text', text: heading.textContent.trim() }] : []),
            ...lines
        ];
    });
    const answer = [...template.content.querySelectorAll('.result-row')].map((row) =>
        [...row.children].map(legacyNodeText).join(' ').trim()
    ).filter(Boolean).map((text) => ({ type: 'text', text }));
    return {
        question: {
            english: directQuestion ? [{ type: 'text', text: directQuestion }] : [],
            myanmar: translation
        },
        given: blocksFrom('.given-values > div', true),
        find: blocksFrom('.find-values > div', true),
        solution,
        answer
    };
}

function isEquationSyntaxValid(source) {
    const text = String(source || '').trim()
        .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => `_${'₀₁₂₃₄₅₆₇₈₉'.indexOf(digit)}`)
        .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => `^${'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(digit)}`)
        .replace(/⁻/g, '^-')
        .replace(/⁺/g, '^+');
    if (!text || !/^[\p{Script=Latin}\p{Script=Greek}\dα-ωΑ-Ωϕφπ°%.\s()+\-−×*·/=<>≤≥≈_^]+$/u.test(text)) return false;
    let depth = 0;
    for (const character of text) {
        if (character === '(') depth += 1;
        if (character === ')' && --depth < 0) return false;
    }
    if (depth !== 0 || /(?:[+×*·/=<>≤≥≈_^])\s*$/.test(text)) return false;
    return !/(?:[+×*·/=<>≤≥≈])\s*(?:[+×*·/=<>≤≥≈])/.test(text);
}

function getHtmlLineInfo(html, selector) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    const selected = template.content.querySelector(selector);
    if (!selected) return { template, lines: [], points: [] };

    let text = '';
    const points = [];
    const appendBoundary = () => {
        text += '\n';
        points.push(null);
    };
    const visit = (node, isRoot = false) => {
        if (node.nodeType === 3) {
            for (let offset = 0; offset < node.data.length; offset += 1) {
                text += node.data[offset];
                points.push({ node, offset });
            }
            return;
        }
        if (node.nodeType !== 1) return;
        const tag = node.tagName.toLowerCase();
        if (tag === 'br') {
            appendBoundary();
            return;
        }
        if (tag === 'script' || tag === 'style') return;
        node.childNodes.forEach((child) => visit(child));
        if (!isRoot && ['p', 'div', 'li'].includes(tag)) appendBoundary();
    };
    visit(selected, true);

    const lines = [];
    const addLine = (end) => {
        const value = text.slice(start, end);
        const trimmed = value.trim();
        if (!trimmed) return;
        const lineStart = start + value.length - value.trimStart().length;
        const lineEnd = end - (value.length - value.trimEnd().length);
        const hasFormula = points.slice(lineStart, lineEnd).some((point) =>
            point?.node.parentElement?.closest('math, .equation, .equation-lines'));
        lines.push({ text: trimmed, start: lineStart, end: lineEnd, hasFormula });
    };
    let start = 0;
    const lineBreak = /\r?\n/g;
    let match;
    while ((match = lineBreak.exec(text))) {
        addLine(match.index);
        start = lineBreak.lastIndex;
    }
    addLine(text.length);
    return { template, lines, points };
}

function htmlToLines(html, selector) {
    return getHtmlLineInfo(html, selector).lines.map((line) => line.text).join('\n');
}

function customerCalculationPreviewDocument(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('script,style,iframe,object,embed,form,link,meta,base')
        .forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
        [...node.attributes].forEach((attribute) => {
            const name = attribute.name.toLowerCase();
            const value = attribute.value.trim().toLowerCase();
            if (name.startsWith('on') || name === 'srcdoc' ||
                (['href', 'src', 'xlink:href'].includes(name) && value.startsWith('javascript:'))) {
                node.removeAttribute(attribute.name);
            }
        });
    });
    return `<!doctype html>
<html lang="my">
<head>
<meta charset="utf-8">
<base href="${customerPageBase}">
<link rel="stylesheet" href="../style.css">
<link rel="stylesheet" href="calculation.css">
<link rel="stylesheet" href="g12-calculation-format.css">
<style>html,body{margin:0;padding:0;background:#f7f9fc} .problem-list-container{padding:8px}</style>
<script>window.MathJax={tex:{inlineMath:[['\\\\(','\\\\)']],displayMath:[['\\\\[','\\\\]']]}};</script>
<script async src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-mml-chtml.js"></script>
</head>
<body>
<main class="problem-list-container">${template.innerHTML}</main>
<script src="g12-calculation-layout.js?phase=prepare"></script>
<script src="calculation-format.js"></script>
<script src="g12-calculation-layout.js?phase=finish"></script>
<script>
const reportHeight=()=>parent.postMessage({type:'customer-calculation-preview-height',height:document.documentElement.scrollHeight},'*');
window.addEventListener('load',()=>{const typeset=window.MathJax?.typesetPromise;if(typeset)typeset.call(window.MathJax,[document.body]).then(reportHeight).catch(reportHeight);else reportHeight();});
if(window.ResizeObserver)new ResizeObserver(reportHeight).observe(document.body);
setTimeout(reportHeight,300);
</script>
</body>
</html>`;
}

function makeCustomerCalculationPreview(html, title) {
    const preview = element('details', 'customer-preview');
    const summary = element('summary', '', 'Customer app မှာ ပြသပုံကို ကြည့်ရန်');
    const status = element('p', 'field-note', 'Customer app ရဲ့ format အတိုင်း preview ပြထားပါတယ်။');
    status.dataset.previewStatus = 'true';
    const frame = element('iframe', 'customer-preview-frame');
    frame.title = `Customer app preview: ${title}`;
    frame.loading = 'lazy';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.dataset.calculationPreview = 'true';
    frame.srcdoc = customerCalculationPreviewDocument(html);
    preview.append(summary, status, frame);
    return preview;
}

function textPointAt(points, position, affinity) {
    const step = affinity === 'right' ? 1 : -1;
    let index = affinity === 'right' ? position : position - 1;
    for (; index >= 0 && index < points.length; index += step) {
        const point = points[index];
        if (point) return { node: point.node, offset: point.offset + (affinity === 'left' ? 1 : 0) };
    }
    return null;
}

function replaceHtmlLines(html, selector, nextLines) {
    const info = getHtmlLineInfo(html, selector);
    const lines = nextLines.map((line) => String(line).trim()).filter(Boolean);
    if (lines.length !== info.lines.length) {
        throw new Error('ဤ formatted calculation တွင် စာကြောင်းအရေအတွက်ကို မပြောင်းဘဲ ပြင်ဆင်ပါ။ မူရင်း format ကို မပြောင်းလဲထားပါ။');
    }

    for (let index = info.lines.length - 1; index >= 0; index -= 1) {
        const current = info.lines[index];
        const replacement = lines[index];
        if (current.text === replacement) continue;
        if (current.hasFormula) {
            throw new Error('Equation ပါသော စာကြောင်းကို ဤနေရာမှ မပြင်နိုင်ပါ။ မူရင်း equation format ကို မပြောင်းလဲထားပါ။');
        }

        let prefix = 0;
        while (prefix < current.text.length && prefix < replacement.length &&
            current.text[prefix] === replacement[prefix]) prefix += 1;
        let suffix = 0;
        while (suffix < current.text.length - prefix && suffix < replacement.length - prefix &&
            current.text[current.text.length - 1 - suffix] === replacement[replacement.length - 1 - suffix]) {
            suffix += 1;
        }

        const start = current.start + prefix;
        const end = current.end - suffix;
        const startAffinity = start === end && start === current.end ? 'left' : 'right';
        const startPoint = textPointAt(info.points, start, startAffinity)
            || textPointAt(info.points, start, startAffinity === 'right' ? 'left' : 'right');
        const endPoint = start === end ? startPoint : textPointAt(info.points, end, 'left');
        if (!startPoint || !endPoint) {
            throw new Error('Formatted calculation စာသားကို မဖတ်နိုင်ပါ။ မူရင်း content ကို မပြောင်းလဲထားပါ။');
        }

        const ownerDocument = info.template.content.ownerDocument;
        const range = ownerDocument.createRange();
        range.setStart(startPoint.node, startPoint.offset);
        range.setEnd(endPoint.node, endPoint.offset);
        range.deleteContents();
        const insertedText = replacement.slice(prefix, replacement.length - suffix);
        if (insertedText) range.insertNode(ownerDocument.createTextNode(insertedText));
    }
    return info.template.innerHTML;
}

function calculationFields(content, row) {
    let question = content.question || '';
    let solution = Array.isArray(content.solution) ? content.solution
        : content.solution == null ? [] : String(content.solution).split(/\r?\n/);
    const questionSelector = '.problem-question, .problem-content > p, .problem-card p';
    const answerSelector = '.problem-answer, .problem-content details > div';
    const questionInfo = content.html ? getHtmlLineInfo(content.html, questionSelector) : null;
    const answerInfo = content.html ? getHtmlLineInfo(content.html, answerSelector) : null;
    if (content.html) {
        question ||= questionInfo.lines.map((line) => line.text).join('\n');
        if (!solution.length) {
            solution = answerInfo.lines.map((line) => line.text);
        }
    }
    question ||= row?.title || '';
    if (content.html) {
        contentFields.append(element('p', 'field-note',
            'ဤ calculation ၏ MathML နှင့် card format ကို ထိန်းသိမ်းရန် စာကြောင်းအရေအတွက်ကို မပြောင်းပါနှင့်။ Equation ပါသော line များကို ပြင်၍မရပါ။'));
    }
    const questionField = makeField('Question', question, {
        field: 'calculation-question', multiline: true, rows: 3, required: true
    });
    const solutionLabel = element('div', 'solution-editor');
    const heading = element('strong', '', 'Solution steps');
    const lines = element('div', 'solution-lines');
    (solution.length ? solution : ['']).forEach((line, index) => lines.append(addSolutionLine(line, {
        formatted: Boolean(content.html),
        protectedLine: Boolean(answerInfo?.lines[index]?.hasFormula)
    })));
    const add = element('button', 'secondary', 'Add line');
    add.type = 'button';
    add.disabled = Boolean(content.html);
    add.addEventListener('click', () => lines.append(addSolutionLine()));
    solutionLabel.append(heading, lines, add);
    contentFields.append(questionField, solutionLabel);
    if (content.html && String(row?.grade) === '12') {
        const preview = makeCustomerCalculationPreview(content.html, row?.title || 'Calculation');
        const frame = preview.querySelector('[data-calculation-preview]');
        const status = preview.querySelector('[data-preview-status]');
        const refreshPreview = () => {
            try {
                let html = content.html;
                const updatedQuestion = questionField.querySelector('textarea').value.trim();
                const updatedSolution = [...lines.querySelectorAll('[data-solution-line]')]
                    .map((line) => line.value.trim());
                if (updatedQuestion !== question) {
                    html = replaceHtmlLines(html, questionSelector, updatedQuestion.split(/\r?\n/));
                }
                if (updatedSolution.join('\n') !== solution.join('\n')) {
                    html = replaceHtmlLines(html, answerSelector, updatedSolution);
                }
                frame.srcdoc = customerCalculationPreviewDocument(html);
                status.textContent = 'လက်ရှိ editor ထဲက စာသားအပြောင်းအလဲပါဝင်သည့် preview ဖြစ်ပါတယ်။';
                status.classList.remove('is-error');
            } catch (error) {
                status.textContent = error.message;
                status.classList.add('is-error');
            }
        };
        questionField.querySelector('textarea').addEventListener('change', refreshPreview);
        lines.querySelectorAll('[data-solution-line]').forEach((line) =>
            line.addEventListener('change', refreshPreview));
        contentFields.append(preview);
    }
    return {
        question: getField('calculation-question')?.value || '',
        solution: [...contentFields.querySelectorAll('[data-solution-line]')].map((line) => line.value).join('\n'),
        htmlBacked: Boolean(content.html)
    };
}

function addQuestionGroup(groupsHost, key, questions = []) {
    const group = element('section', 'question-group');
    const heading = element('h4', '', 'Question group');
    const keyField = makeField('Group ID', key, { field: 'group-key' });
    const rows = element('div', 'question-rows');
    const addRow = (question = {}) => {
        const row = element('div', 'question-row');
        row.append(
            makeField('Number', question.number ?? '', { field: 'question-number' }),
            makeField('Question', question.text ?? '', { field: 'question-text', multiline: true, rows: 2 }),
            makeField('Source', question.source ?? '', { field: 'question-source' })
        );
        const remove = element('button', 'secondary', 'Remove');
        remove.type = 'button';
        remove.addEventListener('click', () => row.remove());
        row.append(remove);
        rows.append(row);
    };
    questions.forEach(addRow);
    const actions = element('div', 'field-actions');
    const addQuestion = element('button', 'secondary', 'Add question');
    addQuestion.type = 'button';
    addQuestion.addEventListener('click', () => addRow());
    const removeGroup = element('button', 'delete-btn', 'Remove group');
    removeGroup.type = 'button';
    removeGroup.addEventListener('click', () => group.remove());
    actions.append(addQuestion, removeGroup);
    group.append(heading, keyField, rows, actions);
    groupsHost.append(group);
}

function addQuestionGroups(sectionName, groups) {
    const section = element('section', 'question-groups');
    section.dataset.questionSection = sectionName;
    section.append(element('h3', '', sectionName === 'sectionA' ? 'Section A' : 'Section B'));
    const list = element('div', 'question-group-list');
    Object.entries(groups || {}).forEach(([key, questions]) => addQuestionGroup(list, key, questions));
    const addGroup = element('button', 'secondary', 'Add question group');
    addGroup.type = 'button';
    addGroup.addEventListener('click', () => addQuestionGroup(list, '', []));
    section.append(list, addGroup);
    contentFields.append(section);
}

function renderOldQuestionFields(content, row, mode) {
    if (mode === 'html') {
        contentFields.append(
            element('p', 'field-note', 'ဤမှတ်တမ်းသည် legacy HTML paper ဖြစ်သည်။ HTML အပိုင်းကိုသာ တည်းဖြတ်နိုင်ပါသည်။'),
            makeField('Paper content (HTML)', content.html || '', {
                field: 'oq-html', multiline: true, rows: 12, required: true
            })
        );
        return;
    }
    const isPaper = mode === 'paper';
    const paper = isPaper ? (content.paper || {}) : content;
    const sectionA = paper.sectionA || (isPaper ? { '1': [], '2': [], '3': [] } : { A1: [], A2: [], A3: [] });
    const defaultSectionB = isPaper
        ? Object.fromEntries(['4a', '4b', '5a', '5b', '6a', '6b', '7a', '7b', '8a', '8b', '9a', '9b'].map((key) => [key, []]))
        : Object.fromEntries(['B4a', 'B4b', 'B5a', 'B5b', 'B6a', 'B6b', 'B7a', 'B7b', 'B8a', 'B8b', 'B9a', 'B9b'].map((key) => [key, []]));
    const sectionB = paper.sectionB || defaultSectionB;
    if (isPaper) {
        const selectedChapter = row?.chapter || document.getElementById('edit-chapter').value;
        const year = paper.year || Number(selectedChapter.match(/\d{4}/)?.[0]) || 2026;
        const set = paper.set || Number(selectedChapter.match(/(\d+)$/)?.[1]) || 1;
        const details = element('div', 'form-grid');
        const yearField = makeField('Paper year', year, { field: 'oq-year', type: 'number', min: 2000, max: 2100, required: true });
        const setField = makeField('Set number', set, { field: 'oq-set', type: 'number', min: 1, required: true });
        const sampleField = makeCheckbox('Sample question', paper.sample || /SQ/i.test(selectedChapter), 'oq-sample');
        const foreignField = makeCheckbox('Foreign paper', paper.foreign, 'oq-foreign');
        const updatePaperChapter = () => {
            const label = getField('oq-sample').checked
                ? `Set ${getField('oq-year').value} · SQ`
                : `Set ${getField('oq-year').value} · ${getField('oq-set').value}`;
            document.getElementById('edit-chapter').value = label;
        };
        yearField.querySelector('input').addEventListener('input', updatePaperChapter);
        setField.querySelector('input').addEventListener('input', updatePaperChapter);
        sampleField.querySelector('input').addEventListener('change', updatePaperChapter);
        details.append(
            yearField,
            setField,
            sampleField,
            foreignField
        );
        contentFields.append(details);
        if (!row?.chapter || !/^Set\s/i.test(row.chapter)) updatePaperChapter();
    } else {
        const selectedChapter = row?.chapter || document.getElementById('edit-chapter').value;
        const chapterNumber = content.chapter || Number(selectedChapter) || 1;
        const chapterField = makeField('Chapter number', chapterNumber, {
            field: 'oq-chapter', type: 'number', min: 1, required: true
        });
        chapterField.querySelector('input').addEventListener('change', (event) => {
            document.getElementById('edit-chapter').value = event.target.value;
        });
        contentFields.append(chapterField);
    }
    addQuestionGroups('sectionA', sectionA);
    addQuestionGroups('sectionB', sectionB);
}

function buildContentFields(row = {}) {
    contentFields.replaceChildren();
    const type = row.category || category.value;
    const content = row.content && typeof row.content === 'object' ? row.content : {};
    initialContentFields = {};
    titleLabel.textContent = type === 'definitions' ? 'Definition title' : 'Record title';
    const guidance = {
        definitions: String(row.grade || grade.value) === '12'
            ? 'လက်ရှိဘာသာပြန်ကို translation source မှ ပြထားသည်။ Save လုပ်လျှင် database ထဲသိမ်းမည်။ English paragraph တစ်ပိုဒ်စီအတွက် မြန်မာစာတစ်ကြောင်းစီထားပြီး ဘာသာပြန်မရှိပါက လိုင်းလွတ်ထားပါ။'
            : 'စာပိုဒ်တစ်ကြောင်းစီကို လိုင်းခွဲထည့်ပါ။ English နှင့် မြန်မာစာကို သီးခြားနေရာတွင် ပြင်ဆင်နိုင်ပါသည်။',
        objectives: 'မေးခွန်းအမျိုးအစားကို ရွေးပြီး မေးခွန်း၊ ရွေးချယ်စရာနှင့် အဖြေကို ပြင်ဆင်ပါ။',
        calculations: 'မေးခွန်းနှင့် အဖြေတွက်ချက်မှုအဆင့်များကို သီးခြားပြင်ဆင်ပါ။ အဆင့်အသစ်အတွက် Add line ကိုနှိပ်ပါ။',
        short_questions: 'မေးခွန်းနှင့် အဖြေစာသားကို သီးခြားပြင်ဆင်ပါ။ လိုင်းအသစ်တစ်ခုစီသည် စာပိုဒ်အသစ်ဖြစ်ပါမည်။',
        old_questions: 'မေးခွန်းများကို Section နှင့် အုပ်စုအလိုက် စီမံပါ။ မေးခွန်းတစ်ခုစီကို သက်ဆိုင်ရာအုပ်စုအောက်တွင် ထည့်ပါ။',
        one_mark: 'မေးခွန်းနှင့် အဖြေကို သီးခြားပြင်ဆင်ပါ။'
    };
    if (guidance[type]) contentFields.append(element('p', 'editor-guidance', guidance[type]));

    const hasRichLegacyParts = content.academicSchemaVersion !== 1 &&
        (type === 'definitions' && containsRichParts(content.paragraphs) ||
            type === 'short_questions' && (containsRichParts(content.question) || containsRichParts(content.answer)));
    if (hasRichLegacyParts && !editorFormatConversionConfirmed) {
        contentFields.append(
            element('p', 'draft-notice', 'ဤ legacy content တွင် MathML သို့မဟုတ် image ပါဝင်သည်။ မပြောင်းဘဲထားလျှင် original format ကို အပြည့်အဝထိန်းသိမ်းပါမည်။ Convert လုပ်ပါက math ကို plain text အဖြစ်ပြောင်းပြီး image များကို alt စာသားဖြင့်သာ ထည့်မည်။ Published original သည် Publish အတည်ပြုမချင်း မပြောင်းလဲပါ။'),
            element('pre', 'legacy-source', richContentSourceText(content) || 'Rich content ရှိသည်။')
        );
        const convert = element('button', 'secondary', 'ဒီ record ကို text editor သို့ ပြောင်းရန်');
        convert.type = 'button';
        convert.addEventListener('click', () => {
            if (!confirm('ဤ record ၏ rich math/image format ကို plain text သို့ ပြောင်းမည်လား? Original published content သည် Publish အတည်ပြုမချင်း မပြောင်းလဲပါ။')) return;
            editorFormatConversionConfirmed = true;
            buildContentFields(row);
            markEditorDirty();
        });
        contentFields.append(convert);
        initialContentFields = { richLegacy: true };
        return;
    }

    if (type === 'definitions') {
        const languages = splitDefinitionLanguages(content.paragraphs);
        const english = content.academicSchemaVersion === 1
            ? (content.englishParagraphs || []).join('\n')
            : content.paragraphTranslations?.some(Boolean)
                ? paragraphsToText(content.paragraphs)
                : languages.english;
        const myanmar = content.academicSchemaVersion === 1
            ? (content.myanmarParagraphs || []).join('\n')
            : content.paragraphTranslations?.some(Boolean)
                ? content.paragraphTranslations.map((translation) => translation || '').join('\n')
                : languages.myanmar;
        const title = content.title || row.title || '';
        contentFields.append(
            makeField('English definition', english, {
                field: 'definition-english', multiline: true, rows: 4
            }),
            makeField('Myanmar definition', myanmar, {
                field: 'definition-myanmar', multiline: true, rows: 4
            })
        );
        initialContentFields = {
            english,
            myanmar,
            academicSchemaVersion: content.academicSchemaVersion || null
        };
        document.getElementById('edit-title').value = title;
        return;
    }
    if (type === 'objectives') {
        const kind = getObjectiveKind(content);
        const selector = makeSelect('Objective type', [
            ['trueFalse', 'True / False'],
            ['fillBlank', 'Fill in the blank'],
            ['multipleChoice', 'Multiple choice']
        ], kind, 'objective-kind');
        selector.querySelector('select').addEventListener('change', () => {
            const questionText = getField('objective-question')?.value || content.text || '';
            contentFields.replaceChildren(selector);
            addObjectiveFields(getField('objective-kind').value, { ...content, text: questionText });
        });
        contentFields.append(selector);
        addObjectiveFields(kind, content);
        return;
    }
    if (type === 'short_questions') {
        const question = content.academicSchemaVersion === 1
            ? (content.englishQuestion || []).join('\n') : paragraphsToText(content.question);
        const translation = content.academicSchemaVersion === 1
            ? (content.myanmarQuestion || []).join('\n')
            : String(content.questionTranslation || '');
        const answer = content.academicSchemaVersion === 1
            ? (content.answerParagraphs || []).join('\n') : paragraphsToText(content.answer);
        contentFields.append(
            makeField('English question', question, { field: 'short-question', multiline: true, rows: 4, required: true }),
            makeField('Myanmar translation', translation, { field: 'short-translation', multiline: true, rows: 4 }),
            makeField('Answer', answer, { field: 'short-answer', multiline: true, rows: 4 })
        );
        initialContentFields = { question, translation, answer };
        return;
    }
    if (type === 'calculations') {
        if (!row.id) {
            initialContentFields = { calculationBlocks: renderCalculationBlocks({ sections: {} }) };
            return;
        }
        if (content.academicSchemaVersion === 1 || (!content.html && content.editorVersion === 1)) {
            initialContentFields = { calculationBlocks: renderCalculationBlocks(content) };
            return;
        }
        contentFields.append(
            element('p', 'draft-notice', content.html
                ? 'Legacy HTML / MathML record ဖြစ်သည်။ Original published content ကို မပြောင်းဘဲ ထားပါမည်။ ပြောင်းလဲရာတွင် equation တစ်ကြောင်းချင်းစီကို ပြန်စစ်ပြီးမှ draft သိမ်းပါ။'
                : 'Legacy calculation record ဖြစ်သည်။ Structured editor သို့ ကိုယ်တိုင်ပြောင်းပြီး အပိုင်းတိုင်းကို စစ်ဆေးရပါမည်။'),
            element('pre', 'legacy-source', content.html
                ? htmlToLines(content.html, '.problem-question, .given-list, .find-values, .solution-steps, .result-card')
                : [String(content.question || ''), ...(Array.isArray(content.solution) ? content.solution : [])].join('\n'))
        );
        const convert = element('button', 'secondary', 'ဒီ record ကို structured blocks သို့ ပြောင်းရန်');
        convert.type = 'button';
        convert.addEventListener('click', () => {
            if (!confirm('ဒီ record ၏ published version ကို မပြောင်းဘဲ structured draft စတင်မလား? ပြောင်းပြီးနောက် equation အားလုံးကို ကိုယ်တိုင်စစ်ဆေးပါ။')) return;
            try {
                const blocks = legacyCalculationBlocks(content);
                contentFields.replaceChildren(
                    element('p', 'draft-notice', 'Conversion ကို ဤ record တစ်ခုတည်းအတွက် စတင်ထားသည်။ Published original သည် Publish အတည်ပြုမချင်း မပြောင်းလဲပါ။')
                );
                renderCalculationBlocks({ sections: blocks });
                editorConversionConfirmed = Boolean(row.id && row.hasPublished);
                markEditorDirty();
                updateDraftCompare();
                refreshCustomerPreview();
            } catch (error) {
                setMessage(error.message, true);
            }
        });
        contentFields.append(convert);
        initialContentFields = { legacyCalculation: true };
        return;
    }
    if (type === 'old_questions') {
        const selectedChapter = row.chapter || chapter.value || '';
        const inferredMode = content.paper ? 'paper' : content.chapter != null ? 'chapter'
            : content.html ? 'html' : /^Set\s/i.test(selectedChapter) ? 'paper' : 'chapter';
        const modeSelector = makeSelect('OQ format', [
            ['chapter', 'Chapter question groups'],
            ['paper', 'Exam paper'],
            ...(content.html && !content.paper ? [['html', 'Legacy HTML paper']] : [])
        ], inferredMode, 'oq-mode');
        if (content.paper || content.chapter != null) modeSelector.querySelector('select').disabled = true;
        const renderMode = (mode) => {
            contentFields.replaceChildren(modeSelector);
            renderOldQuestionFields(content, row, mode);
        };
        modeSelector.querySelector('select').addEventListener('change', (event) => renderMode(event.target.value));
        renderMode(inferredMode);
        return;
    }
    if (type === 'one_mark') {
        contentFields.append(
            makeField('Question', content.question || content.text || '', {
                field: 'one-mark-question', multiline: true, rows: 3, required: true
            }),
            makeField('Answer', content.answer || '', { field: 'one-mark-answer', multiline: true, rows: 3 })
        );
    }
}

function rebuildChapters() {
    const count = chapterCounts[grade.value]?.[category.value] || 0;
    chapter.replaceChildren();
    const all = element('option', '', 'All chapters / sets');
    all.value = '';
    chapter.append(all);
    for (let i = 1; i <= count; i += 1) {
        const option = element('option', '', `Chapter ${i}`);
        option.value = String(i);
        chapter.append(option);
    }
    if (category.value === 'old_questions' && grade.value === '12') {
        const labels = [
            'Set 2024 · SQ',
            ...Array.from({ length: 7 }, (_, index) => `Set 2024 · ${index + 1}`),
            ...Array.from({ length: 12 }, (_, index) => `Set 2025 · ${index + 1}`),
            ...Array.from({ length: 3 }, (_, index) => `Set 2026 · ${index + 1}`)
        ];
        labels.forEach((label) => {
            const option = element('option', '', label);
            option.value = label;
            chapter.append(option);
        });
    }
}

function rebuildCategories() {
    const options = categoryOptions[grade.value] || [];
    const selected = category.value;
    category.replaceChildren();
    options.forEach(([value, text]) => {
        const option = element('option', '', text);
        option.value = value;
        category.append(option);
    });
    category.value = options.some(([value]) => value === selected) ? selected : options[0]?.[0] || '';
}

function showEditor(row = {}) {
    closeEditor();
    editingRow = row;
    editorConversionConfirmed = Boolean(
        row.id && row.hasPublished && row.category === 'calculations' &&
        row.publishedRecord?.content?.academicSchemaVersion !== 1 &&
        row.content?.academicSchemaVersion === 1
    );
    editorDirty = false;
    editorFormatConversionConfirmed = false;
    workspace.classList.add('has-editor');
    [grade, category, chapter, search, ...browser.querySelectorAll('button')].forEach((control) => {
        control.disabled = true;
    });
    document.getElementById('record-id').value = row.id || '';
    document.getElementById('edit-grade').value = row.grade || grade.value;
    const recordCategory = row.category || category.value;
    document.getElementById('edit-category').value = recordCategory;
    document.getElementById('edit-chapter').value = row.chapter || chapter.value || 'Chapter 1';
    document.getElementById('edit-title').value = row.title || '';
    document.getElementById('edit-order').value = row.sortOrder ?? 0;
    document.getElementById('edit-active').value = String(row.active !== false);
    document.getElementById('editor-heading').textContent = row.id ? 'Edit content' : 'Add content';
    document.getElementById('editor-summary').textContent = row.id
        ? `${row.title} · Grade ${row.grade} · ${categoryLabels[row.category] || row.category} · ${row.chapter}`
        : `Grade ${grade.value} · ${categoryLabels[category.value] || category.value} · ${chapter.value || 'Chapter 1'}`;
    buildContentFields(row);
    document.getElementById('draft-status').textContent = row.hasDraft
        ? `Draft သိမ်းပြီးပါပြီ (${row.draftUpdatedAt ? new Date(row.draftUpdatedAt).toLocaleString() : 'မ publish ရသေးပါ'})။ Customer တွင် မပြသသေးပါ။`
        : 'Draft မသိမ်းရသေးပါ။ Customer တွင် မပြသေးပါ။';
    document.getElementById('history-panel').hidden = !row.id;
    versionList.replaceChildren();
    previewFrame.hidden = true;
    updateDraftCompare();
    editor.hidden = false;
    loadVersionHistory(row.id);
    if (window.matchMedia('(max-width: 900px)').matches) {
        editor.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function closeEditor() {
    editor.hidden = true;
    workspace.classList.remove('has-editor');
    [grade, category, chapter, search, ...browser.querySelectorAll('button')].forEach((control) => {
        control.disabled = false;
    });
    editingRow = null;
    editorDirty = false;
    editorFormatConversionConfirmed = false;
    previewFrame.hidden = true;
    previewFrame.src = 'about:blank';
}

function renderRows(rows) {
    records.replaceChildren();
    const query = search.value.trim().toLocaleLowerCase();
    const filteredRows = query
        ? rows.filter((row) => `${row.title} ${row.chapter} ${categoryLabels[row.category] || row.category} ${JSON.stringify(row.content || {})}`
            .toLocaleLowerCase().includes(query))
        : rows;
    document.getElementById('count').textContent = query
        ? `Showing ${filteredRows.length} of ${rows.length} records`
        : `${rows.length} records`;
    if (!filteredRows.length) {
        records.append(element('div', 'empty', query
            ? 'No matching content. Try another search.'
            : 'No content found for this selection.'));
        return;
    }
    filteredRows.forEach((row) => {
        const card = element('article', 'record');
        const top = element('div', 'record-top');
        const info = element('div', 'record-info');
        const chapterLabel = /^Set\s/i.test(row.chapter) ? row.chapter : `Chapter ${row.chapter}`;
        const status = [
            row.hasDraft ? 'Draft not published' : '',
            row.active === false ? 'Hidden from customers' : ''
        ].filter(Boolean).join(' · ');
        info.append(
            element('h3', '', row.title),
            element('p', 'record-meta', `Grade ${row.grade} · ${categoryLabels[row.category] || row.category} · ${chapterLabel}${status ? ` · ${status}` : ''}`),
            element('p', 'record-preview', getRecordPreview(row) || 'No text preview available.')
        );
        const actions = element('div', 'record-actions');
        const edit = element('button', 'edit-btn', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', () => showEditor(row));
        const remove = element('button', 'delete-btn', 'Archive');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
            if (!confirm(`Archive “${row.title}”? It will no longer be shown to customers.`)) return;
            try {
                await AdminApi.deleteEducationalContent(row.id);
                await load();
                setMessage('Deleted.');
            } catch (error) {
                setMessage(error.message, true);
            }
        });
        actions.append(edit, remove);
        top.append(info, actions);
        card.append(top);
        records.append(card);
    });
}

function getRecordPreview(row) {
    const content = row.content && typeof row.content === 'object' ? row.content : {};
    let preview = '';
    if (row.category === 'definitions') {
        preview = content.academicSchemaVersion === 1
            ? [...(content.englishParagraphs || []), ...(content.myanmarParagraphs || [])].join('\n')
            : paragraphsToText(content.paragraphs);
    } else if (row.category === 'objectives') {
        preview = [content.text || '', ...(content.options || [])].filter(Boolean).join(' · ');
    } else if (row.category === 'short_questions') {
        preview = content.academicSchemaVersion === 1
            ? [...(content.englishQuestion || []), ...(content.myanmarQuestion || []), ...(content.answerParagraphs || [])].join('\n')
            : paragraphsToText(content.question);
    } else if (row.category === 'calculations') {
        preview = content.academicSchemaVersion === 1
            ? calculationContentText(content)
            : content.question || htmlToLines(content.html, '.problem-question, .problem-content > p, .problem-card p');
    } else if (row.category === 'old_questions') {
        const paper = content.paper || content;
        const count = ['sectionA', 'sectionB'].reduce((total, section) => {
            const groups = paper[section] || {};
            return total + Object.values(groups).reduce((groupTotal, questions) =>
                groupTotal + (Array.isArray(questions) ? questions.length : 0), 0);
        }, 0);
        preview = count ? `${count} questions in Section A and B`
            : content.html ? htmlToLines(content.html, '.problem-question, .problem-content > p, .problem-card p') : '';
    } else if (row.category === 'one_mark') {
        preview = content.question || content.text || '';
    }
    return String(preview).replace(/\s+/g, ' ').trim().slice(0, 320);
}

function calculationContentText(content) {
    const labels = {
        question: 'Question',
        given: 'ပေးထားချက်',
        find: 'ရှာရန်',
        solution: 'တွက်နည်း',
        answer: 'အဖြေ'
    };
    const sections = content.sections || {};
    return Object.entries(labels).map(([key, label]) => {
        const value = sections[key];
        const blocks = key === 'question'
            ? [...(value?.english || []), ...(value?.myanmar || [])]
            : value || [];
        return `${label}\n${blocks.map((block) => block.text || '').join('\n')}`;
    }).join('\n\n');
}

function getRecordText(row) {
    if (!row) return 'မူရင်း published record မရှိပါ။';
    const content = row.content && typeof row.content === 'object' ? row.content : {};
    if (row.category === 'calculations' && content.academicSchemaVersion === 1) {
        return calculationContentText(content);
    }
    if (row.category === 'definitions' && content.academicSchemaVersion === 1) {
        return `English definition\n${(content.englishParagraphs || []).join('\n')}\n\nMyanmar definition\n${(content.myanmarParagraphs || []).join('\n')}`;
    }
    if (row.category === 'short_questions' && content.academicSchemaVersion === 1) {
        return `English question\n${(content.englishQuestion || []).join('\n')}\n\nMyanmar translation\n${(content.myanmarQuestion || []).join('\n')}\n\nAnswer\n${(content.answerParagraphs || []).join('\n')}`;
    }
    return getRecordPreview(row) || htmlToLines(content.html, '.problem-question, .problem-content > p, .problem-card p') || JSON.stringify(content, null, 2);
}

function updateDraftCompare() {
    const original = editingRow?.hasPublished === false ? null : (
        editingRow?.publishedRecord || (editingRow?.id ? {
            ...editingRow,
            content: editingRow.publishedContent || editingRow.content
        } : null)
    );
    document.getElementById('original-content').textContent = getRecordText(original);
    let draftText;
    try {
        const record = {
            ...editingRow,
            grade: Number(document.getElementById('edit-grade').value || grade.value),
            category: document.getElementById('edit-category').value || category.value,
            title: document.getElementById('edit-title').value,
            chapter: document.getElementById('edit-chapter').value,
            content: createContent()
        };
        draftText = getRecordText(record);
    } catch {
        draftText = [...editor.querySelectorAll('#content-fields input, #content-fields textarea, #content-fields select')]
            .filter((field) => field.type !== 'button' && field.type !== 'checkbox')
            .map((field) => `${field.closest('label')?.firstChild?.textContent?.trim() || 'Content'}\n${field.value}`)
            .join('\n\n');
    }
    document.getElementById('draft-content').textContent = draftText || 'Content မဖြည့်ရသေးပါ။';
}

async function load() {
    closeEditor();
    setMessage('Loading…');
    records.replaceChildren();
    loadedRows = [];
    document.getElementById('count').textContent = 'Loading records…';
    try {
        const rows = await AdminApi.getEducationalContent({
            grade: grade.value,
            category: category.value,
            ...(chapter.value ? { chapter: chapter.value } : {})
        });
        loadedRows = rows;
        renderRows(loadedRows);
        setMessage('Loaded from database.');
    } catch (error) {
        document.getElementById('count').textContent = 'Records could not be loaded.';
        setMessage(error.message, true);
    }
}

function collectQuestionGroups(sectionName) {
    const section = contentFields.querySelector(`[data-question-section="${sectionName}"]`);
    const groups = {};
    section?.querySelectorAll('.question-group').forEach((group) => {
        const key = group.querySelector('[data-field="group-key"]').value.trim();
        if (!key) throw new Error('Question group ID ဖြည့်ပါ။');
        if (Object.hasOwn(groups, key)) throw new Error(`Question group ID ထပ်နေသည်: ${key}`);
        const questions = [];
        group.querySelectorAll('.question-row').forEach((row) => {
            const number = row.querySelector('[data-field="question-number"]').value.trim();
            const text = row.querySelector('[data-field="question-text"]').value.trim();
            const source = row.querySelector('[data-field="question-source"]').value.trim();
            if (!text) throw new Error(`${key} group အတွင်း မေးခွန်းစာသား မဖြည့်ရသေးပါ။`);
            const question = { text };
            if (number) question.number = /^\d+$/.test(number) ? Number(number) : number;
            if (source) question.source = source;
            questions.push(question);
        });
        groups[key] = questions;
    });
    return groups;
}

function createContent() {
    const type = document.getElementById('edit-category').value;
    const content = { ...(editingRow?.content || {}) };
    if (type === 'definitions') {
        if (initialContentFields.richLegacy && !editorFormatConversionConfirmed) return content;
        const english = getField('definition-english').value;
        const myanmar = getField('definition-myanmar').value;
        if (!english.trim() && !myanmar.trim()) throw new Error('English သို့မဟုတ် Myanmar အဓိပ္ပာယ် အနည်းဆုံးတစ်ခု ဖြည့်ပါ။');
        content.academicSchemaVersion = 1;
        content.englishParagraphs = english.split(/\r?\n/);
        content.myanmarParagraphs = myanmar.split(/\r?\n/);
        delete content.paragraphs;
        delete content.paragraphTranslations;
        return content;
    }
    if (type === 'objectives') {
        const kind = getField('objective-kind').value;
        const question = getField('objective-question').value.trim();
        if (!question) throw new Error('မေးခွန်းစာသား ဖြည့်ပါ။');
        const result = {
            ...content,
            section: kind,
            number: Number(content.number ?? 1),
            text: question
        };
        if (kind === 'trueFalse') {
            result.answer = getField('objective-answer').value === 'true';
            delete result.options;
            delete result.correct;
        } else if (kind === 'fillBlank') {
            const answers = getField('objective-answer').value.split(/\r?\n/).map((answer) => answer.trim()).filter(Boolean);
            if (!answers.length) throw new Error('အဖြေ အနည်းဆုံးတစ်ခု ထည့်ပါ။');
            result.answer = answers;
            delete result.options;
            delete result.correct;
        } else {
            const options = [...contentFields.querySelectorAll('[data-objective-option]')]
                .map((option) => option.value.trim());
            if (options.length < 2 || options.some((option) => !option)) {
                throw new Error('ရွေးချယ်စရာအနည်းဆုံး ၂ ခုကို အလွတ်မထားဘဲ ဖြည့်ပါ။');
            }
            if (new Set(options.map((option) => option.toLocaleLowerCase())).size !== options.length) {
                throw new Error('ရွေးချယ်စရာစာသားများ ထပ်နေပါသည်။ ထပ်နေသော option ကို ပြင်ပါ။');
            }
            const correct = Number(getField('objective-correct').value);
            if (!Number.isInteger(correct) || correct < 0 || correct >= options.length) {
                throw new Error('မှန်ကန်သောအဖြေကို ရွေးချယ်ပါ။');
            }
            result.options = options;
            result.correct = correct;
            delete result.answer;
        }
        return result;
    }
    if (type === 'short_questions') {
        if (initialContentFields.richLegacy && !editorFormatConversionConfirmed) return content;
        const question = getField('short-question').value;
        const translation = getField('short-translation').value;
        const answer = getField('short-answer').value;
        if (!question.trim()) throw new Error('မေးခွန်းစာသား ဖြည့်ပါ။');
        content.academicSchemaVersion = 1;
        content.englishQuestion = question.split(/\r?\n/);
        content.myanmarQuestion = translation.split(/\r?\n/);
        content.answerParagraphs = answer.split(/\r?\n/);
        delete content.question;
        delete content.questionTranslation;
        delete content.answer;
        return content;
    }
    if (type === 'calculations') {
        if (!contentFields.querySelector('[data-editor-block]')) {
            return content;
        }
        const sections = serializeCalculationBlocks();
        const hasText = (blocks) => blocks.some((block) => block.text.trim());
        if (!hasText(sections.question.english)) throw new Error('English question section is required.');
        if (!hasText(sections.solution)) throw new Error('At least one calculation step is required.');
        if (!hasText(sections.answer)) throw new Error('Final answer section is required.');
        Object.entries(sections).forEach(([key, value]) => {
            const blocks = key === 'question' ? [...value.english, ...value.myanmar] : value;
            blocks.filter((block) => block.type === 'equation').forEach((block, index) => {
                if (!block.text.trim()) throw new Error(`${key} equation ${index + 1} is empty.`);
                if (!isEquationSyntaxValid(block.text)) {
                    throw new Error(`${key} equation ${index + 1} has unsupported or incomplete math syntax. Input is unchanged.`);
                }
            });
        });
        content.academicSchemaVersion = 1;
        content.sections = sections;
        delete content.editorVersion;
        delete content.editorBlocks;
        delete content.html;
        delete content.question;
        delete content.solution;
        delete content.answer;
        return content;
    }
    if (type === 'old_questions') {
        const mode = getField('oq-mode').value;
        if (mode === 'html') return { ...content, html: getField('oq-html').value };
        const sectionA = collectQuestionGroups('sectionA');
        const sectionB = collectQuestionGroups('sectionB');
        if (mode === 'chapter') {
            delete content.paper;
            content.chapter = Number(getField('oq-chapter').value);
            content.sectionA = sectionA;
            content.sectionB = sectionB;
            return content;
        }
        const oldPaper = content.paper || {};
        const year = Number(getField('oq-year').value);
        const set = Number(getField('oq-set').value);
        const sample = getField('oq-sample').checked;
        const foreign = getField('oq-foreign').checked;
        const key = `${year}-${sample ? 'sample' : `set${set}`}`;
        content.paper = { ...oldPaper, key, year, set, sample, foreign, sectionA, sectionB };
        return content;
    }
    if (type === 'one_mark') {
        content.question = getField('one-mark-question').value.trim();
        content.answer = getField('one-mark-answer').value.trim();
        if (!content.question || !content.answer) throw new Error('One-mark question နှင့် answer နှစ်ခုစလုံး လိုအပ်ပါသည်။');
    }
    return content;
}

grade.addEventListener('change', () => { rebuildCategories(); rebuildChapters(); load(); });
category.addEventListener('change', () => { rebuildChapters(); load(); });
chapter.addEventListener('change', load);
document.getElementById('add').addEventListener('click', () => showEditor());
document.getElementById('cancel').addEventListener('click', requestEditorClose);
document.getElementById('close-editor').addEventListener('click', requestEditorClose);
search.addEventListener('input', () => renderRows(loadedRows));
editor.addEventListener('input', (event) => {
    if (event.target.matches('input:not([type="hidden"]), textarea, select')) markEditorDirty();
});
editor.addEventListener('change', (event) => {
    if (event.target.matches('input:not([type="hidden"]), textarea, select')) markEditorDirty();
});
editor.addEventListener('submit', async (event) => {
    event.preventDefault();
    try {
        await saveDraft();
    } catch {
        // saveDraft displays the validation or API error.
    }
});
contentFields.addEventListener('click', (event) => {
    if (event.target.closest('button')) queueMicrotask(markEditorDirty);
});
document.getElementById('publish-content').addEventListener('click', publishCurrentDraft);
document.getElementById('preview-draft').addEventListener('click', previewCurrentDraft);
document.getElementById('history-panel').addEventListener('toggle', (event) => {
    if (event.currentTarget.open) loadVersionHistory(editingRow?.id);
});
discardDialog.addEventListener('click', async (event) => {
    const action = event.target.closest('[data-discard-action]')?.dataset.discardAction;
    if (!action) return;
    if (action === 'cancel') {
        discardDialog.close();
        return;
    }
    if (action === 'discard') {
        discardDialog.close();
        closeEditor();
        return;
    }
    if (action === 'save') {
        discardDialog.close();
        try {
            await saveDraft();
            closeEditor();
        } catch {
            // saveDraft displays the error and keeps the editor open.
        }
    }
});
window.addEventListener('beforeunload', (event) => {
    if (!editor.hidden && editorDirty) {
        event.preventDefault();
        event.returnValue = '';
    }
});

function currentEditorRecord() {
    return {
        id: document.getElementById('record-id').value || undefined,
        grade: Number(document.getElementById('edit-grade').value),
        category: document.getElementById('edit-category').value,
        chapter: document.getElementById('edit-chapter').value.trim(),
        title: document.getElementById('edit-title').value.trim(),
        sortOrder: Number(document.getElementById('edit-order').value || 0),
        active: document.getElementById('edit-active').value === 'true',
        content: createContent()
    };
}

function updateLoadedRecord(record) {
    const index = loadedRows.findIndex((row) => row.id === record.id);
    if (index >= 0) loadedRows[index] = record;
    else loadedRows.push(record);
    renderRows(loadedRows);
}

async function saveDraft() {
    if (saveInProgress) return;
    saveInProgress = true;
    const saveButton = document.getElementById('save-draft');
    const originalText = saveButton.textContent;
    saveButton.disabled = true;
    saveButton.textContent = 'Saving draft…';
    try {
        const draft = currentEditorRecord();
        const saved = await AdminApi.saveEducationalContent(draft, {
            conversionConfirmed: editorConversionConfirmed
        });
        const previous = editingRow || {};
        editingRow = {
            ...previous,
            ...saved,
            id: saved.id || draft.id,
            grade: Number(saved.grade ?? draft.grade),
            sortOrder: Number(saved.sortOrder ?? draft.sortOrder),
            active: saved.active === undefined ? draft.active : saved.active === true || saved.active === 'true',
            publishedRecord: previous.publishedRecord || null,
            publishedContent: previous.publishedContent || null,
            hasPublished: previous.hasPublished === true,
            hasDraft: true
        };
        document.getElementById('record-id').value = editingRow.id;
        editorDirty = false;
        editorFormatConversionConfirmed = false;
        document.getElementById('draft-status').textContent =
            'Draft ကို database တွင် သိမ်းပြီးပါပြီ။ Publish မလုပ်မချင်း Customer တွင် မပြသပါ။';
        setMessage('Draft saved. Customers still see the published version.');
        updateDraftCompare();
        updateLoadedRecord(editingRow);
        await loadVersionHistory(editingRow.id);
        return editingRow;
    } catch (error) {
        setMessage(error.message || 'Draft could not be saved.', true);
        throw error;
    } finally {
        saveInProgress = false;
        saveButton.disabled = false;
        saveButton.textContent = originalText;
    }
}

async function publishCurrentDraft() {
    if (saveInProgress) return;
    if (!confirm('ဤ content ကို Customer app တွင် ယခုပြသရန် Publish လုပ်မလား?')) return;
    const publishButton = document.getElementById('publish-content');
    publishButton.disabled = true;
    try {
        if (editorDirty || !editingRow?.hasDraft) await saveDraft();
        const published = await AdminApi.publishEducationalContent(editingRow.id);
        editingRow = {
            ...editingRow,
            ...published,
            grade: Number(published.grade),
            sortOrder: Number(published.sortOrder),
            active: published.active === true || published.active === 'true',
            publishedContent: published.content,
            publishedRecord: {
                ...published,
                grade: Number(published.grade),
                sortOrder: Number(published.sortOrder),
                active: published.active === true || published.active === 'true'
            },
            hasPublished: true,
            hasDraft: false
        };
        editorDirty = false;
        editorConversionConfirmed = false;
        document.getElementById('draft-status').textContent = 'Published version ကို Customer များထံ ပြသပြီးပါပြီ။';
        updateDraftCompare();
        updateLoadedRecord(editingRow);
        await loadVersionHistory(editingRow.id);
        setMessage('Published successfully.');
    } catch (error) {
        setMessage(error.message || 'Content could not be published.', true);
    } finally {
        publishButton.disabled = false;
    }
}

async function loadVersionHistory(id) {
    if (!id) {
        versionList.replaceChildren(element('p', 'field-note', 'ပထမဆုံး publish လုပ်ပြီးနောက် version history ပေါ်လာပါမည်။'));
        return;
    }
    try {
        const versions = await AdminApi.getEducationalContentVersions(id);
        versionList.replaceChildren();
        if (!versions.length) {
            versionList.append(element('p', 'field-note', 'Published version မရှိသေးပါ။'));
            return;
        }
        versions.forEach((version) => {
            const item = element('div', 'version-item');
            const details = element('div');
            const date = version.createdAt ? new Date(version.createdAt).toLocaleString() : '';
            details.append(
                element('strong', '', `v${version.versionNumber} · ${version.changeType}`),
                element('p', '', date)
            );
            item.append(details);
            if (version.changeType !== 'baseline' || versions.length > 1) {
                const restore = element('button', 'secondary', 'Restore');
                restore.type = 'button';
                restore.addEventListener('click', () => restoreVersion(version));
                item.append(restore);
            }
            versionList.append(item);
        });
    } catch (error) {
        versionList.replaceChildren(element('p', 'notice is-error', error.message));
    }
}

async function restoreVersion(version) {
    if (editorDirty) {
        setMessage('Restore မလုပ်မီ လက်ရှိပြင်ဆင်ချက်ကို draft သိမ်းပါ၊ သို့မဟုတ် discard လုပ်ပါ။', true);
        return;
    }
    const savedDraftWarning = editingRow.hasDraft
        ? ' Saved unpublished draft ကိုလည်း ဖယ်ရှားမည်။'
        : '';
    if (!confirm(`Version ${version.versionNumber} ကို current published content အဖြစ် ပြန်ထားမလား? ယခင် history ကို မဖျက်ပါ။${savedDraftWarning}`)) return;
    try {
        const restored = await AdminApi.restoreEducationalContentVersion(editingRow.id, version.id);
        const row = {
            ...restored,
            grade: Number(restored.grade),
            sortOrder: Number(restored.sortOrder),
            active: restored.active === true || restored.active === 'true',
            publishedContent: restored.content,
            publishedRecord: {
                ...restored,
                grade: Number(restored.grade),
                sortOrder: Number(restored.sortOrder),
                active: restored.active === true || restored.active === 'true'
            },
            hasPublished: true,
            hasDraft: false
        };
        updateLoadedRecord(row);
        showEditor(row);
        setMessage(`Version ${version.versionNumber} restored as a new version.`);
    } catch (error) {
        setMessage(error.message || 'Version could not be restored.', true);
    }
}

function requestEditorClose() {
    if (editorDirty) {
        discardDialog.showModal();
        return;
    }
    closeEditor();
}

function previewCurrentDraft() {
    try {
        const record = currentEditorRecord();
        const previewUrl = new URL(customerPreviewUrl);
        previewUrl.searchParams.set('parentOrigin', location.origin);
        previewUrl.searchParams.set('grade', String(record.grade));
        previewUrl.searchParams.set('category', record.category);
        previewUrl.searchParams.set('chapter', record.chapter);
        previewUrl.searchParams.set('preview', String(Date.now()));
        previewFrame.hidden = false;
        previewFrame.src = previewUrl.href;
        previewFrame.dataset.previewRecord = JSON.stringify(record);
        previewFrame.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        setMessage('Customer preview is loading.');
    } catch (error) {
        setMessage(error.message || 'Preview could not be rendered.', true);
    }
}

window.addEventListener('message', (event) => {
    const calculationFrame = contentFields.querySelector('[data-calculation-preview]');
    if (event.source === calculationFrame?.contentWindow &&
        event.data?.type === 'customer-calculation-preview-height') {
        const height = Number(event.data.height);
        if (Number.isFinite(height)) calculationFrame.style.height = `${Math.max(320, Math.min(height, 1400))}px`;
        return;
    }
    if (event.source !== previewFrame.contentWindow) return;
    if (event.data?.type === 'customer-preview-ready') {
        try {
            const record = JSON.parse(previewFrame.dataset.previewRecord || 'null');
            previewFrame.contentWindow.postMessage({ type: 'admin-academic-preview', record }, '*');
        } catch (error) {
            setMessage(error.message || 'Preview data could not be sent.', true);
        }
    } else if (event.data?.type === 'customer-preview-error') {
        setMessage(event.data.message || 'Customer preview could not be rendered.', true);
    } else if (event.data?.type === 'customer-preview-height') {
        const height = Number(event.data.height);
        if (Number.isFinite(height)) previewFrame.style.height = `${Math.max(360, Math.min(height, 2000))}px`;
    }
});

rebuildCategories();
rebuildChapters();
load();
