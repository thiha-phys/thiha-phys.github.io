function conciseQuestionLabel(question) {
    const normalized = question
        .replace(/\s+/g, ' ')
        .replace(/[?？.\s]+$/, '')
        .trim();
    const quantityQuestion = normalized.match(/^(?:through\s+)?how many\s+(.+)$/i);
    let concise = quantityQuestion
        ? quantityQuestion[1]
        : normalized.replace(/^(?:find|calculate|determine|obtain|what is|what are|what|how)\s+/i, '');

    return concise
        .replace(/^(?:its|his|her|their|the|a|an)\s+/i, '')
        .replace(/^(maximum|minimum)\s+(?:value|magnitude)\s+of\s+/i, '$1 ')
        .replace(/^(?:value|magnitude|amount|number)\s+of\s+/i, '')
        .split(/\s+(?:does|do|did|has|have|had|is|are|was|were|must|can|could|will|would|during|in|through|of|acting on|across|at|from|when|assuming)\b/i)[0]
        .replace(/\b(?:the|a|an)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim() || 'Result';
}

document.querySelectorAll('.problem-content details > div:not(.answer-content)').forEach((answer) => {
    if (!answer.classList.contains('problem-answer')) {
        answer.classList.add('problem-answer', 'legacy-calculation-answer');
    }
});

document.querySelectorAll('.problem-answer table').forEach((table) => {
    if (table.closest('.calculation-table-wrap')) return;
    const wrapper = document.createElement('div');
    wrapper.className = 'calculation-table-wrap';
    table.before(wrapper);
    wrapper.append(table);
});

document.querySelectorAll('.problem-answer').forEach((answer) => {
    const mathWalker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
    const mathNodes = [];
    let mathNode;
    while ((mathNode = mathWalker.nextNode())) {
        if (mathNode.textContent.includes('\\mathbf')) mathNodes.push(mathNode);
    }

    mathNodes.forEach((textNode) => {
        const mathExpressions = [...textNode.textContent.matchAll(/\$[^$]*\$|\\\([\s\S]*?\\\)/g)]
            .filter((match) => match[0].includes('\\mathbf'));
        mathExpressions.reverse().forEach((match) => {
            const start = match.index;
            if (start === undefined) return;
            const range = document.createRange();
            range.setStart(textNode, start);
            range.setEnd(textNode, start + match[0].length);
            const result = document.createElement('span');
            result.className = 'calculation-result';
            result.append(range.extractContents());
            range.insertNode(result);
        });
    });

    const paragraphs = answer.querySelectorAll('p');
    const paragraph = paragraphs[paragraphs.length - 1];
    if (!paragraph) return;
    if (paragraph.textContent.includes('\\mathbf')) return;

    const text = paragraph.textContent.trim();
    const lastEquals = text.lastIndexOf('=');
    const range = document.createRange();
    range.selectNodeContents(paragraph);

    if (lastEquals >= 0) {
        const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
        let node;
        let offset = 0;
        let resultNode = null;
        let resultOffset = 0;

        while ((node = walker.nextNode())) {
            const index = node.textContent.lastIndexOf('=');
            if (index >= 0) {
                resultNode = node;
                resultOffset = index + 1;
            }
        }
        if (!resultNode) return;
        range.setStart(resultNode, resultOffset);
    } else if (text.length <= 48 && /\d/.test(text)) {
        range.selectNodeContents(paragraph);
    } else {
        return;
    }

    if (!range.toString().trim()) return;
    const result = document.createElement('span');
    result.className = 'calculation-result';
    result.append(range.extractContents());
    range.insertNode(result);
});

document.querySelectorAll('.problem-card').forEach((card) => {
    const label = card.querySelector('.problem-number span, :scope > div:first-child > span')?.textContent.trim();
    const firstParagraph = card.querySelector('.problem-question p, .problem-content > p');
    if (!label || !firstParagraph) return;

    const match = label.match(/^(No|Eg|Rev)\.?(\d+)$/i);
    if (!match) return;

    const prefix = new RegExp(`^\\s*${match[1]}\\s*\\.?\\s*${match[2]}\\s*\\.\\s*`, 'i');
    const walker = document.createTreeWalker(firstParagraph, NodeFilter.SHOW_TEXT);
    const nodes = [];
    let text = '';
    let node;
    while ((node = walker.nextNode())) {
        nodes.push({ node, start: text.length });
        text += node.textContent;
    }

    const duplicate = prefix.exec(text);
    if (!duplicate) return;

    const range = document.createRange();
    let start = null;
    let end = null;
    for (const entry of nodes) {
        const nodeEnd = entry.start + entry.node.textContent.length;
        if (!start && duplicate.index < nodeEnd) {
            start = { node: entry.node, offset: duplicate.index - entry.start };
        }
        if (duplicate.index + duplicate[0].length <= nodeEnd) {
            end = { node: entry.node, offset: duplicate.index + duplicate[0].length - entry.start };
            break;
        }
    }
    if (!start || !end) return;

    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    range.deleteContents();
});

// Keep the equality signs in each solution block in one vertical column.
// Source equations remain intact; this only changes their presentation.
document.querySelectorAll('.g12-calculation-card .equation').forEach((equation) => {
    if (equation.querySelector(':scope > .equation-left, :scope > .equation-equals')) return;
    const walker = document.createTreeWalker(equation, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
            return node.parentElement?.closest('math') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
    });
    let match = null;
    let node;
    while ((node = walker.nextNode())) {
        const index = node.textContent.indexOf('=');
        if (index >= 0) {
            match = { node, index };
            break;
        }
    }
    if (!match) return;

    const full = document.createRange();
    full.selectNodeContents(equation);
    const leftRange = document.createRange();
    leftRange.setStart(full.startContainer, full.startOffset);
    leftRange.setEnd(match.node, match.index);
    const rightRange = document.createRange();
    rightRange.setStart(match.node, match.index + 1);
    rightRange.setEnd(full.endContainer, full.endOffset);

    const left = document.createElement('span');
    left.className = 'equation-left';
    left.append(leftRange.extractContents());
    const equals = document.createElement('span');
    equals.className = 'equation-equals';
    equals.textContent = '=';
    const right = document.createElement('span');
    right.className = 'equation-right';
    right.append(rightRange.extractContents());
    equation.replaceChildren(left, equals, right);
});

