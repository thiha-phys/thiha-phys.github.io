(() => {
  const grade = document.body.dataset.grade || '';
  const apiBase = window.PHYSICS_API_BASE_URL || 'https://uthk-physics-api.vercel.app';
  const list = document.querySelector('.problem-list-container');
  const count = document.querySelector('[data-calculation-count]');

  const loadScript = (src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(new Error(`Unable to load ${src}`));
    document.body.append(script);
  });
  const safeHtml = (html) => {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    template.content.querySelectorAll('script,style,iframe,object,embed,form,link,meta').forEach((node) => node.remove());
    template.content.querySelectorAll('*').forEach((node) => {
      [...node.attributes].forEach((attribute) => {
        const key = attribute.name.toLowerCase();
        const value = attribute.value.trim().toLowerCase();
        if (key.startsWith('on') || (['href', 'src', 'xlink:href'].includes(key) && value.startsWith('javascript:'))) {
          node.removeAttribute(attribute.name);
        }
      });
    });
    return template.content;
  };
  const showError = (error) => {
    console.error('Unable to render database-backed calculation preview.', error);
    const message = document.createElement('p');
    message.className = 'preview-note';
    message.setAttribute('role', 'status');
    message.textContent = error.message || 'တွက်ချက်မှု preview ကို database မှ ဖတ်မရပါ။';
    list.replaceChildren(message);
  };
  const typesetMath = async () => {
    const deadline = Date.now() + 10000;
    while (typeof window.MathJax?.typesetPromise !== 'function' && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    if (typeof window.MathJax?.typesetPromise === 'function') {
      try {
        await window.MathJax.typesetPromise([list]);
      } catch (error) {
        console.error('Unable to typeset calculation preview equations.', error);
      }
    }
  };

  if (!list || !grade) return;
  const query = new URLSearchParams({ grade: grade.slice(1), category: 'calculations', chapter: '1' });
  fetch(`${apiBase}/api/public/educational-preview?${query}`)
    .then(async (response) => {
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !Array.isArray(result.records)) {
        throw new Error(result.message || 'တွက်ချက်မှု preview ကို database မှ ဖတ်မရပါ။');
      }
      if (!result.records.length) throw new Error('ဤအခန်းအတွက် တွက်ချက်မှု preview မရှိပါ။');
      result.records.forEach((record) => {
        const fragment = safeHtml(record.content?.html);
        if (!fragment.querySelector('.problem-card')) {
          throw new Error(`Calculation preview record "${record.title}" has no problem card.`);
        }
        list.append(fragment);
      });
      if (count) count.textContent = `ပုစ္ဆာတွက်နည်းနှင့် အဖြေများ (စုစုပေါင်း ${result.records.length} ပုဒ်)`;
      return loadScript('../page/g12-calculation-layout.js?phase=prepare')
        .then(() => loadScript('../page/calculation-format.js'))
        .then(() => loadScript('../page/g12-calculation-layout.js?phase=finish'))
        .then(typesetMath);
    })
    .catch(showError);
})();
