(() => {
  const grade = document.body.dataset.grade || 'G10';
  const kind = document.body.dataset.previewKind;
  const category = kind === 'definitions' ? 'definitions' : 'objectives';
  const content = document.getElementById('lesson-content');
  const apiBase = window.PHYSICS_API_BASE_URL || 'https://uthk-physics-api.vercel.app';

  const showMessage = (message) => {
    const notice = document.createElement('p');
    notice.className = 'preview-note';
    notice.setAttribute('role', 'status');
    notice.textContent = message;
    content.replaceChildren(notice);
  };
  const loadScript = (src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load ${src}`));
    document.body.append(script);
  });
  const getRecords = async () => {
    const query = new URLSearchParams({ grade: grade.slice(1), category, chapter: '1' });
    const response = await fetch(`${apiBase}/api/public/educational-preview?${query}`);
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result.records)) {
      throw new Error(result.message || 'သင်ခန်းစာ preview ကို database မှ ဖတ်မရပါ။');
    }
    return result.records;
  };
  const appendDefinitionParts = (paragraph, paragraphParts) => {
    const parts = typeof paragraphParts === 'string' ? [{ text: paragraphParts }] : paragraphParts;
    if (!Array.isArray(parts)) return;
    parts.forEach((part) => {
      if (part.text !== undefined) paragraph.append(document.createTextNode(String(part.text)));
      else if (part.math) {
        const math = document.createElement('span');
        math.textContent = String(part.plain || part.tex || '');
        paragraph.append(math);
      }
    });
  };

  const renderDefinitions = (records) => {
    content.replaceChildren();
    records.forEach((record, index) => {
      const definition = record.content || {};
      const card = document.createElement('article');
      card.className = 'preview-card definition-copy';
      const heading = document.createElement('h2');
      heading.textContent = `${index + 1}. ${definition.title || record.title || 'Definition'}`;
      card.append(heading);
      (Array.isArray(definition.paragraphs) ? definition.paragraphs : []).forEach((parts) => {
        const paragraph = document.createElement('p');
        appendDefinitionParts(paragraph, parts);
        card.append(paragraph);
      });
      const translations = Array.isArray(definition.paragraphTranslations)
        ? definition.paragraphTranslations.filter((translation) => typeof translation === 'string' && translation.trim())
        : [];
      if (translations.length) {
        const translation = document.createElement('p');
        translation.className = 'definition-translation';
        translation.textContent = translations.join(' ');
        card.append(translation);
      }
      content.append(card);
    });
    document.title = `Definitions · ${grade} Chapter 1 Preview`;
  };
  const renderObjectives = async (records) => {
    const sections = new Map();
    records.forEach((record) => {
      const question = { ...(record.content || {}) };
      const type = question.section || 'trueFalse';
      delete question.section;
      if (!sections.has(type)) sections.set(type, []);
      sections.get(type).push(question);
    });
    if (!sections.size) throw new Error('Objective preview has no questions.');

    const styles = document.createElement('link');
    styles.rel = 'stylesheet';
    styles.href = '../page/objective-quiz.css';
    document.head.append(styles);
    content.replaceChildren();
    const heading = document.createElement('div');
    heading.className = 'chapter-content-heading preview-quiz-heading';
    const label = document.createElement('span');
    label.className = 'chapter-content-label';
    label.id = 'chapter-content-label';
    const title = document.createElement('h2');
    title.id = 'chapter-content-title';
    heading.append(label, title);
    const notice = document.createElement('p');
    notice.className = 'objective-notice';
    notice.id = 'objective-notice';
    notice.hidden = true;
    const quiz = document.createElement('section');
    quiz.className = 'objective-quiz-card';
    quiz.id = 'objective-quiz';
    quiz.setAttribute('aria-live', 'polite');
    const progress = document.createElement('p');
    progress.className = 'objective-progress';
    progress.id = 'objective-progress';
    quiz.append(progress);
    const summary = document.createElement('section');
    summary.className = 'objective-summary';
    summary.id = 'objective-summary';
    summary.hidden = true;
    summary.innerHTML = '<h3>လေ့ကျင့်မှုပြီးပါပြီ။</h3><p data-objective-score></p><button class="primary-button objective-retry" id="objective-retry" type="button">ပြန်လည်ဖြေဆိုရန်</button>';
    content.append(heading, notice, quiz, summary);

    const chapterCount = { G10: 11, G11: 12, G12: 13 }[grade] || 1;
    const chapters = Array.from({ length: chapterCount }, (_, index) => ({
      chapter: index + 1,
      sections: index === 0
        ? [...sections.entries()].map(([type, questions]) => ({ type, questions }))
        : []
    }));
    document.body.dataset.chapter = '1';
    window.OBJECTIVE_QUIZ_DATA = { [grade]: chapters };
    await loadScript('../page/objective-quiz.js');
    document.title = `Objectives · ${grade} Chapter 1 Preview`;
  };

  if (!content) return;
  showMessage('သင်ခန်းစာ preview ကို database မှ ဖတ်နေသည်။');
  getRecords()
    .then(async (records) => {
      if (!records.length) throw new Error('ဤအခန်းအတွက် preview အချက်အလက် မရှိပါ။');
      if (kind === 'definitions') renderDefinitions(records);
      else if (kind === 'objectives') await renderObjectives(records);
      else throw new Error('Preview အမျိုးအစား မမှန်ပါ။');
    })
    .catch((error) => {
      console.error('Unable to render database-backed lesson preview.', error);
      showMessage(error.message || 'သင်ခန်းစာ preview ကို database မှ ဖတ်မရပါ။');
    });
})();
