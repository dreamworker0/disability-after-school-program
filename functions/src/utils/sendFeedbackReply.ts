/**
 * sendFeedbackReply — 슈퍼관리자가 피드백에 답변을 발송
 *
 * onCall 함수 (슈퍼관리자 전용).
 * 답변을 Firestore에 저장하고 질문자에게 전달한다.
 *  - 로그인 사용자의 건의: FCM 푸시 + 앱 내 알림(알림함)
 *  - 비로그인 공개 문의(authorUid "public-inquiry"): 문의 때 남긴 이메일로 답변 메일
 *    (가입한 계정이 없어 푸시·알림함으로는 닿지 않는다. 문의 화면이 "남겨주신 이메일로 답변해 드립니다"라고 약속한다)
 *
 * 답변은 운영자가 마크다운으로 쓴다. 해석은 프런트와 같은 miniMarkdown(정본 src/lib/miniMarkdown.ts 의 사본)으로 한다.
 *  - 푸시는 서식을 그리지 못하므로 기호를 걷어 낸 평문 미리보기를 보낸다.
 *  - 알림함에는 원문을 두고 화면(MarkdownText)이 그린다.
 *  - 메일은 renderMarkdownEmailHtml 이 글자를 전부 이스케이프해 HTML 로 만든다.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import * as nodemailer from "nodemailer";
import { sendPushToUser, createInAppNotification } from "./sendNotification";
import { markdownPreview, renderMarkdownEmailHtml } from "./miniMarkdown";
import { PUBLIC_INQUIRY_AUTHOR_UID } from "./constants";
import { GMAIL_APP_PASSWORD } from "./secretParams";
import { escapeHtml } from "./escapeHtml";
import { maskEmail } from "./maskPii";

const db = getFirestore();

const REPLY_TITLE = "의견에 답변이 도착했습니다";

/**
 * 공개 문의 답변 메일. 문의 본문은 다시 싣지 않는다 — 받는 주소는 비로그인 문의자가 마음대로 적은 값이라,
 * 남의 주소를 적고 본문에 링크를 심으면 서비스 공식 발신 주소로 그 링크가 나간다(피싱 경로).
 * 메일에 들어가는 글은 운영자가 쓴 답변뿐이다.
 *
 * 실패해도 답변 저장은 이미 끝났으므로 던지지 않고 false 를 돌려준다 —
 * 운영자 화면이 "메일을 보내지 못했다"고 알려 직접 연락하게 한다.
 */
async function sendPublicInquiryReplyEmail(
    to: string,
    userName: string,
    replyText: string,
): Promise<boolean> {
    if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
        console.error("[sendFeedbackReply] GMAIL_USER 또는 GMAIL_APP_PASSWORD 가 없어 답변 메일을 보내지 못했습니다.");
        return false;
    }

    const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: { user: process.env.GMAIL_USER, pass: process.env.GMAIL_APP_PASSWORD },
    });

    try {
        await transporter.sendMail({
            from: `"장애청소년 방과후 교실 기록관리 시스템" <${process.env.GMAIL_USER}>`,
            to,
            subject: "[방과후 교실] 문의하신 내용에 답변드립니다",
            html: `
                <div style="font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                    <div style="background: linear-gradient(135deg, #3B82F6, #2563EB); color: white; padding: 24px; border-radius: 12px 12px 0 0;">
                        <h2 style="margin: 0; font-size: 20px;">💬 문의하신 내용에 답변드립니다</h2>
                    </div>
                    <div style="background: #F8FAFC; padding: 24px; border: 1px solid #E2E8F0; border-top: none; border-radius: 0 0 12px 12px;">
                        <p style="color: #1E293B; font-size: 16px;">안녕하세요, <strong>${escapeHtml(userName || "문의자")}</strong>님.</p>
                        <p style="color: #475569;">장애청소년 방과후 교실 기록관리 시스템에 남겨주신 문의에 답변드립니다.</p>

                        <div style="background: white; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px; margin: 16px 0;">
                            <p style="color: #64748B; font-size: 14px; margin: 0 0 8px; font-weight: bold;">답변</p>
                            <div style="color: #1E293B; font-size: 15px; line-height: 1.6;">${renderMarkdownEmailHtml(replyText)}</div>
                        </div>

                        <p style="color: #475569; font-size: 14px;">더 궁금하신 점은 서비스 화면의 문의하기로 다시 남겨 주세요.</p>
                    </div>
                    <p style="text-align: center; color: #94A3B8; font-size: 12px; margin-top: 16px;">
                        이 메일은 장애청소년 방과후 교실 기록관리 시스템에서 자동 발송되었습니다.
                    </p>
                </div>
            `,
        });
        console.log(`[sendFeedbackReply] 공개 문의 답변 메일 발송: to=${maskEmail(to)}`);
        return true;
    } catch (err: unknown) {
        console.error("[sendFeedbackReply] 공개 문의 답변 메일 발송 실패:", (err as Error).message);
        return false;
    }
}

