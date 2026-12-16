import { initializeApp } from "firebase-admin/app";
import { setGlobalOptions } from "firebase-functions/v2";

// 시스템 전역 옵션 - 유휴 리소스 절감 및 불필요한 과금 방지
// concurrency: 가벼운 callable/trigger 기본값. 메모리 무거운 함수(OCR 등)는 개별 override.
setGlobalOptions({
    maxInstances: 50,
    memory: "256MiB",
    timeoutSeconds: 120,
    region: "asia-northeast3",
    concurrency: 15
});

// Firebase Admin 초기화 (모든 다른 모듈보다 먼저 실행되어야 함)
initializeApp();

// Sentry 에러 모니터링 초기화 (initializeApp 이후에 로드)
import "./utils/sentry";

// =======================
// 1. API (Callable / HTTP)
// =======================
export { ocrDocument } from "./api/ocrDocument";
export { holidayProxy } from "./api/holidayProxy";
export { disableUser } from "./api/disableUser";
export { restoreUser } from "./api/restoreUser";
export { reactivateUser } from "./api/reactivateUser";
export { regenerateInviteCode } from "./api/regenerateInviteCode";
export { joinOrganization } from "./api/joinOrganization";
export { withdrawOrganization } from "./api/withdrawOrganization";
export { purgeOrganization } from "./api/purgeOrganization";
export { askAI } from "./api/askAI";
export { submitOrgApplication } from "./api/submitOrgApplication";
export { submitPublicFeedback } from "./api/submitPublicFeedback";
export { generateFeedbackDraft } from "./api/generateFeedbackDraft";
export { regenerateFeedbackDraft } from "./api/regenerateFeedbackDraft";
export { createOrder } from "./api/createOrder";
export { confirmPayment } from "./api/confirmPayment";

// =======================
// 2. Triggers (Firestore / Auth)
// =======================
export { setCustomClaims } from "./triggers/setCustomClaims";
export { trackFirstEmployee } from "./triggers/trackFirstEmployee";
export { cleanupUserReferences } from "./triggers/cleanupUserReferences";
export { notifyRoleChange } from "./triggers/notifyRoleChange";
export { autoApproveOrgApplication } from "./triggers/autoApproveOrgApplication";

// =======================
// 3. Scheduler
// =======================
export { syncHolidaysScheduled } from "./scheduler/syncHolidays";
export { backupFirestore } from "./scheduler/backupFirestore";
export { autoPurgeOrgs } from "./scheduler/autoPurgeOrgs";
export { cleanupCertificateImages } from "./scheduler/cleanupCertificateImages";
export { cleanupOrphanFeedbackImages } from "./scheduler/cleanupOrphanFeedbackImages";
export { cleanupRateLimits } from "./scheduler/cleanupRateLimits";
export { computeDashboardStats } from "./scheduler/computeDashboardStatsScheduler";
export { auditOrphanReferences } from "./scheduler/auditOrphanReferences";
export { reconcileRevokedAccess } from "./scheduler/reconcileRevokedAccess";
// Auth 계정 삭제 후 사용자 문서 익명화 — 1세대 onUserDelete 트리거를 대체(Node 24 전환, 2026-12)
export { anonymizeDeletedAuthUsers } from "./scheduler/anonymizeDeletedAuthUsers";

// =======================
// 4. Utils (알림 및 공통 헬퍼)
// =======================
export { sendAdminNotice } from "./utils/sendAdminNotice";
export { sendApprovalEmail } from "./utils/sendApprovalEmail";
export { sendManualApprovalAlimtalk } from "./utils/sendManualApprovalAlimtalk";
export { notifyNewApplication } from "./utils/notifyNewApplication";
export { sendFeedbackReply } from "./utils/sendFeedbackReply";

// =======================
// 5. Caching
// =======================
export { refreshDashboardStats } from "./caching/refreshDashboardStats";

