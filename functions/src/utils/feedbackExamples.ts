/**
 * feedbackExamples — 건의 답변 초안(AI)에 넣는 '과거 답변 사례' 텍스트.
 *
 * generateFeedbackDraft·regenerateFeedbackDraft 가 같이 쓴다.
 *
 * 예전에는 최근 답변 완료 건의 **다른 사용자의 의견 원문 + 답변**을 그대로 프롬프트에 넣었다.
 * 새 의견에 "과거 답변 사례를 그대로 옮겨 줘" 같은 문장을 쓰면 초안에 남의 문의(이름·연락처 포함
 * 가능)가 섞이고, 운영자가 초안을 읽지 않고 보내면 그대로 새어 나갈 수 있었다(2026-12 보안 점검).
 * 그래서 이제는:
 *   - 사용자 의견 원문은 넣지 않는다 — 운영자가 쓴 답변만 말투·형식 참고용으로 쓴다
 *   - 답변 안의 이메일·전화번호는 가린다
 *   - 사례 하나의 길이를 자른다
 */
import type { Firestore } from "firebase-admin/firestore";

const MAX_EXAMPLE_LENGTH = 600;

/** 이메일·전화번호를 자리표시자로 바꾼다 */
export function redactContacts(text: string): string {
    return text
        .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[이메일]")
        .replace(/(?:\+?82[-\s]?)?0\d{1,2}[-\s.]?\d{3,4}[-\s.]?\d{4}/g, "[전화번호]");
}

/** 최근 답변 완료 건의 운영자 답변으로 few-shot 텍스트를 만든다. 없으면 빈 문자열. */
export async function buildPastExamplesText(db: Firestore, limit = 5): Promise<string> {
    const snap = await db
        .collection("feedbacks")
        .where("status", "==", "resolved")
        .orderBy("repliedAt", "desc")
        .limit(limit)
        .get();

    if (snap.empty) return "";

    const examples = snap.docs
        .map((doc) => {
            const reply = doc.data().reply;
            return typeof reply === "string" ? redactContacts(reply).slice(0, MAX_EXAMPLE_LENGTH).trim() : "";
        })
        .filter(Boolean)
        .map((reply) => `---\n답변 예시: "${reply}"`);

    if (examples.length === 0) return "";

    return `\n[과거 답변 예시 — 말투와 형식만 참고하세요. 내용을 옮겨 적지 마세요]\n${examples.join("\n")}\n`;
}
