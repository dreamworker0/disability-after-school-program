/**
 * useOrgApplications — 기관 신청 관리 페이지의 상태/데이터 로딩/핸들러 로직
 * OrgApplicationList 컴포넌트는 이 훅을 소비하여 프레젠테이션만 담당한다.
 */
import { useState, useEffect } from 'react';
import { getPendingOrganizations, getRejectedOrganizations, rejectOrganization, deleteOrganization, createNotification, updateOrganization, regenerateInviteCode, getOrganizationMembersByRole } from '../lib/firestore';
import { sendApprovalEmail } from '../lib/emailService';
import { ocrDocumentVerify } from '../lib/ocr';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import type { Organization } from '../types';
import { logger } from '../lib/logger';

export default function useOrgApplications(onCountChange?: () => void) {
    const [tab, setTab] = useState<'pending' | 'rejected'>('pending');
    const [applications, setApplications] = useState<Organization[]>([]);
    const [rejectedApps, setRejectedApps] = useState<Organization[]>([]);
    const [loading, setLoading] = useState(true);
    const [actionLoading, setActionLoading] = useState<Record<string, string | null>>({});
    const [selectedApp, setSelectedApp] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const fetchData = async () => {
        try {
            const [pending, rejected] = await Promise.all([
                getPendingOrganizations(),
                getRejectedOrganizations()
            ]);
            setApplications(pending as Organization[]);
            setRejectedApps(rejected as Organization[]);
            onCountChange?.();
        } catch (err) {
            // 조회 실패를 삼키면 "신청이 한 건도 없는 화면"과 구분이 안 된다.
            logger.error('데이터 조회 실패:', err);
            showToast('기관 신청 목록을 불러오지 못했습니다. 새로고침 후 다시 시도해 주세요.', 'error');
        } finally {
            setLoading(false);
        }
    };

    // 최초 1회 데이터 조회
    useEffect(() => {
        fetchData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleApprove = async (app: Organization) => {
        setActionLoading(prev => ({ ...prev, [app.id]: 'approve' }));
        try {
            // 초대 코드는 서버가 CSPRNG + 중복 확인으로 발급한다(클라이언트 Math.random 금지).
            // 발급을 먼저 해서, 승인 상태인데 코드가 없는 순간을 만들지 않는다.
            const inviteCode = await regenerateInviteCode(app.id);
            await updateOrganization(app.id, {
                status: 'approved',
                approvedAt: new Date(),
            });

            // 소속 관리자 알림은 **부수효과**다. 여기서 실패해도 승인 자체(위 updateOrganization)는
            // 이미 확정됐으므로, 예외가 바깥 catch 로 새어 나가 아래 목록 갱신을 건너뛰게 두면
            // 안 된다 — 그러면 DB 는 승인인데 화면은 '대기 중'으로 남아 운영자가 다시 누른다.
            try {
                const admins = await getOrganizationMembersByRole(app.id, 'admin');
                for (const admin of admins) {
                    const { updateUser } = await import('../lib/firestore');
                    await updateUser(admin.id, { organizationStatus: 'approved' });

                    await createNotification({
                        targetUid: admin.id,
                        type: 'approval',
                        title: '기관 승인 완료',
                        message: `${app.name} 기관이 승인되었습니다. 초대 코드: ${inviteCode}`,
                        organizationId: app.id,
                    });
                }
            } catch (notifyErr) {
                logger.error('승인 알림 처리 실패 (승인은 완료됨):', notifyErr);
                showToast('승인은 완료되었지만, 기관 관리자 알림 처리에 실패했습니다.', 'warning');
            }

            // 이메일 발송 (실패해도 승인은 유지)
            try {

                if (app.applicantEmail) {
                    await sendApprovalEmail(app.applicantEmail, app.name, inviteCode, app.applicantName);

                } else {
                    console.warn('⚠️ 신청자 이메일이 없어서 이메일을 보낼 수 없습니다');
                    showToast('신청자 이메일 정보가 없어서 승인 이메일을 보내지 못했습니다.', 'warning');
                }
            } catch (emailErr) {
                console.warn('승인 이메일 발송 실패 (승인은 완료됨):', emailErr);
                showToast(`승인은 완료되었지만, 이메일 발송에 실패했습니다.\n초대코드: ${inviteCode}`, 'warning');
            }

            // 알림톡 발송 (실패해도 승인은 유지)
            try {
                if (app.applicantPhone) {
                    const { getFunctions, httpsCallable } = await import('firebase/functions');
                    const functions = getFunctions(undefined, 'asia-northeast3');
                    const sendAlimtalk = httpsCallable(functions, 'sendManualApprovalAlimtalk');
                    await sendAlimtalk({ orgId: app.id });

                } else {
                    console.warn('⚠️ 신청자 전화번호가 없어서 알림톡을 보낼 수 없습니다');
                }
            } catch (alimtalkErr) {
                console.warn('알림톡 발송 실패 (승인은 완료됨):', alimtalkErr);
            }

            // 상태 업데이트
            setApplications(prev => prev.filter(a => a.id !== app.id));
            onCountChange?.();

        } catch (err) {
            logger.error('승인 실패:', err);
            showToast('기관 승인에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
        } finally {
            setActionLoading(prev => ({ ...prev, [app.id]: null }));
        }
    };

    const handleReject = async (app: Organization) => {
        // 입력한 사유는 신청자에게 반려 알림톡(UJ_8986)으로 그대로 발송되므로 빈 값으로는 진행하지 않는다.
        const answer = await confirm({
            title: '기관 신청 거절',
            message: `${app.name} 기관의 신청을 거절합니다.\n입력하신 사유는 신청자에게 알림톡으로 발송됩니다.`,
            type: 'input',
            inputLabel: '반려 사유',
            inputPlaceholder: '예: 고유번호증의 기관명이 신청 기관명과 다릅니다.',
            confirmText: '거절',
            confirmColor: 'danger',
        });
        if (typeof answer !== 'string') return; // 취소(false) 또는 닫힘(null)
        const reason = answer.trim();
        if (!reason) {
            showToast('반려 사유를 입력해야 신청자에게 안내가 발송됩니다.', 'error');
            return;
        }

        setActionLoading(prev => ({ ...prev, [app.id]: 'reject' }));
        try {
            await rejectOrganization(app.id, reason);

            // 알림 발송은 부수효과 — 실패해도 반려 자체는 이미 확정됐다.
            // (예전에는 이 예외가 바깥 catch 로 새어 나가 아래 목록 갱신을 통째로 건너뛰었다.
            //  그러면 Firestore 는 rejected 인데 화면은 '대기 중'이라 운영자가 다시 눌러
            //  같은 신청을 두 번 반려하고 알림도 중복 발송된다.)
            try {
                const admins = await getOrganizationMembersByRole(app.id, 'admin');
                for (const admin of admins) {
                    await createNotification({
                        targetUid: admin.id,
                        type: 'rejection',
                        title: '기관 승인 거절',
                        message: `${app.name} 기관 신청이 거절되었습니다. 사유: ${reason}`,
                        organizationId: app.id,
                    });
                }
            } catch (notifyErr) {
                logger.error('거절 알림 발송 실패 (거절은 완료됨):', notifyErr);
                showToast('반려는 처리되었지만, 기관 관리자 알림 발송에 실패했습니다.', 'warning');
            }

            // 로컬 상태 업데이트
            setApplications(prev => prev.filter(a => a.id !== app.id));
            setRejectedApps(prev => [{ ...app, status: 'rejected', rejectionReason: reason }, ...prev]);
            onCountChange?.();

        } catch (err) {
            logger.error('거절 실패:', err);
            showToast('기관 신청 거절에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
        } finally {
            setActionLoading(prev => ({ ...prev, [app.id]: null }));
        }
    };

    const handleDelete = async (app: Organization) => {
        if (!await confirm({ message: `${app.name} 기관의 신청 기록을 완전히 삭제하시겠습니까?`, confirmColor: 'danger' })) return;

        setActionLoading(prev => ({ ...prev, [app.id]: 'delete' }));
        try {
            await deleteOrganization(app.id);

            setRejectedApps(prev => prev.filter(a => a.id !== app.id));
        } catch (err) {
            logger.error('삭제 실패:', err);
            showToast('신청 기록 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.', 'error');
        } finally {
            setActionLoading(prev => ({ ...prev, [app.id]: null }));
        }
    };

    // 거절된 신청을 대기중으로 되돌리기
    const handleMoveToPending = async (app: Organization) => {
        if (!await confirm({ message: `${app.name} 기관의 신청을 대기 중 상태로 되돌리시겠습니까?` })) return;

        setActionLoading(prev => ({ ...prev, [app.id]: 'moveToPending' }));
        try {
            await updateOrganization(app.id, {
                status: 'pending',
                rejectedAt: null,
                // 지난 반려 사유가 남아 있으면 재거절 시 옛 사유가 그대로 알림톡에 실린다.
                rejectionReason: null,
            } as Record<string, unknown>);
            showToast(`${app.name} 기관이 대기 중으로 이동되었습니다.`, 'success');
            setRejectedApps(prev => prev.filter(a => a.id !== app.id));
            setApplications(prev => [{ ...app, status: 'pending' }, ...prev]);
            onCountChange?.();
        } catch (err) {
            logger.error('대기중 이동 실패:', err);
        showToast('대기중으로 이동하는데 실패했습니다.', 'error');
        } finally {
            setActionLoading(prev => ({ ...prev, [app.id]: null }));
        }
    };

    // AI 재분석
    const handleAiReanalyze = async (app: Organization) => {
        if (!app.uniqueNumberImageUrl) {
            showToast('고유번호증 사본이 없어 AI 분석을 할 수 없습니다.', 'warning');
            return;
        }
        setActionLoading(prev => ({ ...prev, [app.id]: 'ai' }));
        try {
            const ocrResult = await ocrDocumentVerify(app.uniqueNumberImageUrl!, app.name) as Record<string, unknown>;
            await updateOrganization(app.id, {
                aiVerified: ocrResult.aiVerified || false,
                aiVerifyDetail: {
                    documentType: ocrResult.documentType,
                    uniqueNumber: ocrResult.uniqueNumber,
                    extractedName: ocrResult.extractedName,
                    nameMatch: ocrResult.nameMatch,
                    address: ocrResult.address,
                    // 접수 게이트가 쓰는 정규화 분류 — 재분석에서도 덮어써 최신 판별을 남긴다.
                    documentCategory: ocrResult.documentCategory ?? null,
                    entityType: ocrResult.entityType ?? null,
                },
                uniqueNumber: ocrResult.uniqueNumber || '',
                address: ocrResult.address || '',
            } as Record<string, unknown>);

            const updatedApp = {
                ...app,
                aiVerified: ocrResult.aiVerified as boolean || false,
                aiVerifyDetail: {
                    documentType: ocrResult.documentType as string,
                    uniqueNumber: ocrResult.uniqueNumber as string,
                    extractedName: ocrResult.extractedName as string,
                    nameMatch: ocrResult.nameMatch as boolean,
                    address: ocrResult.address as string,
                    documentCategory: ocrResult.documentCategory as string | null,
                    entityType: ocrResult.entityType as string | null,
                },
                uniqueNumber: (ocrResult.uniqueNumber as string) || '',
                address: (ocrResult.address as string) || '',
            };
            setApplications(prev => prev.map(a => a.id === app.id ? updatedApp : a));
            setRejectedApps(prev => prev.map(a => a.id === app.id ? updatedApp : a));

        } catch (err) {
            logger.error('AI 재분석 실패:', err);
        showToast('AI 문서 분석에 실패했습니다. 이미지가 선명한지 확인 후 다시 시도해주세요.', 'error');
        } finally {
            setActionLoading(prev => ({ ...prev, [app.id]: null }));
        }
    };

    const rawList = tab === 'pending' ? applications : rejectedApps;
    const currentList = rawList.filter(app => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            app.name?.toLowerCase().includes(q) ||
            app.applicantName?.toLowerCase().includes(q) ||
            app.applicantEmail?.toLowerCase().includes(q) ||
            app.applicantPhone?.includes(q) ||
            app.uniqueNumber?.toLowerCase().includes(q) ||
            app.address?.toLowerCase().includes(q)
        );
    });

    return {
        tab,
        setTab,
        applications,
        rejectedApps,
        loading,
        actionLoading,
        selectedApp,
        setSelectedApp,
        searchQuery,
        setSearchQuery,
        handleApprove,
        handleReject,
        handleDelete,
        handleMoveToPending,
        handleAiReanalyze,
        currentList,
    };
}
