const grade = document.body.dataset.grade;
const contentType = document.body.dataset.contentType;
const chapterNumber = Number(document.body.dataset.chapter || 0);
const chapterDataKey = `${grade}_${contentType === 'questions' ? 'SHORT_QUESTIONS' : 'DEFINITIONS'}`;
const chapters = window[chapterDataKey];

const chapterTitles = {
    G10: [
        'Units and Measurements', 'Motion', 'Forces', 'Pressure', 'Work and Energy',
        'Heat and Temperature', 'Wave and Sound', 'Light', 'Electricity', 'Magnetism',
        'Quantum and Atomic Physics'
    ],
    G11: [
        'Motion in a Plane', 'Rotational Dynamics', 'Pressure', 'Power and Efficiency',
        'Heat and Thermal Phenomena', 'Vibration of Strings, Resonance and Vibration of Air Columns',
        'Refraction of Light', 'Lenses', 'Electric Field',
        'Electric Current and Magnetic Effect of Electric Current', 'Fundamentals of Electronics', 'Modern Physics'
    ],
    G12: [
        'Rotational Motion', 'Forces in Circular Motion', 'Fluid Dynamics',
        'Sources of Energy and Environmental Impacts', 'Heat Transfer and Thermodynamics',
        'Effects and Characteristics of Sound', 'Applications of Light and Optical Instruments',
        'Interference and Diffraction of Light', 'Capacitor and Capacitance',
        'Electrical Energy, Power and Heating Effect of electric Current',
        'Electromagnetic Induction, Generation and Distribution of Electricity',
        'Digital Electronics and Communication System', 'Modern Physics'
    ]
};
const titles = chapterTitles[grade];

if (!chapters || !titles || chapters.length !== titles.length) {
    throw new Error(`Chapter content is missing or incomplete for ${grade} ${contentType}.`);
}

function appendMyanmarText(container, text) {
    text.split(/([\u1000-\u109f]+)/).forEach((chunk) => {
        if (!chunk) {
            return;
        }
        if (/^[\u1000-\u109f]+$/.test(chunk)) {
            const myanmar = document.createElement('span');
            myanmar.className = 'myanmar-text';
            myanmar.textContent = chunk;
            container.append(myanmar);
        } else {
            container.append(document.createTextNode(chunk));
        }
    });
}

