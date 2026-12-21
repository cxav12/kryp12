(() => {
  'use strict';
  const lastDeckKey = 'ecc-last-deck';
  const sessionKey = slug => 'ecc-session-v1:' + slug;
  const resume = document.querySelector('#resume-cards');
  if (resume) {
    window.addEventListener('pageshow', () => {
      resume.hidden = true;
      try {
        const slug = localStorage.getItem(lastDeckKey);
        if (slug === null) return;
        const saved = JSON.parse(localStorage.getItem(sessionKey(slug)));
        if (!saved?.cards?.length) return;
        const link = resume.querySelector('a');
        link.href = './?view=cards' + (slug ? '&topic=' + encodeURIComponent(slug) : '');
        link.textContent = `Resume flashcards · ${saved.position + 1} of ${saved.cards.length}`;
        resume.hidden = false;
      } catch {}
    });
  }
  const search = document.querySelector('#search');
  if (search) {
    const filter = () => {
      const q = search.value.trim().toLocaleLowerCase(); let count = 0;
      document.querySelectorAll('[data-search]').forEach(row => { row.hidden = !row.dataset.search.toLocaleLowerCase().includes(q); if (!row.hidden) count++; });
      document.querySelectorAll('.category').forEach(group => { group.hidden = ![...group.querySelectorAll('[data-search]')].some(row => !row.hidden); });
      document.querySelector('#empty-search').hidden = count > 0;
      document.querySelector('#search-status').textContent = q ? `${count} matching ${count === 1 ? 'topic' : 'topics'}` : '';
    };
    search.addEventListener('input', filter); filter();
    search.form.addEventListener('submit', event => { event.preventDefault(); filter(); });
  }
  const stationGroup = document.querySelector('#station-group');
  if (stationGroup) stationGroup.addEventListener('change', () => stationGroup.form.requestSubmit());
  const scope = document.querySelector('.scope-form:not(.station-group-form) select');
  if (scope) {
    scope.addEventListener('change', () => {
      if (window.matchMedia('(max-width: 759px)').matches) scope.form.requestSubmit();
    });
    scope.form.classList.add('mobile-auto-load');
  }
  const root = document.querySelector('#study'); if (!root) return;
  const availableTopics = JSON.parse(document.querySelector('#study-data').textContent);
  let topics = availableTopics;
  const picker = document.querySelector('#card-topics');
  if (picker) {
    const key = 'ecc-excluded-card-topics';
    const boxes = [...picker.querySelectorAll('input')];
    const apply = picker.querySelector('[type="submit"]');
    const summary = picker.querySelector('summary');
    const count = picker.querySelector('#deck-count');
    const withCards = availableTopics.filter(topic => topic.flashcards.length);
    let excluded = new Set();
    try { excluded = new Set(JSON.parse(localStorage.getItem(key))); } catch {}
    topics = withCards.filter(topic => !excluded.has(topic.slug));
    if (!topics.length) topics = withCards;

    function refresh() {
      const selected = new Set(boxes.filter(box => box.checked).map(box => box.value));
      const deck = withCards.filter(topic => selected.has(topic.slug));
      const total = deck.reduce((sum, topic) => sum + topic.flashcards.length, 0);
      count.textContent = `${deck.length} of ${boxes.length} · ${total} cards`;
      apply.disabled = !total;
      apply.textContent = total ? 'Apply topics' : 'Select at least one topic';
      return deck;
    }
    function restore() {
      boxes.forEach(box => { box.checked = topics.some(topic => topic.slug === box.value); });
      refresh();
    }
    restore();
    picker.addEventListener('toggle', () => { if (!picker.open) restore(); });
    picker.addEventListener('change', refresh);
    for (const id of ['include-all', 'include-none']) {
      picker.querySelector('#' + id).addEventListener('click', () => {
        boxes.forEach(box => { box.checked = id === 'include-all'; });
        refresh();
      });
    }
    picker.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const deck = refresh();
      if (!deck.length) return;
      if (deck.length !== topics.length || deck.some((topic, i) => topic !== topics[i])) {
        topics = deck;
        position = 0;
        revealed = false;
        applyCardOrder();
        render();
      }
      try { localStorage.setItem(key, JSON.stringify(boxes.filter(box => !box.checked).map(box => box.value))); } catch {}
      picker.open = false;
      summary.focus();
    });
  }
  const mode = root.dataset.mode;
  const entries = topics.flatMap(topic => (topic[mode === 'cards' ? 'flashcards' : 'quiz'] || []).map(item => ({ ...item, topicTitle: topic.title, status: topic.status })));
  const poolData = document.querySelector('#quiz-topic-pool');
  const quizTopics = poolData ? JSON.parse(poolData.textContent) : topics;
  const alphabetSlugs = ['phonetic-alphabet', 'phonetic-alphabet-police'];
  const alphabets = quizTopics.filter(topic => alphabetSlugs.includes(topic.slug));
  const alphabetWords = topic => topic.sections.flatMap(section => section.items || []);
  function shuffle(values) {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }
  let shuffleScope = 'all';
  try { shuffleScope = localStorage.getItem('ecc-shuffle-scope') === 'topic' ? 'topic' : 'all'; } catch {}
  function shuffleSelected(values, key) {
    if (shuffleScope === 'all') return shuffle(values);
    let start = 0;
    return topics.flatMap(topic => {
      const count = topic[key].length;
      const group = shuffle(values.slice(start, start + count));
      start += count;
      return group;
    });
  }
  let quizOrder = 'random';
  try { quizOrder = localStorage.getItem('ecc-quiz-order') === 'ordered' ? 'ordered' : 'random'; } catch {}
  function randomizeQuizChoices() {
    if (mode !== 'quiz') return;
    entries.splice(0, entries.length, ...topics.flatMap(topic => topic.quiz.map(item => ({ ...item, topicTitle: topic.title, status: topic.status }))));
    let offset = 0;
    topics.forEach(topic => {
      const isAlphabet = alphabetSlugs.includes(topic.slug);
      topic.quiz.forEach(question => {
        const entry = entries[offset++];
        const correct = question.choices[question.correctIndex];
        const ownWord = isAlphabet ? alphabetWords(topic).find(word => word.text === correct) : null;
        const other = alphabets.find(alphabet => alphabet.slug !== topic.slug);
        const alternate = ownWord && other ? alphabetWords(other).find(word => word.label === ownWord.label)?.text : null;
        const distinctAlternate = alternate && alternate !== correct ? alternate : null;
        const candidates = isAlphabet
          ? alphabets.flatMap(alphabet => alphabetWords(alphabet).map(word => word.text))
          : topic.quiz.flatMap(item => item.choices);
        const wrong = shuffle([...new Set(candidates)].filter(word => word !== correct && word !== distinctAlternate));
        const distractors = distinctAlternate && Math.random() < 0.75 ? [distinctAlternate] : [];
        distractors.push(...wrong.slice(0, question.choices.length - 1 - distractors.length));
        entry.choices = shuffle([correct, ...distractors]);
        entry.correctIndex = entry.choices.indexOf(correct);
      });
    });
    if (quizOrder === 'random') entries.splice(0, entries.length, ...shuffleSelected(entries, 'quiz'));
  }
  randomizeQuizChoices();
  let position = 0; let score = 0; let revealed = false; let submitted = false; let attempted = false; let selected = null; let finished = false;
  let answerStyle = new URLSearchParams(window.location.search).get('answer') === 'typed' ? 'typed' : 'multiple';
  const formatOptions = document.querySelectorAll('[name="quiz-format"]');
  const formatField = document.createElement('input'); formatField.type = 'hidden'; formatField.name = 'answer'; formatField.value = answerStyle;
  if (mode === 'quiz' && scope) scope.form.append(formatField);
  formatOptions.forEach(option => {
    option.checked = option.value === answerStyle;
    option.addEventListener('change', () => {
      answerStyle = option.value; formatField.value = answerStyle;
      const url = new URL(window.location.href); url.searchParams.set('answer', answerStyle); window.history.replaceState(null, '', url);
      position = 0; score = 0; submitted = false; attempted = false; selected = null; finished = false;
      randomizeQuizChoices(); render();
    });
  });
  document.querySelectorAll('[name="quiz-order"]').forEach(option => {
    option.checked = option.value === quizOrder;
    option.addEventListener('change', () => {
      quizOrder = option.value;
      try { localStorage.setItem('ecc-quiz-order', quizOrder); } catch {}
      position = 0; score = 0; submitted = false; attempted = false; selected = null; finished = false;
      randomizeQuizChoices(); render();
    });
  });
  let cardOrder = 'random';
  try { cardOrder = localStorage.getItem('ecc-card-order') === 'ordered' ? 'ordered' : 'random'; } catch {}
  const slug = root.dataset.topic;
  const selection = () => topics.map(topic => topic.slug).join(',');
  function saveSession() {
    if (mode !== 'cards' || !entries.length) return;
    const warning = document.querySelector('#save-warning');
    try {
      const cards = entries.map(card => [card.source, !!card.reviewQueued, !!card.isReview, !!card.extraPractice]);
      localStorage.setItem(sessionKey(slug), JSON.stringify({
        deck: root.dataset.deck, selection: selection(), cards, position, revealed, cardOrder, shuffleScope
      }));
      localStorage.setItem(lastDeckKey, slug);
      warning.hidden = true;
    } catch { warning.hidden = false; }
  }
  function restoreSession(cards) {
    try {
      const saved = JSON.parse(localStorage.getItem(sessionKey(slug)));
      if (!saved || !Number.isInteger(saved.position) || !saved.cards[saved.position]) return false;
      if (picker && saved.deck === root.dataset.priorDeck && saved.deck !== root.dataset.deck) {
        // Source indices refer to the filtered deck before the two new topics were inserted.
        const previous = topics.filter(t => !['priority-symptoms', 'random-information'].includes(t.slug));
        if (previous.map(t => t.slug).join(',') !== saved.selection) return false;
        const original = [], added = [];
        let index = 0;
        for (const topic of topics) {
          const indices = previous.includes(topic) ? original : added;
          for (const card of topic.flashcards) indices.push(index++);
        }
        saved.cards = saved.cards.map(([source, ...flags]) => [original[source], ...flags]);
        saved.cards.push(...added.map(source => [source, false, false, false]));
      } else if (saved.deck !== root.dataset.deck || saved.selection !== selection()) return false;
      const restored = saved.cards.map(([source, reviewQueued, isReview, extraPractice]) => {
        if (!Number.isInteger(source) || !cards[source]) throw new Error('Invalid saved card');
        return { ...cards[source], reviewQueued, isReview, extraPractice };
      });
      entries.splice(0, entries.length, ...restored);
      position = saved.position;
      revealed = saved.revealed;
      cardOrder = saved.cardOrder;
      shuffleScope = saved.shuffleScope;
      return true;
    } catch { return false; }
  }
  function applyCardOrder(restore = false) {
    if (mode !== 'cards') return;
    const cards = topics.flatMap(topic => topic.flashcards.map(item => ({ ...item, topicTitle: topic.title, status: topic.status })));
    cards.forEach((card, source) => { card.source = source; });
    if (restore && restoreSession(cards)) return;
    entries.splice(0, entries.length, ...(cardOrder === 'random' ? shuffleSelected(cards, 'flashcards') : cards));
  }
  applyCardOrder(true);
  document.querySelector('#reset-cards')?.addEventListener('click', () => {
    if (!window.confirm('Restart this deck and clear its scheduled reviews?')) return;
    position = 0;
    revealed = false;
    applyCardOrder();
    studyOptions.open = false;
    render(true);
  });
  document.querySelectorAll('[name="card-order"]').forEach(option => {
    option.checked = option.value === cardOrder;
    option.addEventListener('change', () => {
      cardOrder = option.value;
      try { localStorage.setItem('ecc-card-order', cardOrder); } catch {}
      position = 0; revealed = false; applyCardOrder(); render();
    });
  });
  document.querySelectorAll('[name="shuffle-scope"]').forEach(option => {
    option.checked = option.value === shuffleScope;
    option.addEventListener('change', () => {
      shuffleScope = option.value;
      try { localStorage.setItem('ecc-shuffle-scope', shuffleScope); } catch {}
      position = 0; score = 0; revealed = false; submitted = false; attempted = false; selected = null; finished = false;
      if (mode === 'cards') applyCardOrder(); else randomizeQuizChoices();
      render();
    });
  });
  const optionsSummary = document.querySelector('#study-options-summary');
  const studyOptions = optionsSummary?.closest('.study-options');
  function updateOptionsSummary() {
    const order = mode === 'cards' ? cardOrder : quizOrder;
    const shuffleField = document.querySelector('#shuffle-scope-field');
    if (shuffleField) shuffleField.hidden = order !== 'random';
    optionsSummary.textContent = (order === 'random' ? (shuffleScope === 'all' ? 'Random · All topics mixed' : 'Random · Within topics') : 'In order') +
      (mode === 'quiz' ? ` · ${answerStyle === 'typed' ? 'Type answer' : 'Multiple choice'}` : '');
  }
  if (studyOptions && optionsSummary) {
    updateOptionsSummary();
    studyOptions.addEventListener('change', updateOptionsSummary);
    document.querySelector('#close-study-options').addEventListener('click', () => {
      studyOptions.open = false;
      studyOptions.querySelector('summary').focus();
    });
  }
  function scheduleReview(item) {
    const reviewIndex = position + 16; // Fifteen other questions before the retry.
    // A short deck may already contain extra copies of this practice question.
    const upcoming = entries.slice(position + 1, reviewIndex);
    const pending = new Set(upcoming.filter(card => card.isReview).map(card => card.question));
    const alternatives = upcoming.filter(card => card.question !== item.question && !pending.has(card.question));
    let replacement = 0;
    for (let i = position + 1; i < Math.min(reviewIndex, entries.length); i++) {
      if (!entries[i].extraPractice || entries[i].question !== item.question) continue;
      // Preserve the positions of other scheduled reviews.
      if (alternatives.length) {
        entries[i] = { ...alternatives[replacement++ % alternatives.length], extraPractice: true, reviewQueued: false };
      } else {
        entries.splice(i--, 1);
      }
    }
    if (entries.length < reviewIndex) {
      // Extend short decks with previously seen cards, least recently seen first.
      const remaining = new Set(entries.slice(position).map(card => card.question));
      const history = new Map();
      for (let i = position - 1; i >= 0; i--) {
        const card = entries[i];
        if (!remaining.has(card.question) && !history.has(card.question)) {
          history.set(card.question, card);
        }
      }
      const practice = [...history.values()].reverse().concat(entries.slice(position + 1))
        .filter(card => card.question !== item.question);
      if (!practice.length) return;
      let index = 0;
      while (entries.length < reviewIndex) {
        entries.push({ ...practice[index++ % practice.length], reviewQueued: false, isReview: false, extraPractice: true });
      }
    }
    entries.splice(reviewIndex, 0, { ...item, isReview: true, extraPractice: false });
    item.reviewQueued = true;
    moveCard(1);
  }
  function moveCard(direction, restart = false) {
    if (mode !== 'cards' || !entries.length) return;
    const destination = position + direction;
    if (destination < 0) return;
    if (destination >= entries.length) {
      if (!restart) return;
      position = 0;
      applyCardOrder();
    } else position = destination;
    revealed = false;
    render(true);
  }
  if (mode === 'cards') {
    let swipe = null;
    root.addEventListener('touchstart', event => {
      swipe = null;
      if (window.matchMedia('(min-width: 760px)').matches || event.touches.length !== 1) return;
      const touch = event.touches[0];
      swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY };
    }, { passive: true });
    root.addEventListener('touchmove', event => {
      if (!swipe) return;
      const touch = [...event.touches].find(touch => touch.identifier === swipe.id);
      if (event.touches.length !== 1 || !touch || (Math.abs(touch.clientY - swipe.y) > 12 && Math.abs(touch.clientY - swipe.y) > Math.abs(touch.clientX - swipe.x))) swipe = null;
    }, { passive: true });
    root.addEventListener('touchend', event => {
      if (!swipe) return;
      if (window.matchMedia('(min-width: 760px)').matches) { swipe = null; return; }
      const start = swipe;
      swipe = null;
      const touch = [...event.changedTouches].find(touch => touch.identifier === start.id);
      if (!touch) return;
      const dx = touch.clientX - start.x, dy = touch.clientY - start.y;
      if (Math.abs(dx) >= 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        // A completed swipe must not also activate the button beneath it.
        if (event.cancelable) event.preventDefault();
        moveCard(dx < 0 ? 1 : -1);
      }
    }, { passive: false });
    root.addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
  }
  function normalizeAnswer(value) { return value.trim().toLocaleLowerCase().replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' '); }
  function el(tag, text, className) { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (className) n.className = className; return n; }
  function button(text, action, secondary = false) { const b = el('button', text, secondary ? 'button secondary' : 'button'); b.type = 'button'; b.addEventListener('click', action); return b; }
  function heading(text) { const h = el('h2', text); h.tabIndex = -1; return h; }
  function render(focus = false) {
    saveSession();
    root.replaceChildren();
    if (!entries.length) { root.append(heading('No practice material yet'), el('p', 'This topic has reference notes, but no questions yet. Choose another topic or return to the library.')); return; }
    if (finished) {
      root.append(el('span', 'SESSION COMPLETE', 'eyebrow'), heading('Practice complete'), el('p', `${score} of ${entries.length} correct on the first try`, 'score'), el('p', 'Review the reference and try again whenever you’re ready.'), button('Try again', () => { position = 0; score = 0; submitted = false; attempted = false; selected = null; finished = false; randomizeQuizChoices(); render(true); }));
    } else {
      const item = entries[position];
      root.append(el('p', `${mode === 'cards' ? 'Card' : 'Question'} ${position + 1} of ${entries.length} · ${item.topicTitle}${item.isReview ? ' · Review' : ''}`, 'progress-label'));
      const progress = document.createElement('progress'); progress.max = entries.length; progress.value = position + 1; progress.setAttribute('aria-label', 'Session progress'); root.append(progress);
      root.append(heading(item.question));
      if (mode === 'cards') {
        const answer = el('p', item.answer, 'answer'); answer.hidden = !revealed; root.append(answer);
        answer.id = 'flashcard-answer';
        const reveal = button(revealed ? 'Hide answer' : 'Reveal answer', () => {
          revealed = !revealed;
          render();
          root.querySelector('[data-card-action]').focus();
        });
        reveal.dataset.cardAction = '';
        reveal.classList.add('card-reveal');
        reveal.setAttribute('aria-controls', answer.id);
        reveal.setAttribute('aria-expanded', String(revealed));
        root.append(reveal);
        if (revealed && entries.some(card => card.question !== item.question)) {
          const review = button(item.reviewQueued ? 'Already scheduled' : 'Review later', () => scheduleReview(item), true);
          review.classList.add('card-reveal', 'card-review');
          review.disabled = !!item.reviewQueued;
          root.append(review);
        }
        root.append(el('p', 'Swipe left for next · Swipe right for previous', 'card-swipe-hint'));
        const controls = el('div', undefined, 'study-controls card-desktop-controls');
        const previous = button('← Previous', () => moveCard(-1), true);
        previous.disabled = position === 0;
        const next = button(position === entries.length - 1 ? 'Start again ↻' : 'Next card →', () => moveCard(1, true), true);
        controls.append(previous, next);
        root.append(controls);
        if (position === entries.length - 1 && revealed) {
          const restart = button('Start again ↻', () => moveCard(1, true), true);
          restart.classList.add('card-reveal', 'card-mobile-restart');
          root.append(restart);
        }
      } else {
        const choices = el('fieldset'); choices.append(el('legend', 'Choose one answer', 'visually-hidden'));
        const status = el('span', '', 'visually-hidden'); status.setAttribute('role', 'status');
        const next = button(position === entries.length - 1 ? 'See results' : 'Next question →', () => {
          if (!submitted) return;
          if (position === entries.length - 1) finished = true; else position++;
          submitted = false; attempted = false; selected = null; render(true);
        });
        next.disabled = !submitted;
        if (answerStyle === 'typed') {
          const form = el('form', undefined, 'typed-form');
          const label = el('label', 'Your answer'); label.htmlFor = 'typed-answer';
          const input = el('input'); input.id = 'typed-answer'; input.type = 'text'; input.required = true;
          input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('autocapitalize', 'none');
          const feedback = el('p', '', 'typed-feedback'); feedback.setAttribute('role', 'status');
          const submit = el('button', 'Submit', 'button'); submit.type = 'submit';
          input.addEventListener('input', () => { input.classList.remove('typed-wrong'); feedback.textContent = ''; });
          form.addEventListener('submit', event => {
            event.preventDefault(); if (submitted || !input.value.trim()) return;
            const correct = normalizeAnswer(input.value) === normalizeAnswer(item.choices[item.correctIndex]);
            input.classList.toggle('typed-correct', correct); input.classList.toggle('typed-wrong', !correct);
            feedback.textContent = correct ? '✓ Correct' : '✕ Incorrect — try again';
            feedback.className = `typed-feedback ${correct ? 'is-correct' : 'is-wrong'}`;
            if (correct) {
              if (!attempted) score++;
              submitted = true; next.disabled = false; input.disabled = true; submit.disabled = true; next.focus();
            } else input.focus();
            attempted = true;
          });
          form.append(label, input, feedback, submit); root.append(form, next);
        } else {
        item.choices.forEach((choice, index) => {
          const label = el('label', undefined, 'choice'); const input = document.createElement('input');
          input.type = 'radio'; input.name = 'answer'; input.value = index; input.checked = selected === index; input.disabled = submitted;
          const mark = el('span', '', 'choice-mark'); mark.setAttribute('aria-hidden', 'true');
          input.addEventListener('change', () => {
            if (submitted) return;
            selected = index;
            const correct = index === item.correctIndex;
            label.classList.add(correct ? 'choice-correct' : 'choice-wrong');
            mark.textContent = correct ? '✓' : '✕';
            input.setAttribute('aria-label', `${choice}: ${correct ? 'Correct' : 'Incorrect'}`);
            status.textContent = correct ? 'Correct. You can continue.' : 'Incorrect. Choose another answer.';
            if (correct) {
              if (!attempted) score++;
              submitted = true; next.disabled = false;
              choices.querySelectorAll('input').forEach(option => { option.disabled = true; });
            }
            attempted = true;
          });
          label.append(input, el('span', choice), mark); choices.append(label);
        });
        root.append(choices, status, next);
        }
      }
    }
    if (focus) root.querySelector('h2')?.focus();
  }
  render();
})();
