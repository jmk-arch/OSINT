import { appConfig, LIMITS } from '../server/config.js';
import { authenticated } from '../server/auth.js';
import { allowMethod, sendJson, fail } from '../server/http.js';

export default async function handler(req, res) {
  try {
    allowMethod(req, ['GET']);
    const config = appConfig();
    sendJson(res, 200, { mode: config.mode, authenticated: !config.requiresAuth || (config.ready && authenticated(req)), requiresAuth: config.requiresAuth, backendConfigured: config.ready, configurationError: config.ready ? null : '외부 검색 설정이 완료되지 않았습니다.', limits: LIMITS });
  } catch (error) { fail(res, error); }
}