function splitTexEquation(tex, plain) {
    if (/\\begin\{/.test(tex)) {
        return null;
    }

    const equalities = [];
    let braceDepth = 0;
    for (let index = 0; index < tex.length; index += 1) {
        if (tex[index] === '\\') {
            index += 1;
        } else if (tex[index] === '{') {
            braceDepth += 1;
        } else if (tex[index] === '}') {
            braceDepth = Math.max(0, braceDepth - 1);
        } else if (tex[index] === '=' && braceDepth === 0) {
            equalities.push(index);
        }
    }

    const plainEqualities = [...plain.matchAll(/=/g)].map((match) => match.index);
    if (!equalities.length || equalities.length !== plainEqualities.length) {
        return null;
    }

    const splitAtEqualities = (value, positions) => {
        const parts = [];
        let start = 0;
        positions.forEach((position) => {
            parts.push(value.slice(start, position));
            start = position;
        });
        parts.push(value.slice(start));
        return parts;
    };
    const texParts = splitAtEqualities(tex, equalities);
    const plainParts = splitAtEqualities(plain, plainEqualities);
    return texParts.map((part, index) => ({
        tex: part,
        plain: plainParts[index]
    }));
}

function appendMathSpan(container, tex, plain) {
    const equation = document.createElement('span');
    equation.className = 'chapter-math';
    equation.textContent = plain;
    equation.dataset.tex = tex;
    equation.dataset.plain = plain;
    equation.setAttribute('aria-label', plain);
    container.append(equation);
}

function appendMath(container, tex, plain) {
    const equationParts = grade === 'G12' && contentType === 'questions'
        ? splitTexEquation(tex, plain)
        : null;
    if (!equationParts) {
        appendMathSpan(container, tex, plain);
        return;
    }

    const equation = document.createElement('span');
    equation.className = 'chapter-equation';
    equationParts.forEach((part) => {
        const rowPart = document.createElement('span');
        rowPart.className = 'chapter-equation-part';
        appendMathSpan(rowPart, part.tex, part.plain);
        equation.append(rowPart);
    });
    container.append(equation);
}

function appendParts(container, parts) {
    const segments = typeof parts === 'string' ? [{ text: parts }] : parts;
    segments.forEach((segment) => {
        if (segment.text !== undefined) {
            appendMyanmarText(container, segment.text);
            return;
        }
        if (segment.image) {
            const figure = document.createElement('figure');
            const image = document.createElement('img');
            image.src = segment.image;
            image.alt = segment.alt || 'သင်ခန်းစာပုံ';
            image.loading = 'lazy';
            figure.append(image);
            container.append(figure);
            return;
        }
        if (segment.math) {
            appendMath(container, segment.tex, segment.plain);
        }
    });
}

function getTextNodes(root) {
    const textNodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    let offset = 0;
    while ((node = walker.nextNode())) {
        textNodes.push({ node, start: offset });
        offset += node.textContent.length;
    }
    return textNodes;
}

function cloneTextRange(textNodes, startOffset, endOffset) {
    const locate = (position, preferPrevious = false) => {
        for (const entry of textNodes) {
            const end = entry.start + entry.node.textContent.length;
            if (preferPrevious && position === end) {
                return { node: entry.node, offset: entry.node.textContent.length };
            }
            if (position < end) return { node: entry.node, offset: position - entry.start };
        }
        const last = textNodes[textNodes.length - 1];
        return last ? { node: last.node, offset: last.node.textContent.length } : null;
    };
    const start = locate(startOffset);
    const end = locate(endOffset, true);
    if (!start || !end) return document.createDocumentFragment();
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return range.cloneContents();
}

function formatEquationParagraph(paragraph) {
    const firstMath = paragraph.querySelector('.chapter-math');
    const firstMathText = firstMath?.firstChild;
    const textNodes = getTextNodes(paragraph);
    const firstMathStart = textNodes.find((entry) => entry.node === firstMathText)?.start;
    if (firstMathStart === undefined) return;

    const equalities = [];
    textNodes.forEach(({ node, start }) => {
        if (node.parentElement.closest('.chapter-math')) return;
        let index = node.textContent.indexOf('=');
        while (index >= 0) {
            const previous = node.textContent[index - 1];
            const next = node.textContent[index + 1];
            if (!/[<>=!]/.test(previous || '') && next !== '=') {
                equalities.push(start + index);
            }
            index = node.textContent.indexOf('=', index + 1);
        }
    });
    const equationEqualities = equalities.filter((index) => index >= firstMathStart);
    if (!equationEqualities.length) return;

    const equation = document.createElement('span');
    equation.className = 'chapter-equation';
    const startOffsets = [firstMathStart, ...equationEqualities];
    const endOffsets = [...equationEqualities, paragraph.textContent.length];
    startOffsets.forEach((start, index) => {
        const rowPart = document.createElement('span');
        rowPart.className = 'chapter-equation-part';
        rowPart.append(cloneTextRange(textNodes, start, endOffsets[index]));
        equation.append(rowPart);
    });

    paragraph.replaceChildren(
        cloneTextRange(textNodes, 0, firstMathStart),
        equation
    );
}

function appendNumberedParagraph(container, paragraph) {
    const text = paragraph.textContent;
    const detectedMarkers = [...text.matchAll(/(?:^|\s)(\((?:iv|vi{0,3}|ix|x|i{1,3})\)|[A-D]\.)(?=\s)/gi)]
        .map((match) => ({
            index: match.index + match[0].lastIndexOf(match[1]),
            label: match[1],
            type: match[1].startsWith('(') ? 'roman' : 'letter'
        }));
    const markerType = detectedMarkers[0]?.type;
    const matches = detectedMarkers.filter((match) => match.type === markerType);
    if (!matches.length || text.slice(0, matches[0].index).trim()) {
        container.append(paragraph);
        return;
    }

    const textNodes = getTextNodes(paragraph);

    matches.forEach((match, index) => {
        const row = document.createElement('p');
        row.className = 'numbered-question';
        const label = document.createElement('span');
        label.className = 'question-index';
        label.textContent = match.label;
        const content = document.createElement('span');
        content.className = 'numbered-question-text';
        const start = match.index + match.label.length;
        const end = matches[index + 1]?.index ?? text.length;
        content.append(cloneTextRange(textNodes, start, end));
        row.append(label, content);
        container.append(row);
    });
}

function getParagraphSegments(parts) {
    return typeof parts === 'string' ? [{ text: parts }] : parts;
}

function isStandaloneMathParagraph(parts) {
    const segments = getParagraphSegments(parts);
    return segments.some((segment) => segment.math)
        && segments.every((segment) => segment.math || !segment.text?.trim());
}

function getPlainParagraphText(parts) {
    return getParagraphSegments(parts)
        .map((segment) => segment.text ?? segment.plain ?? '')
        .join('')
        .trim();
}

function isEquationContinuation(parts) {
    const segments = getParagraphSegments(parts);
    return !segments.some((segment) => segment.math || segment.image)
        && /^(?:=|≤|≥|<|>|≈|≠|∝|→)(?:\s|$)/.test(getPlainParagraphText(parts));
}

function canPrecedeEquation(parts) {
    const segments = getParagraphSegments(parts);
    const text = getPlainParagraphText(parts);
    return !segments.some((segment) => segment.math || segment.image)
        && text.length <= 120
        && /[,:;]$/.test(text);
}

function groupEquationParagraphs(paragraphs) {
    const grouped = [];
    for (let index = 0; index < paragraphs.length; index += 1) {
        const group = [paragraphs[index]];
        let hasEquality = false;
        let expectsMath = false;

        if (isStandaloneMathParagraph(paragraphs[index])) {
            let nextIndex = index + 1;
            while (nextIndex < paragraphs.length) {
                const next = paragraphs[nextIndex];
                if (isEquationContinuation(next)) {
                    const relation = getPlainParagraphText(next);
                    group.push(next);
                    hasEquality = true;
                    expectsMath = /^(?:=|≤|≥|<|>|≈|≠|∝|→)$/.test(relation);
                    nextIndex += 1;
                    continue;
                }
                if (expectsMath && isStandaloneMathParagraph(next)) {
                    group.push(next);
                    expectsMath = false;
                    nextIndex += 1;
                    continue;
                }
                break;
            }
            if (hasEquality) {
                const equationSegments = group.flatMap(getParagraphSegments);
                const previous = grouped[grouped.length - 1];
                if (previous && canPrecedeEquation(previous)) {
                    grouped[grouped.length - 1] = [
                        ...getParagraphSegments(previous),
                        ...equationSegments
                    ];
                } else {
                    grouped.push(equationSegments);
                }
                index += group.length - 1;
                continue;
            }
        }
        grouped.push(paragraphs[index]);
    }
    return grouped;
}

function appendParagraphs(container, paragraphs, separateSubquestions = false, paragraphTranslations = []) {
    const contentParagraphs = separateSubquestions ? groupEquationParagraphs(paragraphs) : paragraphs;
    contentParagraphs.forEach((parts) => {
        const paragraph = document.createElement('p');
        appendParts(paragraph, parts);
        if (separateSubquestions) {
            formatEquationParagraph(paragraph);
            appendNumberedParagraph(container, paragraph);
        } else {
            container.append(paragraph);
        }
    });
    if (!separateSubquestions) {
        const translations = paragraphTranslations
            .filter((translation) => typeof translation === 'string' && translation.trim());
        if (translations.length) {
            const translatedParagraph = document.createElement('p');
            translatedParagraph.className = 'definition-translation';
            translations.forEach((translation, index) => {
                if (index) {
                    translatedParagraph.append(document.createTextNode(' '));
                }
                appendParts(translatedParagraph, translation.trim());
            });
            container.append(translatedParagraph);
        }
    }
}

function renderMath() {
    const equations = [...document.querySelectorAll('.chapter-math')];
    if (!equations.length) {
        return;
    }
    window.MathJax = {
        tex: { inlineMath: [['\\(', '\\)']] },
        startup: { typeset: false }
    };
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-chtml.js';
    script.async = true;
    script.onload = () => {
        equations.forEach((equation) => {
            const displayStyle = equation.closest('.chapter-equation') ? '\\displaystyle ' : '';
            equation.textContent = `\\(${displayStyle}${equation.dataset.tex}\\)`;
        });
        window.MathJax.typesetPromise(equations).catch((error) => {
            console.error('Unable to typeset the chapter equations.', error);
            equations.forEach((equation) => {
                equation.textContent = equation.dataset.plain;
            });
        });
    };
    script.onerror = (error) => {
        console.error('Unable to load the equation renderer for chapter content.', error);
    };
    document.head.append(script);
}

const chapterList = document.getElementById('chapter-content-list');
if (chapterList) {
    titles.forEach((title, index) => {
        const link = document.createElement('a');
        link.href = `${grade}${contentType === 'questions' ? 'sq' : 'def'}${index + 1}.html`;
        const number = document.createElement('span');
        number.className = 'chapter-content-number';
        number.textContent = String(index + 1).padStart(2, '0');
        const label = document.createElement('span');
        label.textContent = title;
        const icon = document.createElement('i');
        icon.className = 'fa-solid fa-chevron-right';
        icon.setAttribute('aria-hidden', 'true');
        link.append(number, label, icon);
        chapterList.append(link);
    });
} else {
    const chapter = chapters[chapterNumber - 1];
    if (!chapter || chapterNumber < 1 || chapterNumber > titles.length) {
        throw new Error(`Invalid ${grade} ${contentType} chapter: ${chapterNumber}`);
    }

    document.title = `Chapter ${chapterNumber}: ${titles[chapterNumber - 1]} | ${grade} Physics`;
    document.getElementById('chapter-content-label').textContent = `CHAPTER ${chapterNumber}`;
    document.getElementById('chapter-content-title').textContent = titles[chapterNumber - 1];
    const cards = document.getElementById('chapter-content-cards');

    chapter.forEach((item, index) => {
        const card = document.createElement('article');
        card.className = 'chapter-content-card';
        const heading = document.createElement('h3');
        heading.textContent = contentType === 'questions'
            ? `${index + 1}. ${item.label || 'Question'}`
            : `${index + 1}. ${item.title || 'Definition'}`;
        card.append(heading);

        const questionOrDefinition = document.createElement('div');
        questionOrDefinition.className = 'chapter-content-body';
        const separateSubquestions = grade === 'G12' && contentType === 'questions';
        appendParagraphs(
            questionOrDefinition,
            contentType === 'questions' ? item.question : item.paragraphs,
            separateSubquestions,
            contentType === 'definitions' ? item.paragraphTranslations : undefined
        );
        if (contentType === 'questions' && Array.isArray(item.questionTranslations)) {
            item.questionTranslations.filter((translation) => String(translation).trim()).forEach((translation) => {
                const paragraph = document.createElement('p');
                paragraph.className = 'definition-translation';
                appendParts(paragraph, translation);
                questionOrDefinition.append(paragraph);
            });
        }
        card.append(questionOrDefinition);

        if (contentType === 'questions') {
            const answer = document.createElement('details');
            answer.className = 'chapter-answer';
            const summary = document.createElement('summary');
            summary.textContent = 'အဖြေကြည့်ရန်';
            const answerContent = document.createElement('div');
            answerContent.className = 'chapter-answer-content';
            if (item.answer.length) {
                appendParagraphs(answerContent, item.answer, separateSubquestions);
            } else {
                const notice = document.createElement('p');
                notice.className = 'chapter-answer-unavailable';
                notice.textContent = 'မူရင်း Word ဖိုင်တွင် ဤမေးခွန်း၏အဖြေကို မဖော်ပြထားပါ။';
                answerContent.append(notice);
            }
            answer.append(summary, answerContent);
            card.append(answer);
        }
        cards.append(card);
    });
}

renderMath();
