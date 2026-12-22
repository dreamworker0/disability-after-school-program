/**
 * notifyNewApplication — 기관 신청 시 슈퍼관리자에게 이메일 알림 및 디스코드 알림
 */
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import * as nodemailer from "nodemailer";
import { escapeDiscordMarkdown, sendDiscordAlert } from "./discord";
import { ALIMTALK_PROXY_TOKEN, GMAIL_APP_PASSWORD } from "./secretParams";
import { getServiceUrl } from "./serviceUrls";
import { maskEmail, maskName, maskPhone } from "./maskPii";
import { escapeHtml } from "./escapeHtml";
import { sendRejectionAlimtalk } from "./sendAlimtalk";

// 디스코드 웹훅 채널은 다른 서비스(장애인주간활동) 알림과 함께 쓰므로 어떤 프로그램 신청인지 본문에 명시한다.
const SERVICE_LABEL = "장애청소년 방과후교실 프로그램";

function createTransporter() {
    return nodemailer.createTransport({
        service: "gmail",
        auth: {
            user: process.env.GMAIL_USER,
            pass: process.env.GMAIL_APP_PASSWORD,
        },
    });
}

export const notifyNewApplication = onDocumentWritten(
    // 반려 시 신청자에게 알림톡을 보내므로 ALIMTALK_PROXY_TOKEN 도 마운트해야 한다.
    // 누락하면 헬퍼가 "프록시 환경변수 미설정"으로 조용히 실패한다.
    { document: "organizations/{orgId}", secrets: [GMAIL_APP_PASSWORD, ALIMTALK_PROXY_TOKEN] },
    async (event) => {
        const before = event.data?.before.data();
        const after = event.data?.after.data();
        
        if (!after) return; // 데이터가 완전히 삭제된 경우 무시

        const orgId = event.params.orgId;
        const orgName = (after.name as string) || "이름 없음";
        const applicantName = (after.applicantName as string) || "이름 없음";
        const orgEmail = (after.applicantEmail as string) || "이메일 없음";
        const orgPhone = (after.applicantPhone as string) || "전화번호 없음";

        // Discord 웹훅은 국외(미국) 채널이고 메시지가 채널에 무기한 남으므로 평문 PII 를 보내지 않는다.
        // 운영자가 승인 처리에 필요한 전체 정보는 아래 운영자 이메일 알림과 관리자 대시보드에 있다.
        const maskedApplicantName = after.applicantName ? maskName(after.applicantName as string) : "이름 없음";
        const maskedOrgEmail = after.applicantEmail ? maskEmail(after.applicantEmail as string) : "이메일 없음";
        const maskedOrgPhone = after.applicantPhone ? maskPhone(after.applicantPhone as string) : "전화번호 없음";
        // Discord 용 — 신청자·기관 admin 이 쓴 글이라 마크다운 링크 위장을 막는다(utils/discord.ts)
        const discordOrgName = escapeDiscordMarkdown(orgName);
        const discordApplicantName = escapeDiscordMarkdown(maskedApplicantName);
        const applicationsUrl = `${getServiceUrl()}/super-admin/applications`;

        const isNewApplication = (!before && after.status === "pending") || (before?.status !== "pending" && after.status === "pending");
        // 반려·승인·탈퇴는 **기존 문서의 상태 전이**일 때만 알린다. 생성 시점부터 rejected/approved 인
        // 문서는 정상 흐름(submitOrgApplication 은 항상 pending 으로 만든다)에서 나오지 않는다.
        // 예전에는 클라이언트가 status:'rejected' + 임의 applicantPhone·사유로 문서를 만들어
        // 공식 발신번호의 반려 알림톡을 임의 번호로 보낼 수 있었다(firestore.rules 에서 생성도 막았다).
        const isTransition = before !== undefined;
        const isRejected = isTransition && before?.status !== "rejected" && after.status === "rejected";
        const isApproved = isTransition && before?.status !== "approved" && after.status === "approved";
        const isWithdrawn = isTransition && before?.status !== "withdrawn" && after.status === "withdrawn";

        // 탈퇴 사유 코드 → 한글 라벨 (src/lib/constants.ts ORG_WITHDRAWAL_REASONS 와 동기 유지)
        const WITHDRAWAL_REASON_LABELS: Record<string, string> = {
            service_inconvenience: "서비스 이용 불편",
            org_closed: "기관 폐업/사업 종료",
            moved_to_other: "타 서비스로 이전",
            temporary_stop: "일시 중단 (추후 재이용)",
            etc: "기타",
        };

        // 1. 신규 기관 신청
        if (isNewApplication) {
            // 디스코드 알림
            await sendDiscordAlert({
                title: `🏢 🆕 새 기관 신청 접수 (방과후교실)`,
                description: `**${discordOrgName}** (신청자: ${discordApplicantName}) 기관이 **${SERVICE_LABEL}** 사용 신청을 했습니다.\n` +
                    `전체 신청 내용 확인 및 승인: ${applicationsUrl}`,
                color: 3447003, // 파란색 계열
                fields: [
                    { name: "신청자 연락처", value: maskedOrgPhone, inline: true },
                    { name: "기관 이메일", value: maskedOrgEmail, inline: true }
                ]
            }).catch(e => console.error("Discord alert error:", e));

            // 기존 이메일 알림 로직
            if (!process.env.GMAIL_USER || !process.env.GMAIL_APP_PASSWORD) {
                console.error("GMAIL_USER 또는 GMAIL_APP_PASSWORD 환경변수가 설정되지 않았습니다.");
                return;
            }

            const appliedAt = after.createdAt
                ? new Date((after.createdAt as { seconds: number }).seconds * 1000).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })
                : new Date().toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });

            // 수신자는 환경변수로 설정 (functions/.env / CI ENV_FILE 시크릿의 NEW_ORG_ALERT_EMAIL).
            // 하드코딩 폴백 제거: 미설정 시 개인 이메일로 신청자 PII 가 유출되지 않도록 이메일 발송을 건너뛴다.
            const adminEmail = process.env.NEW_ORG_ALERT_EMAIL;
            if (!adminEmail) {
                console.error("NEW_ORG_ALERT_EMAIL 환경변수가 설정되지 않아 신규 기관 이메일 알림을 건너뜁니다.");
                return;
            }

            const mailOptions = {
                from: `"장애청소년 방과후 교실 기록관리 시스템" <${process.env.GMAIL_USER}>`,
                to: adminEmail,
                subject: `[방과후 교실] 새 기관 신청: ${orgName}`,
                html: `
                    <div style="font-family: 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
                        <div style="background: linear-gradient(135deg, #3B82F6, #2563EB); color: white; padding: 24px; border-radius: 12px 12px 0 0;">
                            <h2 style="margin: 0; font-size: 20px;">🏢 새 기관 신청이 접수되었습니다</h2>
                        </div>
                        <div style="background: #F8FAFC; padding: 24px; border: 1px solid #E2E8F0; border-top: none; border-radius: 0 0 12px 12px;">
                            <table style="width: 100%; border-collapse: collapse;">
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #64748B; width: 100px;">기관명</td>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; font-weight: 600; color: #1E293B;">${escapeHtml(orgName)}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #64748B;">신청자</td>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #1E293B;">${escapeHtml(applicantName)}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #64748B;">이메일</td>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #1E293B;">${escapeHtml(orgEmail)}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #64748B;">연락처</td>
                                    <td style="padding: 12px 0; border-bottom: 1px solid #E2E8F0; color: #1E293B;">${escapeHtml(orgPhone)}</td>
                                </tr>
                                <tr>
                                    <td style="padding: 12px 0; color: #64748B;">신청일시</td>
                                    <td style="padding: 12px 0; color: #1E293B;">${appliedAt}</td>
                                </tr>
                            </table>
                            <div style="margin-top: 20px; text-align: center;">
                                <a href="${getServiceUrl()}/super-admin/applications"
                                   style="display: inline-block; background: #3B82F6; color: white; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 600;">
                                    신청 관리 페이지로 이동
                                </a>
                            </div>
                        </div>
                        <p style="text-align: center; color: #94A3B8; font-size: 12px; margin-top: 16px;">
                            이 메일은 장애청소년 방과후 교실 기록관리 시스템에서 자동 발송되었습니다.
                        </p>
                    </div>
                `,
            };

            try {
                const transporter = createTransporter();
                await transporter.sendMail(mailOptions);
                console.log(`신청 알림 이메일 전송 완료: org=${orgId}`);
            } catch (err: unknown) {
                console.error("신청 알림 이메일 전송 실패:", (err as Error).message);
            }
        } 
        
        // 2. 기관 승인 보류(거절) 알림
        else if (isRejected) {
            // 수동 거절은 슈퍼관리자가 입력한 rejectionReason 을, AI 자동 거부는 aiVerifyDetail.reason 을 쓴다.
            const aiDetail = after.aiVerifyDetail as { reason?: unknown } | undefined;
            const manualReason = (after.rejectionReason as string) || "";
            const reason = manualReason || aiDetail?.reason || "알수없는 사유 또는 수동 반려";

            await sendDiscordAlert({
                title: `⛔ 🏢 기관 신청 보류(거절) (방과후교실)`,
                description: `**${discordOrgName}** 기관의 ${SERVICE_LABEL} 가입 신청이 보류되었습니다.\n\n**사유**: ${escapeDiscordMarkdown(String(reason))}`,
                color: 15158332, // 빨간색 계열
                fields: [
                    { name: "신청자", value: discordApplicantName, inline: true }
                ]
            }).catch(e => console.error("Discord alert error:", e));

            // 신청자에게 반려 안내 알림톡 발송 (UJ_8986).
            // 알림 발송은 부가 작업이므로 실패해도 반려 처리 자체는 되돌리지 않는다.
            const applicantPhone = after.applicantPhone as string | undefined;
            // 신청자에게 나가는 문구는 superAdmin 이 rejectionReason 에 직접 쓴 사유만 쓴다.
            // aiVerifyDetail.reason 은 현재 서버가 쓰지 않는 레거시 필드라 출처를 보장할 수 없다
            // (운영자용 Discord 에는 참고로 남긴다).
            const hasRealReason = Boolean(manualReason);
            if (!applicantPhone) {
                console.warn(`[Alimtalk] 신청자 전화번호가 없어 반려 알림톡을 건너뜁니다: org=${orgId}`);
            } else if (!hasRealReason) {
                // 폴백 문구("알수없는 사유…")는 운영자용이다. 신청자에게 보내면 무엇을 고칠지 알 수 없다.
                console.warn(`[Alimtalk] 반려 사유가 없어 반려 알림톡을 건너뜁니다: org=${orgId}`);
            } else {
                const appliedAt = after.createdAt
                    ? new Date((after.createdAt as { seconds: number }).seconds * 1000)
                        .toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })
                    : "-";
                const result = await sendRejectionAlimtalk(
                    applicantPhone,
                    (after.applicantName as string) || orgName,
                    orgName,
                    appliedAt,
                    manualReason
                );
                if (!result.success) {
                    console.error(`[Alimtalk] 반려 알림톡 발송 실패: org=${orgId}, message=${result.message}`);
                }
            }
        }

        // 3. 기관 승인 완료 알림
        else if (isApproved) {
            await sendDiscordAlert({
                title: `🎉 🏢 기관 가입 승인 완료 (방과후교실)`,
                description: `**${discordOrgName}** 기관이 ${SERVICE_LABEL} 계정을 성공적으로 발급받았습니다.`,
                color: 5763719, // 녹색 계열 (Success)
                fields: [
                    { name: "신청자", value: discordApplicantName, inline: true }
                ]
            }).catch(e => console.error("Discord alert error:", e));
        }

        // 4. 기관 자진 탈퇴 알림 (이탈 추적)
        else if (isWithdrawn) {
            const reasonCode = (after.withdrawalReason as string) || "etc";
            const reasonLabel = WITHDRAWAL_REASON_LABELS[reasonCode] || reasonCode;
            const reasonDetail = (after.withdrawalReasonDetail as string) || "";
            await sendDiscordAlert({
                title: `👋 🏢 기관 자진 탈퇴 (방과후교실)`,
                description: `**${discordOrgName}** 기관이 ${SERVICE_LABEL}을 자진 탈퇴했습니다.\n\n**사유**: ${escapeDiscordMarkdown(reasonLabel)}` +
                    (reasonDetail ? `\n**상세**: ${escapeDiscordMarkdown(reasonDetail)}` : ""),
                color: 15105570, // 주황색 계열
                fields: [
                    { name: "탈퇴 기관", value: discordOrgName, inline: true }
                ]
            }).catch(e => console.error("Discord alert error:", e));
        }
    }
);
