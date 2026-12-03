import { appConfig } from '../server/config.js';
import { allowMethod, sendJson, fail } from '../server/http.js';

export default async function handler(req, res) {
  try {
    allowMethod(req, ['GET']);
    const config = appConfig();
    sendJson(res, config.ready ? 200 : 503, { ok: config.ready, mode: config.mode });
  } catch (error) { fail(res, error); }
}