export const sendFeedbackReply = onCall(
    {
        region: "asia-northeast3",
        timeoutSeconds: 30,
        enforceAppCheck: true,
        secrets: [GMAIL_APP_PASSWORD],
    },
    async (request) => {
        // 1. 인증 확인
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "인증이 필요합니다.");
        }

        // 2. superAdmin 권한 확인
        if (request.auth.token.role !== "superAdmin") {
            throw new HttpsError("permission-denied", "시스템 관리자만 사용할 수 있습니다.");
        }

        // 3. 요청 데이터 검증
        const { feedbackId, replyText } = (request.data ?? {}) as {
            feedbackId?: unknown;
            replyText?: unknown;
        };

        if (typeof feedbackId !== "string" || !feedbackId || typeof replyText !== "string" || !replyText.trim()) {
            throw new HttpsError("invalid-argument", "feedbackId와 replyText가 필요합니다.");
        }
        const reply = replyText.trim();

        // 4. 피드백 문서 조회
        const feedbackRef = db.collection("feedbacks").doc(feedbackId);
        const feedbackDoc = await feedbackRef.get();

        if (!feedbackDoc.exists) {
            throw new HttpsError("not-found", "해당 의견을 찾을 수 없습니다.");
        }

        const feedbackData = feedbackDoc.data()!;

        // 이미 답변 완료된 의견인지 확인
        if (feedbackData.status === "resolved") {
            throw new HttpsError("already-exists", "이미 답변이 발송된 의견입니다.");
        }

        // 5. 답변 저장
        await feedbackRef.update({
            reply,
            repliedAt: FieldValue.serverTimestamp(),
            repliedBy: "superAdmin",
            status: "resolved",
        });

        const targetUid = feedbackData.authorUid || feedbackData.uid;

        // 6-a. 비로그인 공개 문의 — 계정이 없으니 남긴 이메일로 답한다.
        //      예전에는 "public-inquiry" 라는 가짜 UID 로 푸시·알림 문서를 만들어 문의자에게 닿지 않았다.
        if (targetUid === PUBLIC_INQUIRY_AUTHOR_UID) {
            const email = typeof feedbackData.userEmail === "string" ? feedbackData.userEmail.trim() : "";
            if (!email) {
                console.warn(`[sendFeedbackReply] 공개 문의에 이메일이 없음: ${feedbackId}`);
                return { success: true, emailSent: false };
            }
            const emailSent = await sendPublicInquiryReplyEmail(
                email,
                typeof feedbackData.userName === "string" ? feedbackData.userName : "",
                reply,
            );
            return { success: true, emailSent };
        }

        // 6-b. 로그인 사용자의 건의 — 푸시 + 알림함
        if (targetUid) {
            const orgId = feedbackData.organizationId || "";

            await sendPushToUser(targetUid, {
                title: REPLY_TITLE,
                body: markdownPreview(reply, 80),
            });

            // 앱 내 알림 (전체 원문 저장 — 알림함이 서식대로 그린다)
            await createInAppNotification(targetUid, "feedback_reply", REPLY_TITLE, reply, orgId);

            console.log(`[sendFeedbackReply] 답변 발송 완료: ${feedbackId} → ${targetUid}`);
        } else {
            console.warn(`[sendFeedbackReply] 질문자 UID 없음: ${feedbackId}`);
        }

        return { success: true };
    }
);
