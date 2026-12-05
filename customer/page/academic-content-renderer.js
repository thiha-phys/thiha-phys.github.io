(() => {
  const MATH_NAMESPACE = 'http://www.w3.org/1998/Math/MathML';
  const tokenizeMath = (source) => {
    const text = String(source || '')
      .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => `_${'₀₁₂₃₄₅₆₇₈₉'.indexOf(digit)}`)
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => `^${'⁰¹²³⁴⁵⁶⁷⁸⁹'.indexOf(digit)}`)
      .replace(/⁻/g, '^-')
      .replace(/⁺/g, '^+');
    const tokens = [];
    const tokenPattern = /\s+|(?:\d+(?:\.\d*)?|\.\d+)|(?:[\p{Script=Latin}\p{Script=Greek}]+)|[α-ωΑ-Ωϕφπ°%]|[()+\-−×*·/=<>≤≥≈_^]/uy;
    let offset = 0;
    while (offset < text.length) {
      tokenPattern.lastIndex = offset;
      const match = tokenPattern.exec(text);
      if (!match) throw new Error(`Unsupported character “${text[offset]}” in equation.`);
      offset = tokenPattern.lastIndex;
      if (!/^\s+$/.test(match[0])) tokens.push(match[0]);
    }
    if (!tokens.length) throw new Error('Equation cannot be empty.');
    return tokens;
  };
  const parseMath = (source) => {
    const tokens = tokenizeMath(source);
    let index = 0;
    const peek = () => tokens[index];
    const take = () => tokens[index++];
    const row = (...children) => ({ kind: 'row', children: children.flat() });
    const operator = (text) => ({ kind: 'operator', text });
    const parseAtom = () => {
      const token = take();
      if (!token) throw new Error('Equation is incomplete.');
      if (token === '(') {
        const inner = parseRelation();
        if (take() !== ')') throw new Error('Equation has an unmatched parenthesis.');
        return row(operator('('), inner, operator(')'));
      }
      if (token === '+' || token === '-' || token === '−') {
        return row(operator(token), parseAtom());
      }
      if (/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) return { kind: 'number', text: token };
      if (/^[\p{Script=Latin}\p{Script=Greek}α-ωΑ-Ωϕφπ°%]+$/u.test(token)) {
        return { kind: 'identifier', text: token };
      }
      throw new Error(`Expected a number, symbol, or parenthesis before “${token}”.`);
    };
    const parsePower = () => {
      let value = parseAtom();
      while (peek() === '_' || peek() === '^') {
        const kind = take() === '_' ? 'subscript' : 'superscript';
        let sign = null;
        if (peek() === '-' || peek() === '−' || peek() === '+') sign = operator(take());
        const part = parseAtom();
        value = { kind, base: value, part: sign ? row(sign, part) : part };
      }
      return value;
    };
    const startsAtom = (token) => token === '(' ||
      Boolean(token && (/^(?:\d|\.|[\p{Script=Latin}\p{Script=Greek}α-ωΑ-Ωϕφπ°%])/u.test(token)));
    const parseProduct = () => {
      let value = parsePower();
      while (true) {
        if (peek() === '/') {
          take();
          value = { kind: 'fraction', numerator: value, denominator: parsePower() };
        } else if (peek() === '*' || peek() === '×' || peek() === '·') {
          const sign = operator(take() === '*' ? '×' : tokens[index - 1]);
          value = row(value, sign, parsePower());
        } else if (startsAtom(peek())) {
          value = row(value, parsePower());
        } else {
          return value;
        }
      }
    };
    const parseSum = () => {
      let value = parseProduct();
      while (peek() === '+' || peek() === '-' || peek() === '−') {
        value = row(value, operator(take()), parseProduct());
      }
      return value;
    };
    const parseRelation = () => {
      let value = parseSum();
      while (['=', '<', '>', '≤', '≥', '≈'].includes(peek())) {
        const sign = take();
        value = { kind: 'relation', left: value, sign, right: parseSum() };
      }
      return value;
    };
    const tree = parseRelation();
    if (index !== tokens.length) throw new Error(`Unexpected “${peek()}” in equation.`);
    return tree;
  };

  const mathNode = (tree) => {
    if (tree.kind === 'relation') {
      const element = document.createElementNS(MATH_NAMESPACE, 'mrow');
      element.append(mathNode(tree.left), mathNode({ kind: 'operator', text: tree.sign }), mathNode(tree.right));
      return element;
    }
    if (tree.kind === 'row') {
      const element = document.createElementNS(MATH_NAMESPACE, 'mrow');
      tree.children.forEach((child) => element.append(mathNode(child)));
      return element;
    }
    if (tree.kind === 'fraction') {
      const element = document.createElementNS(MATH_NAMESPACE, 'mfrac');
      element.append(mathNode(tree.numerator), mathNode(tree.denominator));
      return element;
    }
    if (tree.kind === 'subscript' || tree.kind === 'superscript') {
      const element = document.createElementNS(MATH_NAMESPACE, tree.kind === 'subscript' ? 'msub' : 'msup');
      element.append(mathNode(tree.base), mathNode(tree.part));
      return element;
    }
    const element = document.createElementNS(MATH_NAMESPACE,
      tree.kind === 'number' ? 'mn' : tree.kind === 'operator' ? 'mo' : 'mi');
    element.textContent = tree.text;
    return element;
  };

  const renderEquation = (source) => {
    const tree = parseMath(source);
    const equation = document.createElement('div');
    equation.className = 'equation';
    const math = (node) => {
      const element = document.createElementNS(MATH_NAMESPACE, 'math');
      element.setAttribute('display', 'inline');
      element.setAttribute('aria-label', String(source));
      element.append(mathNode(node));
      return element;
    };
    if (tree.kind === 'relation' && tree.sign === '=') {
      const left = document.createElement('span');
      left.className = 'equation-left';
      left.append(math(tree.left));
      const equals = document.createElement('span');
      equals.className = 'equation-equals';
      equals.textContent = '=';
      const right = document.createElement('span');
      right.className = 'equation-right';
      right.append(math(tree.right));
      equation.append(left, equals, right);
    } else {
      equation.append(math(tree));
    }
    return equation;
  };

  const appendTextBlocks = (container, blocks, className = '') => {
    (Array.isArray(blocks) ? blocks : []).forEach((block) => {
      if (block.type === 'equation') {
        String(block.text || '').split(/\r?\n/).forEach((line) => {
          if (line.trim()) container.append(renderEquation(line.trim()));
        });
        return;
      }
      String(block.text || '').split(/\r?\n/).forEach((line) => {
        if (!line.trim()) return;
        const match = line.match(/^\s*(\((?:i{1,3}|iv|v|vi{0,3}|ix|x|[a-z])\))\s*(.*)$/i);
        if (match) {
          const row = document.createElement('div');
          row.className = 'numbered-question';
          const index = document.createElement('span');
          index.className = 'question-index';
          index.textContent = match[1];
          const text = document.createElement('span');
          text.textContent = match[2];
          row.append(index, text);
          container.append(row);
        } else {
          const paragraph = document.createElement('p');
          if (className) paragraph.className = className;
          paragraph.textContent = line;
          container.append(paragraph);
        }
      });
    });
  };

  const renderStructuredCalculation = (record) => {
    const content = record.content || {};
    const sections = content.sections || {};
    const card = document.createElement('article');
    card.className = 'problem-card g12-calculation-card';
    const number = document.createElement('div');
    number.className = 'problem-number';
    const title = document.createElement('span');
    title.textContent = record.title || '';
    number.append(title);
    const question = document.createElement('div');
    question.className = 'problem-question';
    appendTextBlocks(question, sections.question?.english || '');
    card.append(number, question);

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = 'အဖြေနှင့် တွက်နည်းကြည့်ရန်';
    const answerContent = document.createElement('div');
    answerContent.className = 'answer-content';
    const translation = sections.question?.myanmar || [];
    if (translation.some((block) => String(block.text || '').trim())) {
      const translationSection = document.createElement('section');
      translationSection.className = 'question-translation';
      const heading = document.createElement('h4');
      heading.textContent = 'မေးခွန်းဘာသာပြန်';
      translationSection.append(heading);
      appendTextBlocks(translationSection, translation, 'answer-translation');
      answerContent.append(translationSection);
    }
    const givenList = document.createElement('section');
    givenList.className = 'given-list';
    const givenHeading = document.createElement('h4');
    givenHeading.textContent = 'ပေးထားချက်နှင့် ရှာရန်';
    const given = document.createElement('div');
    given.className = 'given-values';
    appendTextBlocks(given, sections.given || '');
    const find = document.createElement('div');
    find.className = 'find-values';
    appendTextBlocks(find, sections.find || '');
    givenList.append(givenHeading, given, find);
    answerContent.append(givenList);

    const solutionHeading = document.createElement('h4');
    solutionHeading.className = 'solution-heading';
    solutionHeading.textContent = 'တွက်နည်းအဆင့်များ';
    const solution = document.createElement('div');
    solution.className = 'solution-steps';
    let equationLines = null;
    (sections.solution || []).forEach((block) => {
      if (block.type === 'equation') {
        if (!equationLines) {
          equationLines = document.createElement('div');
          equationLines.className = 'equation-lines';
          solution.append(equationLines);
        }
        String(block.text || '').split(/\r?\n/).forEach((line) => {
          if (line.trim()) equationLines.append(renderEquation(line.trim()));
        });
      } else {
        equationLines = null;
        appendTextBlocks(solution, [block], 'solution-text');
      }
    });
    answerContent.append(solutionHeading, solution);

    const result = document.createElement('section');
    result.className = 'result-card';
    const resultHeading = document.createElement('h4');
    resultHeading.textContent = 'အဖြေ';
    result.append(resultHeading);
    appendTextBlocks(result, sections.answer || '', 'result-text');
    answerContent.append(result);
    details.append(summary, answerContent);
    const body = document.createElement('div');
    body.className = 'problem-content';
    body.append(details);
    card.append(body);
    return card;
  };

  const safeHtml = (html) => {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('script,style,iframe,object,embed,form,link,meta,base')
      .forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
      [...node.attributes].forEach((attribute) => {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim().toLowerCase();
        if (name.startsWith('on') || name === 'srcdoc' || name === 'style' ||
            (['href', 'src', 'xlink:href'].includes(name) && value.startsWith('javascript:'))) {
          node.removeAttribute(attribute.name);
        }
      });
    });
    return template.content;
  };

  const normalizeContent = (category, content = {}) => {
    if (content.academicSchemaVersion !== 1) return content;
    if (category === 'definitions') {
      return {
        ...content,
        paragraphs: (content.englishParagraphs || []).map((text) => [{ text: String(text) }]),
        paragraphTranslations: (content.myanmarParagraphs || []).map((text) => String(text))
      };
    }
    if (category === 'short_questions') {
      return {
        ...content,
        question: (content.englishQuestion || []).map((text) => [{ text: String(text) }]),
        questionTranslations: (content.myanmarQuestion || []).map((text) => String(text)),
        answer: (content.answerParagraphs || []).map((text) => [{ text: String(text) }])
      };
    }
    return content;
  };

  const normalizeLegacyCalculationCard = (card) => {
    card.classList.add('g12-calculation-card');
    const question = card.querySelector('.problem-question');
    const content = card.querySelector('.problem-content');
    if (question && content) {
      card.insertBefore(question, content);
      question.querySelectorAll(':scope > strong').forEach((label) => {
        if (/^Q\s*:/i.test(label.textContent.trim())) label.remove();
      });
    }
    content?.querySelectorAll(':scope > hr').forEach((rule) => rule.remove());
    const summary = content?.querySelector(':scope > details > summary');
    if (summary) summary.textContent = 'အဖြေနှင့် တွက်နည်းကြည့်ရန်';
    const answer = content?.querySelector(':scope > details > .problem-answer');
    if (answer) {
      answer.classList.add('answer-content');
      answer.querySelectorAll('strong').forEach((label) => {
        if (/^Ans\s*:?$/i.test(label.textContent.trim())) label.remove();
      });
      const walker = document.createTreeWalker(answer, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) node.nodeValue = node.nodeValue.replace(/^\s*Ans\s*:\s*/i, '');
      answer.querySelectorAll('p').forEach((paragraph) => {
        if (!paragraph.textContent.trim() && !paragraph.children.length) paragraph.remove();
      });
    }
  };

  window.CustomerAcademicRenderer = {
    normalizeContent,
    normalizeLegacyCalculationCard,
    parseMath,
    renderCalculation: renderStructuredCalculation,
    renderEquation,
    safeHtml
  };
})();
