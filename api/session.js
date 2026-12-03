import { appConfig } from '../server/config.js';
import { sessionToken, cookieHeader, equalSecret } from '../server/auth.js';
import { allowMethod, assertSameOrigin, readJson, HttpError, sendJson, fail } from '../server/http.js';

export default async function handler(req, res) {
  try {
    allowMethod(req, ['POST', 'DELETE']);
    assertSameOrigin(req);
    if (req.method === 'DELETE') return sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, '', true) });
    const config = appConfig();
    if (!config.ready) throw new HttpError(503, '워크스페이스 접근 설정이 완료되지 않았습니다.', 'CONFIGURATION_ERROR');
    const input = await readJson(req, 4096);
    if (typeof input.password !== 'string' || input.password.length > 1024 || Object.keys(input).some((key) => key !== 'password')) throw new HttpError(400, '비밀번호 형식을 확인해 주세요.', 'INVALID_LOGIN');
    if (!config.requiresAuth) return sendJson(res, 200, { ok: true });
    if (!equalSecret(input.password, process.env.APP_PASSWORD)) throw new HttpError(401, '비밀번호가 올바르지 않습니다.', 'INVALID_CREDENTIALS');
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(req, sessionToken(process.env.SESSION_SECRET)) });
  } catch (error) { fail(res, error); }
}
