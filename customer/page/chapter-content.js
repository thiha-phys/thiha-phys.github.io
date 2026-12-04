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
            const equation = document.createElement('span');
            equation.className = 'chapter-math';
            equation.textContent = segment.plain;
            equation.dataset.tex = segment.tex;
            equation.dataset.plain = segment.plain;
            equation.setAttribute('aria-label', segment.plain);
            container.append(equation);
        }
    });
}

function appendParagraphs(container, paragraphs) {
    (paragraphs || []).forEach((parts) => {
        const paragraph = document.createElement('p');
        appendParts(paragraph, parts);
        container.append(paragraph);
    });
}

function plainText(parts) {
    if (typeof parts === 'string') {
        return parts;
    }
    return (parts || []).map((part) => part.text ?? part.plain ?? '').join('');
}

function asParagraphs(value) {
    if (value == null) {
        return [];
    }
    return Array.isArray(value) ? value : [value];
}

function removeEmbeddedMyanmar(value) {
    if (typeof value === 'string') {
        return value.replace(/[\u1000-\u109f\uA9E0-\uA9FF\uAA60-\uAA7F]+/g, '').replace(/\s+/g, ' ');
    }
    if (Array.isArray(value)) {
        return value.map(removeEmbeddedMyanmar);
    }
    if (value && typeof value === 'object' && typeof value.text === 'string') {
        return { ...value, text: removeEmbeddedMyanmar(value.text) };
    }
    return value;
}

function splitIndexedParagraph(parts) {
    const text = plainText(parts);
    const markers = [...text.matchAll(/\(\s*(i{1,3}|iv|v|vi{0,3}|ix|x|[a-z])\s*\)\s*\.?\s*/gi)];
    if (!markers.length || (markers.length === 1 && text.slice(0, markers[0].index).trim())) {
        return [{ index: '', parts }];
    }

    const canSplitParts = typeof parts === 'string' || (parts || []).every((part) => part.text !== undefined);
    if (!canSplitParts) {
        const first = markers[0];
        if (text.slice(0, first.index).trim() || markers.length !== 1) {
            return [{ index: '', parts }];
        }
        const remaining = parts.map((part) => ({ ...part }));
        remaining[0].text = remaining[0].text.slice(first.index + first[0].length);
        return [{ index: first[1], parts: remaining }];
    }

    const source = typeof parts === 'string' ? parts : parts.map((part) => part.text).join('');
    return markers.map((marker, index) => {
        const start = marker.index + marker[0].length;
        const end = markers[index + 1]?.index ?? source.length;
        return { index: marker[1], parts: source.slice(start, end).trim() };
    });
}

