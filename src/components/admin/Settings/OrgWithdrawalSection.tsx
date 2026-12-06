/**
 * OrgWithdrawalSection — 기관 자진 탈퇴 (admin 전용)
 *
 * 기관관리자가 사유와 함께 자신의 기관을 서비스에서 탈퇴한다.
 * 실제 처리는 withdrawOrganization Cloud Function 경유(권한 검증 + 소속 직원 문서 일괄 삭제).
 * 탈퇴 후 본인 user 문서가 삭제되므로, 기존 leaveOrganization 흐름과 동일하게
 * 인증 onSnapshot 리스너가 이를 감지해 초대 코드 화면으로 리다이렉트한다.
 */
import { useState } from 'react';
import ModalShell from '../../common/ModalShell';
import { useConfirm } from '../../../hooks/useConfirm';
import { useToast } from '../../../hooks/useToast';
import { withdrawOrganization } from '../../../lib/firestore';
import { ORG_WITHDRAWAL_REASONS, type OrgWithdrawalReason } from '../../../lib/constants';
import { captureError } from '../../../lib/sentry';
import type { Organization } from '../../../types/organization';

interface OrgWithdrawalSectionProps {
    org: Organization | null;
}

const REASON_ENTRIES = Object.entries(ORG_WITHDRAWAL_REASONS) as [OrgWithdrawalReason, string][];

export default function OrgWithdrawalSection({ org }: OrgWithdrawalSectionProps) {
    const { confirm } = useConfirm();
    const { showToast } = useToast();

    const [open, setOpen] = useState(false);
    const [reason, setReason] = useState<OrgWithdrawalReason | ''>('');
    const [detail, setDetail] = useState('');
    const [nameConfirm, setNameConfirm] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const orgName = org?.name ?? '';
    // '기타' 사유는 보조 설명을 필수로 받는다.
    const detailRequired = reason === 'etc';
    const canSubmit =
        !!reason &&
        nameConfirm.trim() === orgName.trim() &&
        orgName.trim().length > 0 &&
        (!detailRequired || detail.trim().length > 0) &&
        !submitting;

    const resetForm = () => {
        setReason('');
        setDetail('');
        setNameConfirm('');
    };

    const handleClose = () => {
        if (submitting) return;
        setOpen(false);
        resetForm();
    };

    const handleSubmit = async () => {
        if (!canSubmit || !reason) return;

        const ok = await confirm({
            title: '⚠️ 기관 탈퇴',
            message:
                `${orgName} 기관을 정말 탈퇴하시겠습니까?\n\n` +
                '• 소속된 모든 직원의 접근이 즉시 차단됩니다.\n' +
                '• 30일 내에는 운영자에게 요청해 복구할 수 있으나, 이후 모든 데이터가 영구 삭제됩니다.',
            confirmText: '탈퇴 진행',
            confirmColor: 'danger',
        });
        if (!ok) return;

        setSubmitting(true);
        try {
            await withdrawOrganization(reason, detail.trim() || undefined);
            showToast('기관 탈퇴가 완료되었습니다.', 'success');
            // 본인 user 문서가 삭제되어 인증 리스너가 초대 코드 화면으로 이동시킨다.
        } catch (err) {
            captureError(err, { context: 'OrgWithdrawalSection.handleSubmit' });
            showToast('기관 탈퇴 처리에 실패했습니다. 잠시 후 다시 시도해주세요.', 'error');
            setSubmitting(false);
        }
    };

    return (
        <div className="glass-card p-6 mb-6 border border-red-200 dark:border-red-900/40">
            <h2 className="text-lg font-semibold text-red-600 dark:text-red-400 mb-2">기관 탈퇴</h2>
            <p className="text-sm text-surface-500 dark:text-surface-400 mb-4">
                서비스 이용을 중단하고 기관을 탈퇴합니다. 탈퇴 시 소속 직원의 접근이 차단되며,
                30일 후 모든 데이터가 영구 삭제됩니다.
            </p>
            <button
                type="button"
                onClick={() => setOpen(true)}
                className="btn-danger btn-sm"
                aria-label="기관 탈퇴 신청"
            >
                기관 탈퇴
            </button>

            <ModalShell isOpen={open} onClose={handleClose} closeOnEsc closeOnBackdrop maxWidthClass="max-w-md">
                <div className="p-6">
                    <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-1">기관 탈퇴</h3>
                    <p className="text-sm text-surface-500 dark:text-surface-400 mb-5">
                        탈퇴 사유를 선택해주세요. 입력하신 내용은 서비스 개선에 활용됩니다.
                    </p>

                    {/* 탈퇴 사유 */}
                    <div className="mb-4">
                        <label htmlFor="withdrawal-reason" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                            탈퇴 사유 <span className="text-red-500">*</span>
                        </label>
                        <select
                            id="withdrawal-reason"
                            value={reason}
                            onChange={(e) => setReason(e.target.value as OrgWithdrawalReason)}
                            className="input w-full"
                            aria-label="탈퇴 사유 선택"
                        >
                            <option value="" disabled>사유를 선택하세요</option>
                            {REASON_ENTRIES.map(([code, label]) => (
                                <option key={code} value={code}>{label}</option>
                            ))}
                        </select>
                    </div>

                    {/* 자유 텍스트 */}
                    <div className="mb-4">
                        <label htmlFor="withdrawal-detail" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                            상세 사유 {detailRequired && <span className="text-red-500">*</span>}
                        </label>
                        <textarea
                            id="withdrawal-detail"
                            value={detail}
                            onChange={(e) => setDetail(e.target.value)}
                            rows={3}
                            maxLength={1000}
                            placeholder={detailRequired ? '기타 사유를 입력해주세요' : '(선택) 자세한 사유를 남겨주세요'}
                            className="input w-full resize-none"
                            aria-label="상세 탈퇴 사유"
                        />
                    </div>

                    {/* 기관명 확인 */}
                    <div className="mb-5">
                        <label htmlFor="withdrawal-name-confirm" className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">
                            확인을 위해 기관명 <span className="font-bold text-red-600 dark:text-red-400">{orgName}</span> 을(를) 입력하세요
                        </label>
                        <input
                            id="withdrawal-name-confirm"
                            type="text"
                            value={nameConfirm}
                            onChange={(e) => setNameConfirm(e.target.value)}
                            placeholder={orgName}
                            className="input w-full"
                            aria-label="기관명 확인 입력"
                            autoComplete="off"
                        />
                    </div>

                    <div className="flex gap-2 justify-end">
                        <button
                            type="button"
                            onClick={handleClose}
                            disabled={submitting}
                            className="btn-ghost btn-sm"
                            aria-label="취소"
                        >
                            취소
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={!canSubmit}
                            className="btn-danger btn-sm"
                            aria-label="기관 탈퇴 확정"
                        >
                            {submitting ? '처리 중…' : '탈퇴하기'}
                        </button>
                    </div>
                </div>
            </ModalShell>
        </div>
    );
}
