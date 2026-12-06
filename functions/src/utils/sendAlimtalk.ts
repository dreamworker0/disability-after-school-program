/**
 * sendAlimtalk — Cafe24 PHP 프록시를 통한 카카오 알림톡 발송 헬퍼
 *
 * Cloud Functions에서 메시지를 구성하고, PHP 프록시는 알리고 API로 패스스루합니다.
 * Node.js의 \n은 확실히 LF(0x0A)이므로 CRLF 문제가 발생하지 않습니다.
 */

import { fetchWithRetry } from "./fetchWithRetry";
import { getServiceUrl } from "./serviceUrls";
import { maskPhone } from "./maskPii";

interface AlimtalkResult {
    success: boolean;
    code?: number;
    message?: string;
}

const SERVICE_URL = getServiceUrl();

// 전화번호는 개인정보 — Cloud Logging 에 평문으로 남기지 않는다 (프로젝트 Viewer 도 로그 열람 가능).
// 마스킹 구현은 utils/maskPii.ts 로 공용화했다 (Discord 웹훅 등 다른 외부 채널과 동일 규칙 적용).

/**
 * 승인 알림톡 발송 (Cafe24 프록시 경유)
 */
export async function sendApprovalAlimtalk(
    phone: string,
    name: string,
    centerName: string,
    inviteCode: string
): Promise<AlimtalkResult> {
    const proxyUrl = process.env.ALIMTALK_PROXY_URL;
    const proxyToken = process.env.ALIMTALK_PROXY_TOKEN;

    if (!proxyUrl || !proxyToken) {
        console.error("[Alimtalk] ❌ 프록시 환경변수가 설정되지 않았습니다.");
        return { success: false, message: "프록시 환경변수 미설정" };
    }

    // 전화번호 하이픈 제거
    const cleanPhone = phone.replace(/-/g, "");

    // 서비스 링크 (초대코드 포함)
    const serviceLink = `${SERVICE_URL}?code=${inviteCode}`;

    // 메시지 본문 구성 (Node.js \n = 확실한 LF)
    const message = [
        `안녕하세요. ${name}님!`,
        `${centerName}에서 신청해주셔서 감사합니다.`,
        "",
        "아래 정보를 사용하여 기관관리자로 등록해주세요.",
        `서비스 링크 : ${serviceLink}`,
        "로그인 방법 : 구글 계정으로 로그인",
        `초대 코드 : ${inviteCode}`,
        "",
        "안내사항",
        "- 이 초대 코드로 처음 등록하는 Google 계정이 기관관리자로 등록됩니다.",
        "- 초대 코드는 안전하게 보관해주세요.",
    ].join("\n");

    // 알리고 API 파라미터 (PHP에서 인증 정보 추가)
    // UJ_8524 "장애청소년방과후교실기록관리 링크와 초대코드" (2026-07-28 등록) — 버튼 없음, button_1 미포함.
    // 위 message 본문은 등록 템플릿과 문자 단위로 일치함을 확인했다. 한 글자라도 바꾸면 발송이 반려된다.
    const aligoParams: Record<string, string> = {
        tpl_code: "UJ_8524",
        receiver_1: cleanPhone,
        recvname_1: name,
        subject_1: "장애청소년 방과후교실 기록관리",
        emtitle_1: "기관 신청이 승인됐습니다.",
        message_1: message,
    };

    try {
        const response = await fetchWithRetry(proxyUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-API-Token": proxyToken,
            },
            body: JSON.stringify({ aligo_params: aligoParams }),
            timeoutMs: 8000, // 넉넉하게 8초 타임아웃
            // 발송 POST는 비멱등 — 프록시가 이미 Aligo로 전달한 뒤 응답만 늦어도
            // 재시도하면 사용자에게 같은 알림톡이 중복 발송된다. 재시도 금지.
            retries: 0,
        });

        const rawResult = await response.json() as Record<string, unknown>;
        const result: AlimtalkResult = {
            success: Boolean(rawResult.success),
            code: typeof rawResult.code === 'number' ? rawResult.code : undefined,
            message: typeof rawResult.message === 'string' ? rawResult.message : undefined,
        };
        console.log(`[Alimtalk] 프록시 응답: ${JSON.stringify(result)}`);

        if (result.success) {
            console.log(`[Alimtalk] ✅ 알림톡 발송 성공: ${maskPhone(phone)}`);
        } else {
            console.error(`[Alimtalk] ❌ 알림톡 발송 실패: code=${result.code}, message=${result.message}`);
        }

        return result;
    } catch (err: unknown) {
        console.error("[Alimtalk] ❌ 프록시 호출 중 예외:", (err as Error).message);
        return { success: false, message: (err as Error).message };
    }
}

