const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { findSets, readAttempts, primaryQuestions, masteredIds, checkProgress,
  selectCheckQuestions, unresolvedQuestions, publicQuestion, selectQuestions, appendAttempt } = require('./lib');
const staticFiles = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'],
  '/styles.css': ['styles.css', 'text/css'] };
function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}
async function readBody(req) {
  let raw = ''; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw new Error('요청이 너무 큽니다.');
    raw += chunk;
  }
  return JSON.parse(raw);
}
const server = http.createServer(async (req, res) => {
  try {
    const authority = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== authority) return json(res, 403, { error: '출력된 127.0.0.1 주소를 사용하세요.' });
    if (req.headers.origin && req.headers.origin !== `http://${authority}`)
      return json(res, 403, { error: '다른 사이트의 요청은 허용하지 않습니다.' });
    const url = new URL(req.url, `http://${authority}`);
    if (req.method === 'GET' && Object.hasOwn(staticFiles, url.pathname)) {
      const [file, type] = staticFiles[url.pathname];
      const body = fs.readFileSync(path.join(__dirname, 'public', file));
      res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'" });
      return res.end(body);
    }
    if (req.method === 'GET' && url.pathname === '/api/sets') {
      const attempts = readAttempts();
      return json(res, 200, findSets().map(set => ({ id: set.id, course: set.course,
        week: set.week, lecture: set.lecture, total: primaryQuestions(set).length,
        remaining: primaryQuestions(set).filter(q => !masteredIds(set, attempts).has(q.id)).length,
        check: checkProgress(set, attempts) })));
    }
    if (req.method === 'GET' && url.pathname === '/api/questions') {
      const set = findSets().find(item => item.id === url.searchParams.get('set'));
      if (!set) return json(res, 404, { error: '문제세트가 없습니다.' });
      const mode = url.searchParams.get('mode') || 'default';
      if (!['default', 'all', 'review', 'check'].includes(mode) || (mode === 'check' && !set.checkQuestionIds))
        return json(res, 400, { error: '지원하지 않는 풀이 방식입니다.' });
      const attempts = readAttempts();
      const questions = mode === 'check' ? selectCheckQuestions(set, attempts) :
        mode === 'review' ? unresolvedQuestions(set, attempts) : selectQuestions(set, attempts, mode === 'all', 10);
      return json(res, 200, { questions: questions.map(publicQuestion) });
    }
    if (req.method === 'POST' && url.pathname === '/api/attempt') {
      if (!req.headers['content-type']?.startsWith('application/json'))
        return json(res, 400, { error: 'JSON 요청이 필요합니다.' });
      const body = await readBody(req);
      const set = findSets().find(item => item.id === body.setId);
      const q = set?.questions.find(item => item.id === body.questionId);
      if (!q || !Number.isInteger(body.selectedIndex) || body.selectedIndex < 0 || body.selectedIndex > 4 ||
          !['sure', 'unsure'].includes(body.confidence)) return json(res, 400, { error: '답과 확신 여부를 확인하세요.' });
      const correct = body.selectedIndex === q.correctIndex;
      appendAttempt({ at: new Date().toISOString(), setId: set.id, questionId: q.id,
        revision: q.revision, selectedIndex: body.selectedIndex, confidence: body.confidence, correct });
      return json(res, 200, { correct, correctIndex: q.correctIndex, explanation: q.explanation });
    }
    return json(res, 404, { error: '찾을 수 없습니다.' });
  } catch (error) {
    return json(res, 400, { error: '처리하지 못했습니다. 문제세트 형식과 data 폴더 쓰기 권한을 확인하세요.' });
  }
});
if (require.main === module) {
  const port = Number(process.env.PORT || 4317);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT는 1~65535 정수여야 합니다.');
  server.on('error', error => {
    if (error.code === 'EADDRINUSE') {
      process.stderr.write('포트가 사용 중입니다. PORT를 다른 값으로 설정하세요.\n');
      process.exitCode = 1;
    } else { process.stderr.write('서버를 시작할 수 없습니다.\n'); process.exitCode = 1; }
  });
  server.listen(port, '127.0.0.1', () => process.stdout.write(`Nurse: http://127.0.0.1:${port}\n종료: Ctrl+C\n`));
}
module.exports = server;
