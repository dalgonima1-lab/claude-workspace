import type { VercelRequest, VercelResponse } from "@vercel/node";
import { DatabaseUnavailable, getQuery } from "../lib/db.js";
import { AskRequestSchema, ask } from "../lib/ask.js";
import { isAuthorized, json, readBody, requireConfig, sendError } from "../lib/http.js";

/** POST /api/ask { question, history } → { answer, sources } : 저장된 통화와 기록에 대해 묻는다 */
export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") return json(res, 405, { error: "POST만 받습니다" });
  const missing = requireConfig();
  if (missing) return json(res, 503, { error: missing });
  if (!isAuthorized(req)) return json(res, 401, { error: "인증 실패" });
  let q;
  try { q = getQuery(); } catch (e) {
    if (e instanceof DatabaseUnavailable) return json(res, 503, { error: e.message });
    throw e;
  }
  const started = Date.now();
  try {
    const input = AskRequestSchema.parse(readBody(req));
    const result = await ask(q, input);
    console.log(JSON.stringify({ event: "ask", ms: Date.now() - started, corpus: result.corpusItems, sources: result.sources.length }));
    return json(res, 200, result);
  } catch (err) {
    return sendError(res, err);
  }
}
