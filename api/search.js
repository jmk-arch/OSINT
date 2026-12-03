import { readFile } from 'node:fs/promises';
import { appConfig } from '../server/config.js';
import { requireSession } from '../server/auth.js';
import { searchRecords } from '../public/lib/core.js';
import { searchOptions, searchOpenSearch } from '../server/search.js';
import { allowMethod, assertSameOrigin, readJson, HttpError, sendJson, fail } from '../server/http.js';

let demoPromise;
async function demoRecords() {
  demoPromise ||= readFile(new URL('../public/data/demo.json', import.meta.url), 'utf8').then(JSON.parse).catch((error) => { demoPromise = undefined; throw error; });
  return demoPromise;
}

export default async function handler(req, res) {
  try {
    allowMethod(req, ['POST']);
    assertSameOrigin(req);
    const config = appConfig();
    if (!config.ready) throw new HttpError(503, '외부 검색 설정이 완료되지 않았습니다.', 'CONFIGURATION_ERROR');
    if (config.requiresAuth) requireSession(req);
    const options = searchOptions(await readJson(req));
    if (config.mode === 'demo') {
      let result;
      try { result = searchRecords(await demoRecords(), options); }
      catch { throw new HttpError(400, '검색 조건이나 페이지를 확인해 주세요.', 'INVALID_SEARCH'); }
      return sendJson(res, 200, { ...result, totalRelation: 'eq', mode: 'demo' });
    }
    sendJson(res, 200, await searchOpenSearch(options, config.backend, process.env.SESSION_SECRET));
  } catch (error) { fail(res, error); }
}
