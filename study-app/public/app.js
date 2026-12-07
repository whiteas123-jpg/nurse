const $ = id => document.getElementById(id);
const state = { setId: null, questions: [], index: 0, submitted: false, busy: false };
async function api(url, options) {
  const response = await fetch(url, options);
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || '요청 실패');
  return data;
}
function el(tag, text) { const node = document.createElement(tag); node.textContent = text; return node; }
function report(error) { $('error').textContent = error.message; }
async function load() {
  $('error').textContent = ''; $('quiz').hidden = true; $('sets').hidden = false; $('sets').replaceChildren();
  try {
    const sets = await api('/api/sets');
    if (!sets.length) $('sets').append(el('p', '문제세트가 없습니다. README의 예제 안내를 확인하세요.'));
    for (const set of sets) {
      const card = el('article', '');
      card.append(el('h2', `${set.course} · ${set.week} · ${set.lecture || ''}`));
      card.append(el('p', `${set.total}개 중 ${set.remaining}개 남음${set.check ? ` · CHECK: ${set.check.status}` : ''}`));
      for (const [mode, label] of [['default', '남은 문제 최대 10개'], ['all', '전체에서 최대 10개'], ['review', '오답·비확신'], ['check', 'CHECK']]) {
        if (mode === 'check' && !set.check) continue;
        const button = el('button', label); button.type = 'button';
        button.onclick = () => start(set.id, mode); card.append(button);
      }
      $('sets').append(card);
    }
  } catch (error) { report(error); }
}
async function start(setId, mode) {
  if (state.busy) return;
  state.busy = true; $('error').textContent = '';
  try {
    const data = await api(`/api/questions?set=${encodeURIComponent(setId)}&mode=${mode}`);
    state.setId = setId; state.questions = data.questions; state.index = 0;
    $('sets').hidden = true; $('quiz').hidden = false; render();
  } catch (error) { report(error); } finally { state.busy = false; }
}
function render() {
  state.submitted = false; $('feedback').textContent = ''; $('next').hidden = true;
  const q = state.questions[state.index]; $('answer').hidden = !q; $('options').replaceChildren();
  $('progress').textContent = q ? `${state.index + 1} / ${state.questions.length}` : '이번 목록 완료';
  $('stem').textContent = q ? q.stem : '이 방식으로 풀 문제가 없습니다. 목록에서 다른 방식을 선택하세요.';
  for (const button of $('answer').querySelectorAll('button')) button.disabled = false;
  if (!q) return;
  q.options.forEach((option, index) => {
    const label = el('label', ''); const radio = document.createElement('input');
    radio.type = 'radio'; radio.name = 'option'; radio.value = index; radio.required = true;
    label.append(radio, document.createTextNode(`${index + 1}. ${option}`)); $('options').append(label);
  });
}
$('answer').onsubmit = async event => {
  event.preventDefault(); if (state.busy || state.submitted) return;
  const selected = new FormData(event.currentTarget).get('option'); if (selected === null) return;
  state.busy = true; $('error').textContent = ''; $('back').disabled = true;
  for (const button of $('answer').querySelectorAll('button')) button.disabled = true;
  try {
    const result = await api('/api/attempt', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ setId: state.setId, questionId: state.questions[state.index].id,
        selectedIndex: Number(selected), confidence: event.submitter?.value || 'unsure' }) });
    state.submitted = true;
    $('feedback').textContent = `${result.correct ? '정답' : '오답'} · 정답 ${result.correctIndex + 1}번. ${result.explanation}`;
    for (const input of $('options').querySelectorAll('input')) input.disabled = true;
    $('next').hidden = false;
  } catch (error) { report(error); for (const button of $('answer').querySelectorAll('button')) button.disabled = false; }
  finally { state.busy = false; $('back').disabled = false; }
};
$('next').onclick = () => { state.index++; render(); };
$('back').onclick = load;
load();
