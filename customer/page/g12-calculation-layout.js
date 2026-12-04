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
    if (!resultCard.querySelector('.result-row')) {
      resultCard.innerHTML = '<h4>အဖြေ</h4><p class="result-note">မူရင်း DOCX တွင် အဖြေစာသားမပါဘဲ ပုံအဖြစ်သာ ပါသောကြောင့် ဤနေရာတွင် မဖြည့်ထားပါ။</p>';
    }
  });
})();