// Use short, accurate answer labels from the English subquestions. Do not
// repeat the full Burmese solution instruction in the compact answer summary.
document.querySelectorAll('.g12-calculation-card').forEach((card) => {
    const parts = new Map([...card.querySelectorAll('.problem-question .numbered-question')].map((part) => [
        part.querySelector('.question-index')?.textContent.trim().replace(/[()]/g, '').toLowerCase(),
        part.querySelector('span:last-child')?.textContent.trim() || ''
    ]));
    card.querySelectorAll('.result-row').forEach((row) => {
        const label = row.querySelector('span');
        const value = row.querySelector('strong');
        if (!label || !value || !value.textContent.trim()) {
            row.remove();
            return;
        }
        const part = label.textContent.match(/\((i{1,3}|iv|v|vi{0,3}|ix|x)\)/i)?.[1]?.toLowerCase();
        const question = parts.get(part);
        if (!question) {
            const genericLabel = /(?:^|\()\s*•|^(?:calculation|result)$/i.test(label.textContent.trim());
            if (genericLabel || (parts.size && !part)) row.remove();
            else if (part) label.textContent = `(${part})`;
            return;
        }
        const concise = conciseQuestionLabel(question);
        label.textContent = `(${part}) ${concise || 'Result'}`;
    });
    const resultCard = card.querySelector('.result-card');
    if (resultCard && !resultCard.querySelector('.result-row')) resultCard.remove();
});
