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
const chapterCounts = {
    10: { objectives: 11, calculations: 11, definitions: 11 },
    11: { objectives: 12, calculations: 12, definitions: 12 },
    12: { objectives: 13, calculations: 13, short_questions: 13, definitions: 13, old_questions: 13 }
};
const categoryOptions = {
    10: [['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['definitions', 'Definitions']],
    11: [['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['definitions', 'Definitions']],
    12: [['objectives', 'Objective questions'], ['calculations', 'Calculations'], ['short_questions', 'Short questions'], ['definitions', 'Definitions'], ['old_questions', 'Old questions']]
};
const categoryLabels = Object.fromEntries(Object.values(categoryOptions).flat());
const customerPageBase = 'https://customer-three-kappa.vercel.app/page/';
let editingRow = null;
let initialContentFields = {};
let loadedRows = [];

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
        return parts.map((part) => part?.text ?? part?.plain ?? '').join('');
    }).join('\n');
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
        parts.forEach((part) => append(part?.text ?? part?.plain ?? ''));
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
    return ['trueFalse', 'fillBlank', 'multipleChoice'].includes(content.section)
        ? content.section
        : 'trueFalse';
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
    const options = Array.isArray(content.options) ? content.options.join('\n') : '';
    const correct = Array.isArray(content.options) ? content.options[content.correct] || '' : '';
    contentFields.append(makeField('Options (one option per line)', options, {
        field: 'objective-options', multiline: true, rows: 4, required: true
    }));
    contentFields.append(makeField('Correct option', correct, {
        field: 'objective-answer', required: true
    }));
    const hint = element('p', 'field-note', 'Correct option သည် Options ထဲရှိ စာသားတစ်ခုနှင့် တိတိကျကျ တူရပါမည်။');
    contentFields.append(hint);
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

    if (type === 'definitions') {
        const languages = splitDefinitionLanguages(content.paragraphs);
        const paragraphTranslations = getDefinitionTranslations(content);
        const hasParagraphTranslations = paragraphTranslations.length > 0;
        const myanmar = hasParagraphTranslations
            ? paragraphTranslations.map((translation) => translation || '').join('\n')
            : languages.myanmar;
        const title = content.title || row.title || '';
        contentFields.append(
            makeField('English definition', languages.english, {
                field: 'definition-english', multiline: true, rows: 4
            }),
            makeField(hasParagraphTranslations ? 'Myanmar definition (one line per English paragraph)' : 'Myanmar definition', myanmar, {
                field: 'definition-myanmar', multiline: true, rows: 4
            })
        );
        initialContentFields = {
            english: languages.english,
            myanmar,
            paragraphTranslations,
            hasParagraphTranslations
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
            contentFields.replaceChildren(selector);
            addObjectiveFields(getField('objective-kind').value);
        });
        contentFields.append(selector);
        addObjectiveFields(kind, content);
        return;
    }
    if (type === 'short_questions') {
        const question = paragraphsToText(content.question);
        const answer = paragraphsToText(content.answer);
        contentFields.append(
            makeField('Question', question, { field: 'short-question', multiline: true, rows: 4, required: true }),
            makeField('Answer', answer, { field: 'short-answer', multiline: true, rows: 4 })
        );
        initialContentFields = { question, answer };
        return;
    }
    if (type === 'calculations') {
        initialContentFields = calculationFields(content, row);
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
    workspace.classList.add('has-editor');
    [grade, category, chapter, search, ...browser.querySelectorAll('button')].forEach((control) => {
        control.disabled = true;
    });
    document.getElementById('record-id').value = row.id || '';
    document.getElementById('edit-grade').value = row.grade || grade.value;
    const recordCategory = row.category || category.value;
    document.getElementById('edit-category').value = recordCategory;
    document.getElementById('edit-category-label').value = categoryLabels[recordCategory] || recordCategory;
    document.getElementById('edit-chapter').value = row.chapter || chapter.value || 'Chapter 1';
    document.getElementById('edit-title').value = row.title || '';
    document.getElementById('edit-order').value = row.sortOrder ?? 0;
    document.getElementById('edit-active').value = String(row.active !== false);
    document.getElementById('editor-heading').textContent = row.id ? 'Edit content' : 'Add content';
    document.getElementById('editor-summary').textContent = row.id
        ? `${row.title} · Grade ${row.grade} · ${categoryLabels[row.category] || row.category} · ${row.chapter}`
        : `Grade ${grade.value} · ${categoryLabels[category.value] || category.value} · ${chapter.value || 'Chapter 1'}`;
    buildContentFields(row);
    editor.hidden = false;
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
        const status = row.active === false ? ' · Hidden from customers' : '';
        info.append(
            element('h3', '', row.title),
            element('p', 'record-meta', `Grade ${row.grade} · ${categoryLabels[row.category] || row.category} · ${chapterLabel}${status}`),
            element('p', 'record-preview', getRecordPreview(row) || 'No text preview available.')
        );
        const actions = element('div', 'record-actions');
        const edit = element('button', 'edit-btn', 'Edit');
        edit.type = 'button';
        edit.addEventListener('click', () => showEditor(row));
        const remove = element('button', 'delete-btn', 'Delete');
        remove.type = 'button';
        remove.addEventListener('click', async () => {
            if (!confirm(`Delete “${row.title}”?`)) return;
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
        preview = paragraphsToText(content.paragraphs);
    } else if (row.category === 'objectives') {
        preview = content.text || '';
    } else if (row.category === 'short_questions') {
        preview = paragraphsToText(content.question);
    } else if (row.category === 'calculations') {
        preview = content.question || htmlToLines(content.html, '.problem-question, .problem-content > p, .problem-card p');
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
        const title = document.getElementById('edit-title').value.trim();
        content.title = title;
        const english = getField('definition-english').value;
        const myanmar = getField('definition-myanmar').value;
        if (!english.trim() && !myanmar.trim()) throw new Error('English သို့မဟုတ် Myanmar အဓိပ္ပာယ် အနည်းဆုံးတစ်ခု ဖြည့်ပါ။');
        if (initialContentFields.hasParagraphTranslations) {
            const englishParagraphs = textToParagraphs(english).filter((paragraph) => paragraph[0].text !== '');
            const englishChanged = english !== initialContentFields.english;
            const translationsChanged = myanmar !== initialContentFields.myanmar;
            const expectedParagraphs = englishChanged
                ? englishParagraphs.length
                : Array.isArray(content.paragraphs) ? content.paragraphs.length : englishParagraphs.length;
            if (englishChanged) {
                content.paragraphs = englishParagraphs;
            }
            if (translationsChanged || englishChanged ||
                !Array.isArray(content.paragraphTranslations) || !content.paragraphTranslations.some(Boolean)) {
                const translationLines = myanmar === '' ? [] : myanmar.split(/\r?\n/);
                if (translationLines.length && translationLines.length !== expectedParagraphs) {
                    throw new Error('Grade 12 တွင် English စာပိုဒ်တစ်ပိုဒ်စီအတွက် မြန်မာစာတစ်ကြောင်းစီ ထားပါ။ ဘာသာပြန်မရှိသည့်နေရာကို လိုင်းလွတ်ထားပါ။');
                }
                content.paragraphTranslations = translationLines.length
                    ? translationLines.map((translation) => translation.trim() || null)
                    : Array(expectedParagraphs).fill(null);
            }
            return content;
        }
        if (english !== initialContentFields.english || myanmar !== initialContentFields.myanmar) {
            content.paragraphs = [
                ...textToParagraphs(english),
                ...textToParagraphs(myanmar)
            ].filter((paragraph) => paragraph[0].text !== '');
        }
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
            const options = getField('objective-options').value.split(/\r?\n/).map((option) => option.trim()).filter(Boolean);
            const answer = getField('objective-answer').value.trim();
            if (options.length < 2) throw new Error('ရွေးချယ်စရာ အနည်းဆုံး ၂ ခု ထည့်ပါ။');
            const correct = options.indexOf(answer);
            if (correct < 0) throw new Error('မှန်ကန်သောအဖြေသည် ရွေးချယ်စရာများထဲမှ တစ်ခုဖြစ်ရပါမည်။');
            result.options = options;
            result.correct = correct;
            delete result.answer;
        }
        return result;
    }
    if (type === 'short_questions') {
        const question = getField('short-question').value;
        const answer = getField('short-answer').value;
        if (!question.trim()) throw new Error('မေးခွန်းစာသား ဖြည့်ပါ။');
        if (question !== initialContentFields.question || !Array.isArray(content.question)) {
            content.question = textToParagraphs(question);
        }
        if (answer !== initialContentFields.answer || !Array.isArray(content.answer)) {
            content.answer = answer.trim() ? textToParagraphs(answer) : [];
        }
        content.label = content.label || document.getElementById('edit-title').value.trim();
        return content;
    }
    if (type === 'calculations') {
        const question = getField('calculation-question').value.trim();
        if (!question) throw new Error('မေးခွန်းစာသား ဖြည့်ပါ။');
        const solutionLines = [...contentFields.querySelectorAll('[data-solution-line]')]
            .map((line) => line.value.trim());
        if (initialContentFields.htmlBacked && solutionLines.some((line) => !line)) {
            throw new Error('Formatted calculation တွင် solution line ကို အလွတ်မထားပါနှင့်။ မူရင်း format ကို မပြောင်းလဲထားပါ။');
        }
        const solution = initialContentFields.htmlBacked ? solutionLines : solutionLines.filter(Boolean);
        const currentSolution = solution.join('\n');
        if (question !== initialContentFields.question || currentSolution !== initialContentFields.solution) {
            if (initialContentFields.htmlBacked) {
                const questionSelector = '.problem-question, .problem-content > p, .problem-card p';
                const answerSelector = '.problem-answer, .problem-content details > div';
                if (question !== initialContentFields.question) {
                    content.html = replaceHtmlLines(content.html, questionSelector, question.split(/\r?\n/));
                }
                if (currentSolution !== initialContentFields.solution) {
                    content.html = replaceHtmlLines(content.html, answerSelector, solution);
                }
            } else {
                content.question = question;
                content.solution = solution;
            }
        }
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
    }
    return content;
}

grade.addEventListener('change', () => { rebuildCategories(); rebuildChapters(); load(); });
category.addEventListener('change', () => { rebuildChapters(); load(); });
chapter.addEventListener('change', load);
document.getElementById('add').addEventListener('click', () => showEditor());
document.getElementById('cancel').addEventListener('click', closeEditor);
document.getElementById('close-editor').addEventListener('click', closeEditor);
search.addEventListener('input', () => renderRows(loadedRows));
editor.addEventListener('submit', async (event) => {
    event.preventDefault();
    const saveButton = editor.querySelector('[type="submit"]');
    saveButton.disabled = true;
    saveButton.textContent = 'Saving…';
    try {
        const content = createContent();
        await AdminApi.saveEducationalContent({
            id: document.getElementById('record-id').value || undefined,
            grade: Number(document.getElementById('edit-grade').value),
            category: document.getElementById('edit-category').value,
            chapter: document.getElementById('edit-chapter').value.trim(),
            title: document.getElementById('edit-title').value.trim(),
            sortOrder: Number(document.getElementById('edit-order').value || 0),
            active: document.getElementById('edit-active').value === 'true',
            content
        });
        editor.hidden = true;
        await load();
        setMessage('Saved to database.');
    } catch (error) {
        setMessage(error.message || 'Content could not be saved.', true);
    } finally {
        saveButton.disabled = false;
        saveButton.textContent = 'Save content';
    }
});

window.addEventListener('message', (event) => {
    const frame = contentFields.querySelector('[data-calculation-preview]');
    if (event.source !== frame?.contentWindow ||
        event.data?.type !== 'customer-calculation-preview-height') return;
    const height = Number(event.data.height);
    if (Number.isFinite(height)) frame.style.height = `${Math.max(320, Math.min(height, 1400))}px`;
});

rebuildCategories();
rebuildChapters();
load();
