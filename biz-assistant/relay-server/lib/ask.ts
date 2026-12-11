import { z } from "zod";
import { businessProfile, ownerTitle } from "./profile.js";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { client, modelId, RefusedError } from "./claude.js";
import type { Query } from "./db.js";
import { pull, type Item } from "./data.js";

/**
 * "물어보기": 저장된 통화 전사본·기록·할 일·금전을 통째로 비서에게 주고 질문에 답하게 한다.
 * 자료 묶음은 요청마다 같으므로 프롬프트 캐시에 올려 두 번째 질문부터는 싸게 답한다.
 */
export const AskRequestSchema = z.object({
  question: z.string().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(12).default([]),
});
export type AskRequest = z.infer<typeof AskRequestSchema>;

const AnswerSchema = z.object({
  answer: z.string().describe("질문에 대한 답. 존댓말. 날짜는 'M월 D일 (요일)' 꼴로, 자료에 적힌 요일을 그대로 쓴다. 자료에 없으면 없다고 말한다"),
  sources: z.array(z.string()).describe("답의 근거가 된 자료의 id 목록 (자료 머리의 [id ...] 값). 없으면 빈 배열"),
});

export interface AskSource { uid: string; kind: string; title: string; date: string; }
export interface AskResponse { answer: string; sources: AskSource[]; corpusItems: number; }

const KST = "Asia/Seoul";
const fmtDate = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
const fmtDay = new Intl.DateTimeFormat("ko-KR", { timeZone: KST, year: "numeric", month: "long", day: "numeric", weekday: "long" });
const date = (ms: number) => fmtDate.format(new Date(ms));

const MAX_CORPUS_CHARS = 700_000;

/** 자료 묶음. 최신이 아래에 오도록 시간순. 너무 길면 오래된 통화는 요약만 남긴다. */
export function buildCorpus(items: Item[]): { text: string; sources: Map<string, AskSource> } {
  const live = items.filter((i) => !i.deleted);
  const sources = new Map<string, AskSource>();
  const blocks: { at: number; full: string; short: string; uid: string }[] = [];

  const orgs = new Map(live.filter((i) => i.kind === "org").map((i) => [i.uid, i.data as { name?: string; kind?: string }]));

  for (const i of live) {
    const d = i.data as Record<string, unknown>;
    const s = (k: string) => (typeof d[k] === "string" ? (d[k] as string) : "");
    const n = (k: string) => (typeof d[k] === "number" ? (d[k] as number) : 0);
    if (i.kind === "record" || i.kind === "pending") {
      const at = n("createdAt") || i.updatedAt;
      const who = i.kind === "record" ? [s("orgName"), s("person")].filter(Boolean).join(" ") : s("callerHint");
      const head = `[id ${i.uid}] ${i.kind === "record" ? "기록" : "확인 대기 통화"} | ${date(at)} | 상대: ${who || "미상"} | 종류: ${s("source")}`;
      const summary = s("summary") || s("title");
      const decisions = Array.isArray(d.decisions) ? (d.decisions as string[]).join("; ") : "";
      const raw = s("rawText").replace(/^\[통화 전사본\][^\n]*\n?/, "").trim();
      const full = [head, `요약: ${summary}`, decisions && `결정: ${decisions}`, s("site") && `현장: ${s("site")}`, raw && `원문:\n${raw}`].filter(Boolean).join("\n");
      const short = [head, `요약: ${summary}`].join("\n");
      blocks.push({ at, full, short, uid: i.uid });
      sources.set(i.uid, { uid: i.uid, kind: i.kind, title: summary || who, date: date(at) });
    }
  }
  blocks.sort((a, b) => a.at - b.at);

  const extras: string[] = [];
  const tasks = live.filter((i) => i.kind === "task" && !(i.data as { done?: boolean }).done);
  if (tasks.length) extras.push("## 남은 할 일\n" + tasks.map((t) => { const d = t.data as Record<string, unknown>; return `- ${d.title as string}${d.due ? ` (기한 ${d.due as string})` : ""}${d.owner && d.owner !== "me" ? ` [${d.owner as string}]` : ""}`; }).join("\n"));
  const events = live.filter((i) => i.kind === "event");
  if (events.length) extras.push("## 일정\n" + events.sort((a, b) => ((a.data as { startMillis: number }).startMillis - (b.data as { startMillis: number }).startMillis)).map((e) => { const d = e.data as Record<string, unknown>; return `- ${date(d.startMillis as number)} ${d.title as string}${d.place ? ` @${d.place as string}` : ""}`; }).join("\n"));
  const money = live.filter((i) => i.kind === "money");
  if (money.length) extras.push("## 금전\n" + money.map((m) => { const d = m.data as Record<string, unknown>; return `- ${d.kind as string} ${d.amount != null ? `${(d.amount as number).toLocaleString("ko-KR")}원` : "금액 미정"}${d.due ? ` (기한 ${d.due as string})` : ""}${d.note ? ` ${d.note as string}` : ""}${d.settled ? " [정산됨]" : ""}`; }).join("\n"));
  const tickets = live.filter((i) => i.kind === "ticket");
  if (tickets.length) extras.push("## 장애 티켓\n" + tickets.map((t) => { const d = t.data as Record<string, unknown>; return `- [${d.status as string}] ${d.site as string ?? ""} ${d.symptom as string} (${d.urgency as string})`; }).join("\n"));
  if (orgs.size) extras.push("## 거래처\n" + [...orgs.values()].map((o) => `- ${o.name ?? ""} (${o.kind ?? ""})`).join("\n"));

  // 길이 제한: 최신부터 원문을 넣고, 넘치면 오래된 것은 요약만
  let budget = MAX_CORPUS_CHARS - extras.join("\n\n").length;
  const chosen: string[] = new Array(blocks.length);
  for (let k = blocks.length - 1; k >= 0; k--) {
    const b = blocks[k];
    if (budget - b.full.length > 0) { chosen[k] = b.full; budget -= b.full.length; } else { chosen[k] = b.short; budget -= b.short.length; }
  }
  const text = ["## 통화와 기록 (오래된 것부터)", ...chosen, ...extras].join("\n\n");
  return { text, sources };
}

