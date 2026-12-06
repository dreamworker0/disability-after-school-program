import { z } from 'zod';
import { timestampSchema } from './common';

export const orgStatusSchema = z.enum(['pending', 'approved', 'rejected', 'deleted', 'withdrawn']);

export const dailyPlanTemplateItemSchema = z.object({
    id: z.string().catch(''),
    name: z.string().catch(''),
    startTime: z.string().catch(''),
    endTime: z.string().catch(''),
});

export const organizationSchema = z.object({
    id: z.string().catch(''),
    name: z.string().catch(''),
    address: z.string().optional().catch(undefined),
    // 주소 지오코딩 좌표 — 슈퍼관리자 대시보드 지도/좌표 등록에서 사용.
    // 문자열 좌표(기존/수동 입력)는 coerce 로 받되, 빈 문자열·null 은 undefined 로 먼저 걸러
    // z.coerce.number 가 0 으로 바꿔 Null Island(0,0)로 저장되는 부작용을 막는다.
    lat: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().optional()).catch(undefined),
    lng: z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().optional()).catch(undefined),
    phone: z.string().optional().catch(undefined),
    representativeName: z.string().optional().catch(undefined),
    adminEmail: z.string().optional().catch(undefined),
    applicantUid: z.string().catch(''),
    applicantEmail: z.string().optional().catch(undefined),
    applicantName: z.string().optional().catch(undefined),
    applicantPhone: z.string().optional().catch(undefined),
    message: z.string().optional().catch(undefined),
    approvalLine: z.array(z.object({ title: z.string().catch('') })).optional().catch(undefined),
    hideApprovalLine: z.boolean().optional().catch(undefined),
    status: orgStatusSchema.catch('pending'),
    /**
     * 슈퍼관리자가 자기 계정으로 운영하는 테스트 기관 표식.
     * 실제 서비스 기관이 아니므로 기관 통계·목록에서 걸러낼 때 이 필드를 쓴다
     * (이름만으로 판별하면 실제 기관이 같은 이름을 쓸 때 오판한다).
     */
    isTestOrg: z.boolean().optional().catch(undefined),
    inviteCode: z.string().optional().catch(undefined),
    uniqueNumber: z.string().optional().catch(undefined),
    uniqueNumberImageUrl: z.string().optional().catch(undefined),
    aiVerified: z.boolean().optional().catch(undefined),
    aiVerifyDetail: z.object({
        documentType: z.string().optional().catch(undefined),
        uniqueNumber: z.string().optional().catch(undefined),
        extractedName: z.string().optional().catch(undefined),
        nameMatch: z.boolean().optional().catch(undefined),
        address: z.string().optional().catch(undefined),
        /** 정규화된 서류 종류·단체 성격 — 접수 게이트(2026-08-13~) 이후 신청분에만 있다 */
        documentCategory: z.string().nullish().catch(undefined),
        entityType: z.string().nullish().catch(undefined),
        rejected: z.boolean().optional().catch(undefined),
        reason: z.string().optional().catch(undefined),
    }).optional().catch(undefined),
    /**
     * 접수 시점 서류 사전 판별 결과 (submitOrgApplication).
     * verdict: 'pass'(비영리 확정) | 'review'(애매 → 수동 검토). 'reject' 는 접수 자체가 막히므로
     * 문서로 남지 않는다. 2026-08-13 이전 신청분·판별 실패 건에는 없다.
     */
    screening: z.object({
        verdict: z.string().optional().catch(undefined),
        code: z.string().optional().catch(undefined),
        checkedAt: timestampSchema.optional().catch(undefined),
    }).optional().catch(undefined),
    /**
     * 약관·개인정보 동의 증빙 (submitOrgApplication 이 서버 시각으로 기록).
     * 2026-07-29 이전 신청분에는 없으므로 optional — 표시하는 쪽에서 '기록 없음'을 다뤄야 한다.
     */
    consents: z.object({
        terms: z.object({
            agreed: z.boolean().catch(false),
            version: z.string().optional().catch(undefined),
            agreedAt: timestampSchema.optional().catch(undefined),
        }).optional().catch(undefined),
        privacy: z.object({
            agreed: z.boolean().catch(false),
            version: z.string().optional().catch(undefined),
            agreedAt: timestampSchema.optional().catch(undefined),
        }).optional().catch(undefined),
    }).optional().catch(undefined),
    createdAt: timestampSchema.optional().catch(undefined),
    approvedAt: timestampSchema.optional().catch(undefined),
    rejectedAt: timestampSchema.optional().catch(undefined),
    /**
     * 반려 사유 — 슈퍼관리자가 거절 시 직접 입력한다. 반려 알림톡(UJ_8986)의 #{반려사유} 자리.
     * AI 자동 거부는 aiVerifyDetail.reason 에 남으므로, 표시·발송 시 이 값을 우선하고 그다음 AI 사유를 쓴다.
     * 2026-08-02 이전 반려분에는 없으므로 optional.
     */
    rejectionReason: z.string().optional().catch(undefined),
    deletedAt: timestampSchema.nullable().optional().catch(null),
    withdrawnAt: timestampSchema.nullable().optional().catch(null),
    withdrawalReason: z.string().optional().catch(undefined),
    withdrawalReasonDetail: z.string().optional().catch(undefined),
    withdrawnBy: z.string().optional().catch(undefined),
    firstEmployeeRegisteredAt: timestampSchema.optional().catch(undefined),
    timeToFirstEmployeeDays: z.number().optional().catch(undefined),
    beneficiaryGroups: z.array(z.string()).optional().catch(undefined),
    groupHistory: z.array(z.object({
        yearMonth: z.string().catch(''),
        groups: z.array(z.string()).catch([]),
    })).optional().catch(undefined),
    departments: z.array(z.string()).optional().catch(undefined),
    /**
     * 운영 순서 가이드가 '핵심 준비 완료'로 판정된 달('YYYY-MM').
     *
     * 기기(localStorage)가 아니라 **기관**에 기록한다 — 준비 완료 여부는 개인 취향이
     * 아니라 조직이 함께 쓰는 사실이라, 담당자가 바뀌거나 브라우저를 지웠다고 달라지면 안 된다.
     * 값이 '이번 달'일 때만 신호 조회를 건너뛰므로 달이 바뀌면 자동으로 다시 판정한다
     * — 영구 숨김이 되지 않게 하려는 것이다(반편성이 비어 있는 새 달에는 다시 안내해야 한다).
     */
    workflowGuideCompletedYearMonth: z.string().optional().catch(undefined),
    /**
     * 시작 가이드(온보딩 위자드)를 기관에서 닫은 달('YYYY-MM').
     * 위와 같은 이유로 기관 단위이며, 달 단위로만 유효하다 — 다음 달에도 이용자가
     * 0명이면 아직 시작을 못 한 것이므로 다시 안내하는 편이 맞다.
     */
    onboardingDismissedYearMonth: z.string().optional().catch(undefined),
    excludeWeekends: z.boolean().optional().catch(undefined),
    excludeHolidays: z.boolean().optional().catch(undefined),
    dailyPlanTemplate: z.array(dailyPlanTemplateItemSchema).optional().catch(undefined),
    cityHoursDefault: z.coerce.number().optional().catch(undefined),
    /**
     * 당사자 신규 등록 시 채워지는 월 배정시간 기본값(시간/월). 미설정이면 DEFAULT_ALLOTTED_HOURS(66).
     * 월별 실제 배정시간의 진실은 `beneficiary.history[].allottedHours` 이며 이 값은 입력 기본값일 뿐이다
     * — 여기서 값을 바꿔도 이미 등록된 당사자나 과거 기록지에는 소급되지 않는다.
     */
    defaultAllottedHours: z.coerce.number().optional().catch(undefined),
    employeeMenuPermissions: z.record(z.string(), z.enum(['read', 'write'])).optional().catch(undefined),
    /**
     * 기관 직인(도장) 이미지. 활동계획·기록지 출력 푸터의 '(인)' 자리에 합성한다.
     * Storage URL이 아니라 data URI(PNG)로 저장한다 — 과거 출력이 html2canvas 캡처였을 때
     * Storage 이미지가 버킷 CORS 미설정 시 캔버스를 오염시켜 직인이 누락됐다. 네이티브 인쇄로
     * 전환된 지금도 외부 이미지 로드 실패 없이 즉시 렌더되도록 data URI 를 유지한다(투명 배경 보존 위해 PNG).
     */
    // 빈 문자열("")은 직인 삭제 상태의 정상 값이므로 허용한다(handleSealDelete가 ""로 저장).
    // 빈 문자열을 막으면 삭제 후 로드 시 검증 실패→.catch(undefined) 예외 경로에 의존하게 된다.
    sealImageDataUrl: z.string().regex(/^$|^data:image\/(png|jpeg|jpg|gif);base64,/, "올바른 이미지 data URI 형식이 아닙니다.").optional().catch(undefined),
});

export type OrganizationSchemaType = z.infer<typeof organizationSchema>;
