(() => {
  const parentOrigin = new URLSearchParams(location.search).get('parentOrigin');
  const mount = document.getElementById('preview-mount');
  const gradeCounts = { 10: 11, 11: 12, 12: 13 };
  const titles = {
    G10: ['Units and Measurements', 'Motion', 'Forces', 'Pressure', 'Work and Energy', 'Heat and Temperature', 'Wave and Sound', 'Light', 'Electricity', 'Magnetism', 'Quantum and Atomic Physics'],
    G11: ['Motion in a Plane', 'Rotational Dynamics', 'Pressure', 'Power and Efficiency', 'Heat and Thermal Phenomena', 'Vibration of Strings, Resonance and Vibration of Air Columns', 'Refraction of Light', 'Lenses', 'Electric Field', 'Electric Current and Magnetic Effect of Electric Current', 'Fundamentals of Electronics', 'Modern Physics'],
    G12: ['Rotational Motion', 'Forces in Circular Motion', 'Fluid Dynamics', 'Sources of Energy and Environmental Impacts', 'Heat Transfer and Thermodynamics', 'Effects and Characteristics of Sound', 'Applications of Light and Optical Instruments', 'Interference and Diffraction of Light', 'Capacitor and Capacitance', 'Electrical Energy, Power and Heating Effect of Electric Current', 'Electromagnetic Induction, Generation and Distribution of Electricity', 'Digital Electronics and Communication System', 'Modern Physics']
  };
  const validParentOrigin = (() => {
    try {
      const parsed = new URL(parentOrigin);
      return ['https:', 'http:'].includes(parsed.protocol) ? parsed.origin : '';
    } catch {
      return '';
    }
  })();

  const loadScript = (path) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = path;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Customer renderer failed to load: ${path}`));
    document.body.append(script);
  });

  const addMessage = (text, isError = false) => {
    mount.replaceChildren();
    const message = document.createElement('p');
    message.className = 'preview-message';
    message.textContent = text;
    if (isError) message.setAttribute('role', 'alert');
    mount.append(message);
  };

  const renderLegacyCalculation = async (record) => {
    const list = document.createElement('section');
    list.className = 'problem-list-container';
    const content = record.content || {};
    if (content.html) {
      const fragment = window.CustomerAcademicRenderer.safeHtml(content.html);
      const card = fragment.querySelector('.problem-card');
      if (record.grade === 11 && card) window.CustomerAcademicRenderer.normalizeLegacyCalculationCard(card);
      list.append(fragment);
    } else {
      const card = document.createElement('article');
      card.className = 'problem-card';
      const number = document.createElement('div');
      number.className = 'problem-number';
      const label = document.createElement('span');
      label.textContent = record.title || '';
      number.append(label);
      const question = document.createElement('div');
      question.className = 'problem-question';
      const prompt = document.createElement('p');
      prompt.textContent = content.question || '';
      question.append(prompt);
      const answer = document.createElement('div');
      answer.className = 'problem-answer';
      const solution = Array.isArray(content.solution) ? content.solution
        : content.solution == null ? [] : String(content.solution).split(/\r?\n/);
      solution.forEach((line) => {
        const paragraph = document.createElement('p');
        paragraph.textContent = line;
        answer.append(paragraph);
      });
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = 'အဖြေကြည့်ရန်';
      details.append(summary, answer);
      const body = document.createElement('div');
      body.className = 'problem-content';
      body.append(details);
      card.append(number, question, body);
      list.append(card);
    }
    mount.append(list);
    await loadScript('/page/g12-calculation-layout.js?phase=prepare');
    await loadScript('/page/calculation-format.js');
    await loadScript('/page/g12-calculation-layout.js?phase=finish');
  };

  const renderCalculation = async (record) => {
    document.body.dataset.grade = `G${record.grade}`;
    const content = record.content || {};
    if (content.academicSchemaVersion === 1 && content.sections) {
      mount.append(window.CustomerAcademicRenderer.renderCalculation(record));
      return;
    }
    await renderLegacyCalculation(record);
  };

  const renderDefinitionsOrQuestions = async (record) => {
    const grade = `G${record.grade}`;
    const category = record.category;
    const contentType = category === 'short_questions' ? 'questions' : 'definitions';
    document.body.dataset.grade = grade;
    document.body.dataset.contentType = contentType;
    document.body.dataset.chapter = String(record.chapter || 1).match(/\d+/)?.[0] || '1';
    const chapter = Number(document.body.dataset.chapter);
    const data = window.CustomerAcademicRenderer.normalizeContent(category, record.content || {});
    const chapters = Array.from({ length: gradeCounts[record.grade] }, () => []);
    chapters[chapter - 1] = [data];
    if (record.grade === 11 && category === 'definitions') {
      const page = document.createElement('main');
      page.className = 'definition-page';
      const heading = document.createElement('div');
      heading.className = 'definition-chapter-heading';
      const label = document.createElement('span');
      label.id = 'chapter-label';
      const title = document.createElement('h2');
      title.id = 'chapter-title';
      const definitions = document.createElement('section');
      definitions.className = 'definition-list';
      definitions.id = 'definition-list';
      heading.append(label, title);
      page.append(heading, definitions);
      mount.append(page);
      document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/page/G11def.css">');
      window.G11_DEFINITION_CHAPTERS = chapters;
      await loadScript('/page/G11def.js');
      return;
    }
    const page = document.createElement('main');
    page.className = 'chapter-content-page';
    const heading = document.createElement('div');
    heading.className = 'chapter-content-heading';
    const label = document.createElement('span');
    label.className = 'chapter-content-label';
    label.id = 'chapter-content-label';
    const title = document.createElement('h2');
    title.id = 'chapter-content-title';
    heading.append(label, title);
    const cards = document.createElement('section');
    cards.className = 'chapter-content-cards';
    cards.id = 'chapter-content-cards';
    page.append(heading, cards);
    mount.append(page);
    const globalName = grade === 'G10'
      ? (contentType === 'questions' ? 'G10_SHORT_QUESTIONS' : 'G10_DEFINITIONS')
      : grade === 'G11'
        ? (contentType === 'questions' ? 'G11_SHORT_QUESTIONS' : 'G11_DEFINITION_CHAPTERS')
        : (contentType === 'questions' ? 'G12_SHORT_QUESTIONS' : 'G12_DEFINITIONS');
    window[globalName] = chapters;
    await loadScript('/page/chapter-content.js');
  };

  const renderObjective = async (record) => {
    const grade = `G${record.grade}`;
    const chapter = Number(String(record.chapter || '').match(/\d+/)?.[0] || 1);
    document.body.dataset.grade = grade;
    document.body.dataset.chapter = String(chapter);
    const page = document.createElement('main');
    page.className = 'chapter-content-page';
    const heading = document.createElement('div');
    heading.className = 'chapter-content-heading';
    const label = document.createElement('span');
    label.id = 'chapter-content-label';
    const title = document.createElement('h2');
    title.id = 'chapter-content-title';
    heading.append(label, title);
    const quiz = document.createElement('section');
    quiz.id = 'objective-quiz';
    quiz.className = 'objective-quiz-card';
    const progress = document.createElement('p');
    progress.id = 'objective-progress';
    quiz.append(progress);
    const summary = document.createElement('section');
    summary.id = 'objective-summary';
    summary.hidden = true;
    const summaryHeading = document.createElement('h3');
    summaryHeading.textContent = 'လေ့ကျင့်မှုပြီးပါပြီ။';
    const score = document.createElement('p');
    score.dataset.objectiveScore = 'true';
    const retry = document.createElement('button');
    retry.id = 'objective-retry';
    retry.className = 'primary-button objective-retry';
    retry.type = 'button';
    retry.textContent = 'ပြန်လည်ဖြေဆိုရန်';
    summary.append(summaryHeading, score, retry);
    page.append(heading, quiz, summary);
    mount.append(page);
    const chapters = Array.from({ length: gradeCounts[record.grade] }, (_, index) => ({
      chapter: index + 1,
      sections: []
    }));
    chapters[chapter - 1].sections = [{
      type: record.content?.section || 'multipleChoice',
      questions: [{ ...(record.content || {}) }]
    }];
    window.OBJECTIVE_QUIZ_DATA = { [grade]: chapters };
    await loadScript('/page/objective-quiz.js');
  };

  const renderOldQuestions = async (record) => {
    const content = record.content || {};
    if (content.html) {
      const fragment = window.CustomerAcademicRenderer.safeHtml(content.html);
      mount.append(fragment);
      return;
    }
    if (record.grade !== 12 || (!content.paper && !content.sectionA && !content.sectionB)) {
      addMessage('This legacy question format has no Customer-side renderer available for preview.');
      return;
    }
    document.body.dataset.grade = 'G12';
    const page = document.createElement('main');
    page.className = 'oq-page';
    const nav = document.createElement('nav');
    nav.id = 'oq-chapter-nav';
    nav.className = 'oq-chapter-nav';
    const intro = document.createElement('header');
    intro.className = 'oq-intro';
    const contentNode = document.createElement('section');
    const chapter = Number(String(record.chapter || '').match(/\d+/)?.[0] || content.chapter || 1);
    if (content.paper) {
      document.body.dataset.mode = 'paper';
      document.body.dataset.paperKey = content.paper.key || '';
      const paperContent = document.createElement('section');
      paperContent.id = 'oq-paper-content';
      contentNode.replaceWith(paperContent);
      window.G12_QUESTION_PAPERS = [content.paper];
      page.append(intro, paperContent);
    } else {
      document.body.dataset.chapter = String(chapter);
      contentNode.id = 'oq-chapter-content';
      const chapters = Array.from({ length: 13 }, (_, index) => ({
        chapter: index + 1, sectionA: {}, sectionB: {}
      }));
      chapters[chapter - 1] = { chapter, ...content };
      window.G12_OLD_QUESTIONS = chapters;
      page.append(nav, intro, contentNode);
    }
    mount.append(page);
    await loadScript('/page/G12oq.js');
  };

  const render = async (record) => {
    if (!record || ![10, 11, 12].includes(Number(record.grade)) ||
        !['calculations', 'definitions', 'short_questions', 'objectives', 'old_questions', 'one_mark'].includes(record.category)) {
      throw new Error('Unsupported or invalid academic content record.');
    }
    await loadScript('/page/academic-content-renderer.js');
    mount.replaceChildren();
    document.title = `${record.title || 'Content'} · Customer preview`;
    if (record.category === 'calculations') return renderCalculation(record);
    if (record.category === 'definitions' || record.category === 'short_questions') {
      return renderDefinitionsOrQuestions(record);
    }
    if (record.category === 'objectives') return renderObjective(record);
    if (record.category === 'old_questions') return renderOldQuestions(record);
    addMessage(`Customer-side preview is unavailable for ${record.category}; this type has no Customer renderer in the current app.`);
  };

  const reportHeight = () => {
    parent.postMessage({ type: 'customer-preview-height', height: document.documentElement.scrollHeight }, '*');
  };
  if (window.ResizeObserver) new ResizeObserver(reportHeight).observe(mount);

  window.addEventListener('message', async (event) => {
    if (event.source !== parent || !validParentOrigin || event.origin !== validParentOrigin ||
        event.data?.type !== 'admin-academic-preview') return;
    try {
      await render(event.data.record);
      reportHeight();
    } catch (error) {
      addMessage(error.message || 'Content preview could not be rendered.', true);
      parent.postMessage({ type: 'customer-preview-error', message: error.message }, '*');
    }
  });

  if (!validParentOrigin) {
    addMessage('Preview origin could not be verified.', true);
  } else {
    parent.postMessage({ type: 'customer-preview-ready' }, '*');
  }
})();