function appendIndexedParagraphs(container, paragraphs, { alignEquations = false } = {}) {
    let activeTarget = container;
    let activeEquationLines = null;
    let activeEquationParts = [];
    const segmentsFor = (parts) => typeof parts === 'string' ? [{ text: parts }] : (parts || []);
    const flushEquation = () => {
        if (!activeEquationParts.length) {
            return;
        }
        if (!activeEquationLines) {
            activeEquationLines = document.createElement('div');
            activeEquationLines.className = 'equation-lines';
            activeTarget.append(activeEquationLines);
        }
        const equation = document.createElement('div');
        equation.className = 'equation';
        appendParts(equation, activeEquationParts);
        activeEquationLines.append(equation);
        activeEquationParts = [];
    };

    asParagraphs(paragraphs).forEach((paragraphParts) => {
        splitIndexedParagraph(paragraphParts).forEach(({ index, parts }) => {
            const text = plainText(parts).trim();
            const segments = segmentsFor(parts);
            if (!text && !segments.some((part) => part.math)) {
                return;
            }
            if (index) {
                flushEquation();
                activeEquationLines = null;
                const row = document.createElement('div');
                row.className = 'numbered-question short-answer-part';
                const marker = document.createElement('span');
                marker.className = 'question-index';
                marker.textContent = `(${index})`;
                const content = document.createElement('div');
                content.className = 'short-answer-part-content';
                row.append(marker, content);
                container.append(row);
                activeTarget = content;
            }

            if (!alignEquations) {
                const paragraph = document.createElement('p');
                appendParts(paragraph, parts);
                activeTarget.append(paragraph);
                return;
            }

            const hasMath = segments.some((part) => part.math);
            const onlyMath = hasMath && segments.every((part) => part.math || !part.text?.trim());
            const equalsAt = text.indexOf('=');
            const left = equalsAt < 0 ? '' : text.slice(0, equalsAt).trim();
            const right = equalsAt < 0 ? '' : text.slice(equalsAt + 1).trim();
            const isEquationFragment = (equalsAt >= 0 && (!left || !right)) || onlyMath;
            if (isEquationFragment) {
                if (text.startsWith('∴') || segments.some((part) => part.math && part.plain?.trim().startsWith('∴'))) {
                    flushEquation();
                }
                activeEquationParts.push(...segments);
                return;
            }
            if (text.includes('=')) {
                flushEquation();
                if (!activeEquationLines) {
                    activeEquationLines = document.createElement('div');
                    activeEquationLines.className = 'equation-lines';
                    activeTarget.append(activeEquationLines);
                }
                const equation = document.createElement('div');
                equation.className = 'equation';
                appendParts(equation, parts);
                activeEquationLines.append(equation);
                return;
            }

            flushEquation();
            activeEquationLines = null;
            const paragraph = document.createElement('p');
            appendParts(paragraph, parts);
            activeTarget.append(paragraph);
        });
    });
    flushEquation();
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
            equation.textContent = `\\(${equation.dataset.tex}\\)`;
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

        if (contentType === 'questions') {
            card.classList.add('problem-card', 'g12-calculation-card', 'g12-short-question-card');
            card.dataset.answerKind = 'short';
            const number = document.createElement('div');
            number.className = 'problem-number';
            const numberLabel = document.createElement('span');
            numberLabel.textContent = item.label || 'Question';
            number.append(numberLabel);

            const question = document.createElement('div');
            question.className = 'problem-question';
            appendIndexedParagraphs(question, removeEmbeddedMyanmar(item.question));
            card.append(number, question);

            const problemContent = document.createElement('div');
            problemContent.className = 'problem-content';
            const answer = document.createElement('details');
            answer.className = 'chapter-answer';
            const summary = document.createElement('summary');
            summary.textContent = 'အဖြေကြည့်ရန်';
            const answerContent = document.createElement('div');
            answerContent.className = 'answer-content';
            const questionTranslation = item.questionTranslation;
            if (questionTranslation?.length) {
                const translation = document.createElement('section');
                translation.className = 'question-translation';
                appendIndexedParagraphs(translation, asParagraphs(questionTranslation));
                answerContent.append(translation);
            }

            const answerSection = document.createElement('section');
            answerSection.className = 'short-answer';
            const answerSource = document.createElement('div');
            answerSource.className = 'short-answer-source';
            if (item.answer?.length) {
                appendIndexedParagraphs(answerSource, removeEmbeddedMyanmar(item.answer), { alignEquations: true });
            } else {
                const notice = document.createElement('p');
                notice.className = 'chapter-answer-unavailable';
                notice.textContent = 'Database တွင် ဤမေးခွန်း၏အဖြေကို မဖော်ပြထားပါ။';
                answerSource.append(notice);
            }
            answerSection.append(answerSource);
            if (item.answerTranslation?.length) {
                const translation = document.createElement('section');
                translation.className = 'answer-translation';
                const body = document.createElement('div');
                body.className = 'answer-translation-body';
                appendIndexedParagraphs(body, asParagraphs(item.answerTranslation), { alignEquations: true });
                translation.append(body);
                answerSection.append(translation);
            }
            answerContent.append(answerSection);
            answer.append(summary, answerContent);
            problemContent.append(answer);
            card.append(problemContent);
        } else {
            card.append(heading);
            const questionOrDefinition = document.createElement('div');
            questionOrDefinition.className = 'chapter-content-body';
            appendParagraphs(questionOrDefinition, item.paragraphs);
            card.append(questionOrDefinition);
        }
        cards.append(card);
    });
}

if (contentType === 'questions' && grade === 'G12' && !chapterList) {
    const layoutScript = document.createElement('script');
    layoutScript.src = '/page/g12-calculation-layout.js?phase=finish';
    layoutScript.onload = renderMath;
    layoutScript.onerror = () => {
        console.error('Unable to load the shared calculation equation layout for Grade 12 short questions.');
        renderMath();
    };
    document.body.append(layoutScript);
} else {
    renderMath();
}
