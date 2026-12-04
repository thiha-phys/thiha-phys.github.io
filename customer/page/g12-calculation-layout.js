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
    const parts = new Map([...card.querySelectorAll('.problem-question .numbered-question')].map((part) => [
      part.querySelector('.question-index')?.textContent.trim().replace(/[()]/g, '').toLowerCase(),
      part.querySelector('span:last-child')?.textContent.trim() || ''
    ]));
    const requested = new Set();
    const findText = [...card.querySelectorAll('.find-values')].map((node) => node.textContent).join(' ');
    for (const match of findText.matchAll(/([A-Za-zα-ωΑ-Ωϕφ0-9′']+)\s*=\s*\?/g)) {
      const key = match[1].toLowerCase().replace(/[^a-zα-ωϕφ]/g, '');
      if (key) requested.add(key);
    }
    const questionText = card.querySelector('.problem-question')?.textContent || '';
    if (/\bdirection\b/i.test(questionText)) requested.add('phi');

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
        if (!part && parts.size) row.remove();
        else if (part) label.textContent = `(${part})`;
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
    card.querySelectorAll('.solution-step').forEach((step) => {
      let activeVariable = '';
      step.querySelectorAll('.equation').forEach((equation) => {
        const lhs = equation.querySelector('.equation-left')?.textContent.trim()
          || equation.textContent.split('=')[0].trim();
        if (equation.querySelector('.equation-equals') || equation.textContent.includes('=')) {
          const normalized = lhs.toLowerCase().replace(/\s+/g, '');
          if (normalized) {
            if (/(?:phi|ϕ|φ)/.test(normalized)) activeVariable = 'phi';
            else activeVariable = normalized.replace(/[^a-zα-ω]/g, '');
          }
        }
        if (!activeVariable || !requested.has(activeVariable) || !equation.querySelector('strong')) return;
        const right = equation.querySelector('.equation-right');
        const value = document.createElement('span');
        if (right) {
          [...right.childNodes].forEach((child) => value.append(child.cloneNode(true)));
        } else {
          value.append(equation.querySelector('strong').cloneNode(true));
        }
        if (value.textContent.trim()) equationAnswers.set(activeVariable, value);
      });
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
      resultCard.replaceChildren();
      const heading = document.createElement('h4');
      heading.textContent = 'အဖြေ';
      resultCard.append(heading);
      equationAnswers.forEach((value, variable) => {
        const row = document.createElement('div');
        row.className = 'result-row';
        const label = document.createElement('span');
        label.textContent = variable === 'phi' ? 'φ' : variable;
        const result = document.createElement('strong');
        [...value.childNodes].forEach((child) => result.append(child.cloneNode(true)));
        row.append(label, result);
        resultCard.append(row);
      });
    } else if (!resultCard.querySelector('h4')) {
      const heading = document.createElement('h4');
      heading.textContent = 'အဖြေ';
      resultCard.prepend(heading);
    }
  });
})();
