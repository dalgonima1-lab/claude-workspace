import { test } from "node:test";
import assert from "node:assert/strict";
import { buildCorpus } from "../lib/ask.js";

test("자료 묶음: 기록과 대기 통화가 시간순으로, id 머리와 원문이 들어간다", () => {
  const { text, sources } = buildCorpus([
    { kind: "pending", uid: "p1", updatedAt: 2, deleted: false, data: { createdAt: 1765080000000, source: "call", callerHint: "통화 01043632022", title: "철산역 누수", rawText: "[통화 전사본] 상대: 통화 01043632022\n누수로 단말기가 동작을 안 해요" } },
    { kind: "record", uid: "r1", updatedAt: 1, deleted: false, data: { createdAt: 1764000000000, source: "call", orgName: "알트에이", person: "이 팀장", summary: "제어기 준비", decisions: ["내일 지참"], rawText: "원문" } },
    { kind: "pending", uid: "x", updatedAt: 1, deleted: true, data: { createdAt: 1, title: "지워진 것" } },
    { kind: "task", uid: "t1", updatedAt: 1, deleted: false, data: { title: "잔금 확인", done: false, owner: "me", due: "2026-12-12" } },
  ]);
  assert.ok(text.indexOf("[id r1]") < text.indexOf("[id p1]"));
  assert.ok(text.includes("누수로 단말기가 동작을 안 해요"));
  assert.ok(!text.includes("[통화 전사본]"));
  assert.ok(!text.includes("지워진 것"));
  assert.ok(text.includes("## 남은 할 일") && text.includes("잔금 확인"));
  assert.equal(sources.get("p1")?.kind, "pending");
  assert.equal(sources.size, 2);
});
