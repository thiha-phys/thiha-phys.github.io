(() => {
  const phase = new URL(document.currentScript.src).searchParams.get('phase');
  const cards = document.querySelectorAll('.g12-calculation-card');

  const splitRange = (root, startOffset, endOffset) => {
    const nodes = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    let length = 0;
    while ((node = walker.nextNode())) {
      nodes.push({ node, start: length });
      length += node.textContent.length;
    }
    const locate = (position) => {
      for (const entry of nodes) {
        const end = entry.start + entry.node.textContent.length;
        if (position < end) return { node: entry.node, offset: position - entry.start };
      }
      const last = nodes[nodes.length - 1];
      return last ? { node: last.node, offset: last.node.textContent.length } : null;
    };
    const start = locate(startOffset);
    const end = locate(endOffset);
    if (!start || !end) return null;
    const range = document.createRange();
    range.setStart(start.node, start.offset);
    range.setEnd(end.node, end.offset);
    return range.cloneContents();
  };

  const mergeEquationContinuations = (card) => {
    card.querySelectorAll('.equation-lines').forEach((lines) => {
      const equations = [...lines.querySelectorAll(':scope > .equation')];
      for (let index = 0; index < equations.length - 1; index += 1) {
        const left = equations[index];
        const right = equations[index + 1];
        const leftText = left.textContent.trim();
        const rightText = right.textContent.trim();
        if (!leftText || leftText.includes('=') || /[.!?:]$/.test(leftText) || !rightText.startsWith('=')) continue;
        left.append(document.createTextNode(' '));
        while (right.firstChild) left.append(right.firstChild);
        right.remove();
        equations.splice(index + 1, 1);
      }
    });
  };

  // Separate known values that were typed on the same DOCX line as the
  // unknowns, without flattening native MathML into plain text.
  document.querySelectorAll('.g12-calculation-card .given-list .find-values > div').forEach((row) => {
    const text = row.textContent;
    const questionMark = text.indexOf('?');
    const comma = text.lastIndexOf(',', questionMark);
    if (questionMark < 0 || comma < 0) return;
    const known = text.slice(0, comma).trim();
    if (!known.includes('=') || !/\d/.test(known)) return;

    const prefix = splitRange(row, 0, comma);
    const suffix = splitRange(row, comma + 1, text.length);
    if (!prefix || !suffix || !prefix.textContent.trim() || !suffix.textContent.trim()) return;

    const list = row.parentElement;
    let givenValues = list.querySelector(':scope > .given-values');
    if (!givenValues) {
      givenValues = document.createElement('div');
      givenValues.className = 'given-values';
      list.insertBefore(givenValues, list.firstChild);
    }
    const givenLine = document.createElement('div');
    givenLine.append(prefix);
    givenValues.append(givenLine);
    row.replaceChildren(suffix);
  });

  cards.forEach((card) => {
    mergeEquationContinuations(card);
    if (card.dataset.answerKind === 'short') {
      card.querySelector('.result-card')?.remove();
      return;
    }

    const parts = new Map([...card.querySelectorAll('.problem-question .numbered-question')].map((part) => [
      part.querySelector('.question-index')?.textContent.trim().replace(/[()]/g, '').toLowerCase(),
      part.querySelector('span:last-child')?.textContent.trim() || ''
    ]));
    const requested = new Set();
    const findText = [...card.querySelectorAll('.find-values')].map((node) => node.textContent).join(' ')
      .replace(/[\u0304\u0305\u0307]/g, '');
    for (const match of findText.matchAll(/([A-Za-zα-ωΑ-Ωϕφ0-9′']+)\s*=\s*\?/g)) {
      const key = match[1].toLowerCase().replace(/[^a-zα-ωϕφ]/g, '');
      if (key) requested.add(key);
    }
    const questionText = card.querySelector('.problem-question')?.textContent || '';
    if (/\bdirection\b/i.test(questionText)) requested.add('phi');
    const solutionText = [...card.querySelectorAll('.solution-step')].map((step) => step.textContent).join(' ');
    if (/\bdisplacement\b/i.test(questionText) && /\bdirection of (?:the )?displacement\b/i.test(solutionText)) requested.add('θ');

    card.querySelectorAll('.result-row').forEach((row) => {
      const label = row.querySelector('span');
      const value = row.querySelector('strong');
      if (!label || !value || !value.textContent.trim()) {
        row.remove();
        return;
      }
      const part = label.textContent.match(/\((i{1,3}|iv|v|vi{0,3}|ix|x|[a-z])\)/i)?.[1]?.toLowerCase();
      const question = parts.get(part);
      if (!question) {
        if (part) label.textContent = `(${part})`;
        else label.textContent = phase === 'prepare' ? 'Answer' : 'Result';
        return;
      }
      const normalized = question.replace(/\s+/g, ' ').replace(/[?？.\s]+$/, '').trim();
      const quantityQuestion = normalized.match(/^(?:through\s+)?how many\s+(.+)$/i);
      const concise = (quantityQuestion
        ? quantityQuestion[1]
        : normalized.replace(/^(?:find|calculate|determine|obtain|what is|what are|what|how)\s+/i, ''))
        .replace(/^(?:its|his|her|their|the|a|an)\s+/i, '')
        .replace(/^(maximum|minimum)\s+(?:value|magnitude)\s+of\s+/i, '$1 ')
        .replace(/^(?:value|magnitude|amount|number)\s+of\s+/i, '')
        .split(/\s+(?:does|do|did|has|have|had|is|are|was|were|must|can|could|will|would|during|in|through|of|acting on|across|at|from|when|assuming)\b/i)[0]
        .replace(/\b(?:the|a|an)\b/gi, '')
        .replace(/\s+/g, ' ')
        .trim() || 'Result';
      label.textContent = `(${part}) ${concise}`;
    });

    if (phase === 'prepare') return;
    const equationAnswers = new Map();
    const normalizeVariable = (value) => {
      const normalized = value.toLowerCase().replace(/\s+/g, '');
      if (/(?:phi|ϕ|φ)/.test(normalized)) return 'phi';
      return normalized.replace(/[^a-zα-ω]/g, '');
    };
    const isVariableLabel = (value) => {
      const words = value.trim().split(/\s+/);
      return words.length <= 2 && value.length <= 30 && /[a-zα-ωϕφ]/i.test(value);
    };
    card.querySelectorAll('.solution-step').forEach((step) => {
      const stepLabel = step.querySelector('.step-number')?.textContent.trim().toLowerCase() || '';
      const part = stepLabel.match(/^\(?((?:i{1,3}|iv|v|vi{0,3}|ix|x|[a-z]))\)?$/i)?.[1] || '';
      let activeVariable = '';
      let activeLabel = '';
      const stepAnswers = new Map();
      step.querySelectorAll('.equation').forEach((equation) => {
        const lhs = equation.querySelector('.equation-left')?.textContent.trim()
          || equation.textContent.split('=')[0].trim();
        if (equation.querySelector('.equation-equals') || equation.textContent.includes('=')) {
          const normalized = normalizeVariable(lhs);
          if (normalized && (requested.has(normalized) || (!requested.size && isVariableLabel(lhs)))) {
            activeVariable = normalized;
            activeLabel = lhs;
          }
        } else {
          const standalone = normalizeVariable(equation.textContent);
          if (requested.has(standalone)) {
            activeVariable = standalone;
            activeLabel = equation.textContent.trim();
          }
        }
        if (!activeVariable || (requested.size && !requested.has(activeVariable))) return;
        const right = equation.querySelector('.equation-right');
        if (!right || !/\d/.test(right.textContent)) return;
        const value = document.createElement('span');
        const finalValue = [...equation.querySelectorAll('strong')].at(-1);
        const walker = document.createTreeWalker(right, NodeFilter.SHOW_TEXT);
        let lastEquals = null;
        let textNode;
        while (walker && (textNode = walker.nextNode())) {
          const index = textNode.textContent.lastIndexOf('=');
          if (index >= 0) lastEquals = { node: textNode, index };
        }
        if (lastEquals && right.lastChild) {
          const range = document.createRange();
          range.setStart(lastEquals.node, lastEquals.index + 1);
          range.setEndAfter(right.lastChild);
          value.append(range.cloneContents());
        } else if (finalValue && right.contains(finalValue) && right.lastChild) {
          const firstValue = right.querySelector('strong') || finalValue;
          const range = document.createRange();
          range.setStartBefore(firstValue);
          range.setEndAfter(right.lastChild);
          value.append(range.cloneContents());
        } else if (finalValue) {
          value.append(finalValue.cloneNode(true));
        } else if (right) {
          [...right.childNodes].forEach((child) => value.append(child.cloneNode(true)));
        }
        if (value.textContent.trim() && /\d/.test(value.textContent)) {
          stepAnswers.set(activeVariable, { part, variable: activeLabel, value });
        }
      });
      if (requested.size) {
        stepAnswers.forEach((answer, variable) => equationAnswers.set(`${part}:${variable}`, answer));
      } else if (activeVariable && stepAnswers.has(activeVariable)) {
        equationAnswers.set(`${part}:${activeVariable}`, stepAnswers.get(activeVariable));
      }
    });

    let resultCard = card.querySelector('.result-card');
    if (resultCard && !resultCard.querySelector('.result-row')) resultCard.remove();
    resultCard = card.querySelector('.result-card');
    if (!resultCard) {
      const answer = card.querySelector('.answer-content');
      if (!answer) return;
      resultCard = document.createElement('section');
      resultCard.className = 'result-card';
      answer.append(resultCard);
    }
    if (equationAnswers.size) {
      if (!resultCard.querySelector('h4')) {
        const heading = document.createElement('h4');
        heading.textContent = 'အဖြေ';
        resultCard.prepend(heading);
      }
      const answersByPart = new Map();
      equationAnswers.forEach((answer) => {
        if (!answersByPart.has(answer.part)) answersByPart.set(answer.part, []);
        answersByPart.get(answer.part).push(answer);
      });
      const partFromRow = (row) => row.querySelector('span')?.textContent.match(/\((i{1,3}|iv|v|vi{0,3}|ix|x|[a-z])\)/i)?.[1]?.toLowerCase() || '';
      const makeAnswerRow = ({ part, variable, value }) => {
        const row = document.createElement('div');
        row.className = 'result-row';
        const label = document.createElement('span');
        const answerVariable = variable === 'phi' ? 'φ' : variable;
        label.textContent = part ? `(${part}) ${answerVariable}` : answerVariable;
        const result = document.createElement('strong');
        [...value.childNodes].forEach((child) => result.append(child.cloneNode(true)));
        row.append(label, result);
        return row;
      };
      answersByPart.forEach((answers, part) => {
        const matchingRows = [...resultCard.querySelectorAll('.result-row')].filter((row) => {
          const rowPart = partFromRow(row);
          return part ? rowPart === part : !rowPart && !parts.size;
        });
        if (!matchingRows.length) {
          answers.forEach((answer) => resultCard.append(makeAnswerRow(answer)));
          return;
        }
        if (answers.length === 1) {
          const label = matchingRows[0].querySelector('span');
          const answerVariable = answers[0].variable === 'phi' ? 'φ' : answers[0].variable;
          if (label) label.textContent = part ? `(${part}) ${answerVariable}` : answerVariable;
          const result = matchingRows[0].querySelector('strong');
          if (result) {
            result.replaceChildren();
            [...answers[0].value.childNodes].forEach((child) => result.append(child.cloneNode(true)));
          }
          matchingRows.slice(1).forEach((row) => row.remove());
          return;
        }
        matchingRows[0].replaceWith(...answers.map(makeAnswerRow));
        matchingRows.slice(1).forEach((row) => row.remove());
      });
    } else if (!resultCard.querySelector('h4')) {
      const heading = document.createElement('h4');
      heading.textContent = 'အဖြေ';
      resultCard.prepend(heading);
    }
    const quantity = questionText.match(/\b(fraction|percentage|percent|ratio|height|distance|velocity|acceleration|force|work|energy|power|pressure|mass|temperature|frequency|current|voltage|resistance|angle|time|revolution|speed|momentum|torque|density|volume|refractive index|wavelength|intensity|binary fraction|decimal equivalent)\b/i)?.[1];
    resultCard.querySelectorAll('.result-row').forEach((row) => {
      const label = row.querySelector('span');
      if (!label || !/^(?:result|answer)$/i.test(label.textContent.trim())) return;
      const variable = requested.size === 1 ? [...requested][0] : '';
      label.textContent = variable || quantity || 'Final value';
    });
  });
})();
