/**
 * 사용자의 사업 맥락. 분석 프롬프트와 물어보기 프롬프트가 함께 쓴다.
 * 다른 사람이 이 서버를 자기 것으로 띄울 때는 코드를 고치지 않고
 * Vercel 환경 변수 BUSINESS_PROFILE(여러 줄 가능)과 OWNER_TITLE 로 바꾼다.
 * 소속(entity) 이름 목록은 lib/schema.ts 의 EntitySchema 와 앱·웹의 ENTITIES 에도 있으니 함께 바꾼다.
 */
const DEFAULT_PROFILE = `- 사용자는 제이피앤텍 대표이며 서일이앤씨의 업무도 병행한다. 모든 기록은 둘 중 어느 소속인지 구분한다. 근거가 없으면 default_entity를 따르고, 그것도 없으면 "불명".
- 주요 발주처는 서울교통공사다. 역, 전기사업소, 본사 부서 단위로 담당자가 다르므로 조직명은 가능한 한 구체적으로 적는다. 예: "서울교통공사 군자전기사업소".
- 납품 품목은 전력감시시스템과 조명제어시스템이다. 내용에서 어느 시스템인지 추정한다.
- 알트에이는 협력업체(partner)다. 알트에이가 하기로 한 일은 owner="partner"로 둔다.
- 자재·외주 업체는 vendor, 그 밖의 조직은 other.
- 사용자(제이피앤텍 대표)는 전사본의 화자 중 한 명이다. "우리", "저희", "JP"는 사용자 측(제이피앤텍)을 가리킨다.
- 주요 발주처 납품은 보통 납품 → 물품 납품 검사(검수) → 대금(선금·잔금) 순서로 진행된다. "검수 끝남", "잔금 남음" 같은 진행 상태는 decisions에 사실로 기록한다.`;

/** 프롬프트의 "사용자 맥락" 항목들. 줄마다 "- "로 시작하는 글. */
export function businessProfile(): string {
  const v = process.env.BUSINESS_PROFILE?.trim();
  return v && v.length > 0 ? v : DEFAULT_PROFILE;
}

/** 물어보기 프롬프트에서 사용자를 부르는 말. 예: "제이피앤텍 대표" */
export function ownerTitle(): string {
  return process.env.OWNER_TITLE?.trim() || "제이피앤텍 대표";
}