/**
 * 기관 신청 반려 알림톡 발송 (Cafe24 프록시 경유)
 *
 * @param appliedAt 신청일자 — 등록 템플릿의 #{신청일자} 자리. 표시용 문자열로 이미 포맷된 값을 넘긴다.
 * @param reason    반려 사유 — 등록 템플릿의 #{반려사유} 자리. 빈 문자열이면 발송하지 않는다.
 */
export async function sendRejectionAlimtalk(
    phone: string,
    name: string,
    centerName: string,
    appliedAt: string,
    reason: string
): Promise<AlimtalkResult> {
    const proxyUrl = process.env.ALIMTALK_PROXY_URL;
    const proxyToken = process.env.ALIMTALK_PROXY_TOKEN;

    if (!proxyUrl || !proxyToken) {
        console.error("[Alimtalk] ❌ 프록시 환경변수가 설정되지 않았습니다.");
        return { success: false, message: "프록시 환경변수 미설정" };
    }

    // 사유 없이 반려 안내만 보내면 신청자가 무엇을 고쳐야 할지 알 수 없다.
    // 템플릿 본문이 "아래와 같은 사유로" 라고 단언하므로 빈 사유는 발송하지 않는다.
    if (!reason.trim()) {
        console.warn("[Alimtalk] 반려 사유가 비어 있어 반려 알림톡을 건너뜁니다.");
        return { success: false, message: "반려 사유 없음" };
    }

    // 전화번호 하이픈 제거
    const cleanPhone = phone.replace(/-/g, "");

    // 메시지 본문 구성 (Node.js \n = 확실한 LF)
    // ⚠️ "■ 반려 사유: " 의 콜론 뒤 공백은 등록 템플릿에 있는 문자다. 지우면 발송이 거부된다.
    const message = [
        `안녕하세요, ${name}님.`,
        "장애청소년 방과후교실관리 프로그램에 신청하신 기관 등록이 아래와 같은 사유로 반려되었습니다.",
        "내용을 확인하신 후 정보를 수정하여 다시 신청해 주시기 바랍니다.",
        `■ 신청 기관: ${centerName}`,
        `■ 신청 일자: ${appliedAt}`,
        "■ 반려 사유: ",
        reason,
    ].join("\n");

    // UJ_8986 "장애청소년방과후교실관리 기관 신청 반려 안내2" — 버튼 없음, button_1 미포함.
    // 위 message 본문은 등록 템플릿과 문자 단위로 일치함을 확인했다. 한 글자라도 바꾸면 발송이 반려된다.
    const aligoParams: Record<string, string> = {
        tpl_code: "UJ_8986",
        receiver_1: cleanPhone,
        recvname_1: name,
        subject_1: "장애청소년방과후교실관리 프로그램",
        emtitle_1: "기관 신청 결과 안내",
        message_1: message,
    };

    try {
        const response = await fetchWithRetry(proxyUrl, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-API-Token": proxyToken,
            },
            body: JSON.stringify({ aligo_params: aligoParams }),
            timeoutMs: 8000,
            // 승인 알림톡과 동일 — 발송 POST 는 비멱등이므로 재시도 금지 (중복 발송 방지).
            retries: 0,
        });

        const rawResult = await response.json() as Record<string, unknown>;
        const result: AlimtalkResult = {
            success: Boolean(rawResult.success),
            code: typeof rawResult.code === 'number' ? rawResult.code : undefined,
            message: typeof rawResult.message === 'string' ? rawResult.message : undefined,
        };
        console.log(`[Alimtalk] 반려 알림톡 프록시 응답: ${JSON.stringify(result)}`);

        if (result.success) {
            console.log(`[Alimtalk] ✅ 반려 알림톡 발송 성공: ${maskPhone(phone)}`);
        } else {
            console.error(`[Alimtalk] ❌ 반려 알림톡 발송 실패: code=${result.code}, message=${result.message}`);
        }

        return result;
    } catch (err: unknown) {
        console.error("[Alimtalk] ❌ 반려 알림톡 프록시 호출 중 예외:", (err as Error).message);
        return { success: false, message: (err as Error).message };
    }
}
