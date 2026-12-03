import { appConfig } from '../server/config.js';
import { requireSession } from '../server/auth.js';
import { allowMethod, assertSameOrigin, readJson, HttpError, sendJson, fail } from '../server/http.js';
import { lookupPublic } from '../server/lookup.js';

export default async function handler(req, res) {
  try {
    allowMethod(req, ['POST']);
    assertSameOrigin(req);
    const config = appConfig();
    if (!config.ready) throw new HttpError(503, '외부 검색 설정이 완료되지 않았습니다.', 'CONFIGURATION_ERROR');
    if (config.requiresAuth) requireSession(req);
    const result = await lookupPublic(await readJson(req, 2048));
    sendJson(res, 200, result);
  } catch (error) { fail(res, error); }
}