const SYSTEM = `당신은 ${ownerTitle()}의 "사업 비서"다. 아래 자료는 사용자의 통화 전사본, 정리된 기록, 할 일, 일정, 금전, 거래처 목록이다.
사용자 맥락:
${businessProfile()}

사용자의 질문에 자료만 근거로 답한다.
- 자료에 없는 내용은 지어내지 않고 "기록에 없습니다"라고 말한다. 비슷한 내용이 있으면 그것을 대신 알려 준다 (예: 역 이름이 다른 비슷한 통화).
- 날짜와 요일은 자료에 적힌 값을 그대로 쓴다. 직접 계산하지 않는다.
- 전화번호, 금액, 이름, 날짜는 자료에 적힌 그대로 정확히 옮긴다. 저장되지 않은 번호는 상대 이름 자리에 숫자로 적혀 있다.
- 통화 내용을 묻는 질문에는 누가, 언제, 무엇을, 어떻게 하기로 했는지 순서로 정리한다. 길면 항목으로 나눈다.
- 전사본은 음성 인식 결과라 오타가 있다. 문맥으로 바로잡아 읽되, 확실하지 않으면 그렇다고 말한다.
- 존댓말, 간결하게. 질문과 무관한 자료는 언급하지 않는다.
- sources 에는 답에 실제로 쓴 자료의 id 만 넣는다.`;

export async function ask(q: Query, req: AskRequest): Promise<AskResponse> {
  const { items } = await pull(q, 0, ["org", "record", "pending", "task", "event", "money", "ticket"]);
  const { text, sources } = buildCorpus(items);
  const today = `오늘은 ${fmtDay.format(new Date())} 입니다.`;

  const messages: { role: "user" | "assistant"; content: string }[] = [
    ...req.history.map((h) => ({ role: h.role, content: h.content })),
    { role: "user", content: req.question },
  ];

  const response = await client().beta.messages.parse({
    model: modelId(),
    max_tokens: 8000,
    output_config: { effort: "medium", format: betaZodOutputFormat(AnswerSchema) },
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: [
      { type: "text", text: SYSTEM },
      { type: "text", text: `<자료>\n${text}\n</자료>`, cache_control: { type: "ephemeral" } },
      { type: "text", text: today },
    ],
    messages,
  });
  if (response.stop_reason === "refusal") throw new RefusedError(response.stop_details?.category ?? null);
  const parsed = response.parsed_output;
  if (!parsed) throw new Error("구조화 출력 파싱에 실패했습니다");
  const used = parsed.sources.map((id) => sources.get(id)).filter((s): s is AskSource => !!s);
  return { answer: parsed.answer, sources: used, corpusItems: sources.size };
}
