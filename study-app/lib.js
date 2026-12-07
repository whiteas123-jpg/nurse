const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const attemptsFile = path.join(root, 'data', 'attempts.jsonl');

function findSets() {
  const sets = [];
  for (const dir of [path.join(root, 'examples'), path.join(root, 'data', 'sets')]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.json')) continue;
      const set = JSON.parse(fs.readFileSync(path.join(dir, entry.name), 'utf8').replace(/^\uFEFF/, ''));
      if (!validSet(set)) throw new Error('문제세트 JSON 형식을 확인해 주세요.');
      if (sets.some(item => item.id === set.id)) throw new Error('문제세트 ID가 중복되었습니다.');
      sets.push(set);
    }
  }
  return sets;
}

function validSet(set) {
  if (!set || set.schemaVersion !== 1 || !Array.isArray(set.questions)) return false;
  const byId = new Map(set.questions.map(q => [q.id, q]));
  const check = set.checkQuestionIds;
  return typeof set.id === 'string' &&
    typeof set.course === 'string' && typeof set.week === 'string' &&
    set.questions.length > 0 &&
    new Set(set.questions.map(q => q.id)).size === set.questions.length &&
    set.questions.every(q => typeof q.id === 'string' && Number.isInteger(q.revision) && q.revision > 0 &&
      typeof q.stem === 'string' && Array.isArray(q.options) && q.options.length === 5 &&
      q.options.every(option => typeof option === 'string') && Number.isInteger(q.correctIndex) &&
      q.correctIndex >= 0 && q.correctIndex < 5 && typeof q.explanation === 'string' &&
      (q.aiSource === undefined || (typeof q.aiSource === 'string' && q.aiSource.trim().length > 0)) &&
      (q.conceptId === undefined || (typeof q.conceptId === 'string' && q.conceptId.length > 0)) &&
      (q.alternateFor === undefined || (typeof q.alternateFor === 'string' && q.conceptId &&
        byId.get(q.alternateFor)?.conceptId === q.conceptId && q.alternateFor !== q.id))) &&
    (check === undefined || (Array.isArray(check) && check.length > 0 &&
      new Set(check).size === check.length && check.every(id => typeof id === 'string' &&
        byId.has(id) && !byId.get(id).alternateFor)));
}

function primaryQuestions(set) {
  return set.questions.filter(q => !q.alternateFor);
}

function readAttempts() {
  if (!fs.existsSync(attemptsFile)) return [];
  return fs.readFileSync(attemptsFile, 'utf8').split(/\r?\n/).filter(Boolean).flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
}

function latestCurrentAttempts(set, attempts) {
  const latest = new Map();
  const validQuestions = new Map(set.questions.map(q => [q.id, q]));
  for (const attempt of attempts) {
    if (attempt.setId !== set.id) continue;
    const q = validQuestions.get(attempt.questionId);
    if (q && attempt.revision === q.revision) latest.set(q.id, attempt);
  }
  return latest;
}

function masteredIds(set, attempts) {
  return new Set([...latestCurrentAttempts(set, attempts)]
    .filter(([, a]) => a.correct && a.confidence === 'sure').map(([id]) => id));
}

function checkProgress(set, attempts) {
  if (!set.checkQuestionIds) return null;
  const latest = latestCurrentAttempts(set, attempts);
  const mastered = masteredIds(set, attempts);
  const ids = set.checkQuestionIds;
  const remaining = ids.filter(id => !mastered.has(id));
  const status = remaining.length === 0 ? 'PASS' :
    ids.some(id => !latest.has(id)) ? '미완료' : '복습 필요';
  return { status, total: ids.length, remaining: remaining.length };
}

function selectCheckQuestions(set, attempts) {
  if (!set.checkQuestionIds) return [];
  const mastered = masteredIds(set, attempts);
  const byId = new Map(set.questions.map(q => [q.id, q]));
  return set.checkQuestionIds.filter(id => !mastered.has(id)).map(id => byId.get(id));
}

function unresolvedQuestions(set, attempts) {
  const latest = latestCurrentAttempts(set, attempts);
  return primaryQuestions(set).filter(q => {
    const attempt = latest.get(q.id);
    return attempt && !(attempt.correct && attempt.confidence === 'sure');
  });
}

function publicQuestion(q) {
  return { id: q.id, stem: q.stem, options: q.options };
}

function selectQuestions(set, attempts, all = false, limit = 10, source = 'all') {
  const mastered = masteredIds(set, attempts);
  const lastAttempt = new Map();
  attempts.forEach((attempt, index) => {
    if (attempt.setId === set.id) lastAttempt.set(attempt.questionId, index);
  });
  return primaryQuestions(set)
    
    .map((question, order) => ({ question, order, last: lastAttempt.get(question.id) }))
    .filter(item => all || !mastered.has(item.question.id))
    .sort((a, b) => (a.last === undefined ? -1 : a.last) - (b.last === undefined ? -1 : b.last) || a.order - b.order)
    .slice(0, limit)
    .map(item => item.question);
}

function appendAttempt(attempt) {
  fs.mkdirSync(path.dirname(attemptsFile), { recursive: true });
  fs.appendFileSync(attemptsFile, JSON.stringify(attempt) + '\n', 'utf8');
}


module.exports = { findSets, readAttempts, primaryQuestions, masteredIds,
  checkProgress, selectCheckQuestions, unresolvedQuestions, publicQuestion,
  selectQuestions, appendAttempt };
