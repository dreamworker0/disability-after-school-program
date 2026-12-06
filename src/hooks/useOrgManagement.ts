/**
 * useOrgManagement — 기관 관리 페이지의 상태/데이터 로딩/핸들러 로직
 * OrgManagement 컴포넌트는 이 훅을 소비하여 프레젠테이션만 담당한다.
 * 멤버 데이터는 기관 카드를 펼칠 때 레이지 로딩
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { getApprovedOrganizations, deleteOrganization, getDeletedOrganizations, getWithdrawnOrganizations, restoreOrganization, permanentDeleteOrganization, getOrganizationMembers, updateUser, leaveOrganization, updateOrganization, getOrgMemberCounts } from '../lib/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import type { Organization } from '../types';
import { logger } from '../lib/logger';

export interface OrgMember {
    id: string;
    name?: string;
    email?: string;
    role?: string;
    [key: string]: unknown;
}

export default function useOrgManagement() {
    const [organizations, setOrganizations] = useState<Organization[]>([]);
    const [deletedOrgs, setDeletedOrgs] = useState<Organization[]>([]);
    const [withdrawnOrgs, setWithdrawnOrgs] = useState<Organization[]>([]);
    const [loading, setLoading] = useState(true);
    const [membersMap, setMembersMap] = useState<Record<string, OrgMember[]>>({});
    const [memberCountMap, setMemberCountMap] = useState<Record<string, number>>({});
    const [loadingMembers, setLoadingMembers] = useState<Record<string, boolean>>({});
    const [expandedOrg, setExpandedOrg] = useState<string | null>(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [changingRole, setChangingRole] = useState<string | null>(null);
    const [activeTab, setActiveTab] = useState<'active' | 'inactive' | 'deleted' | 'withdrawn'>('active');
    const [deletingOrgId, setDeletingOrgId] = useState<string | null>(null);
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const fetchOrganizations = async () => {
        setLoading(true);
        try {
            const [orgs, deleted, withdrawn] = await Promise.all([
                getApprovedOrganizations(),
                getDeletedOrganizations().catch((err: unknown) => {
                    console.warn('삭제된 기관 목록 로드 실패 (인덱스 빌드 중일 수 있음):', err);
                    return [];
                }),
                getWithdrawnOrganizations().catch((err: unknown) => {
                    console.warn('탈퇴 기관 목록 로드 실패 (인덱스 빌드 중일 수 있음):', err);
                    return [];
                }),
            ]);

            // 각 기관의 카운트를 병렬로 조회
            const countsList = await Promise.all(
                (orgs as Organization[]).map(o =>
                    getOrgMemberCounts(o.id).catch((err: unknown) => {
                        console.warn(`[${o.name}] 멤버 수 조회 실패:`, err);
                        return { [o.id]: 0 };
                    })
                )
            );
            const counts = countsList.reduce((acc, cur) => ({ ...acc, ...cur }), {} as Record<string, number>);

            setOrganizations(orgs as Organization[]);
            setDeletedOrgs(deleted as Organization[]);
            setWithdrawnOrgs(withdrawn as Organization[]);
            setMemberCountMap(counts);
        } catch (err) {
            logger.error('기관 목록 로드 실패:', err);
        } finally {
            setLoading(false);
        }
    };

    // 특정 기관의 멤버를 레이지 로드
    const loadMembers = useCallback(async (orgId: string) => {
        if (membersMap[orgId] || loadingMembers[orgId]) return;
        setLoadingMembers(prev => ({ ...prev, [orgId]: true }));
        try {
            const members = await getOrganizationMembers(orgId);
            setMembersMap(prev => ({ ...prev, [orgId]: members as OrgMember[] }));
        } catch (err) {
            logger.error('멤버 로드 실패:', err);
        } finally {
            setLoadingMembers(prev => ({ ...prev, [orgId]: false }));
        }
    }, [membersMap, loadingMembers]);

    useEffect(() => {
        fetchOrganizations();
    }, []);

    // 기관 카드 토글 시 멤버 레이지 로드
    const toggleExpand = useCallback((orgId: string) => {
        setExpandedOrg(prev => {
            const next = prev === orgId ? null : orgId;
            if (next && !membersMap[orgId]) {
                loadMembers(orgId);
            }
            return next;
        });
    }, [membersMap, loadMembers]);

    const handleDelete = useCallback(async (org: Organization) => {
        if (!await confirm({ message: `${org.name} 기관을 삭제하시겠습니까?\n\n• 30일 내 복구 가능합니다.\n• 소속 직원은 기능 접근이 차단됩니다.`, confirmColor: 'danger' })) return;
        try {
            await deleteOrganization(org.id);
            showToast('기관이 삭제되었습니다. 30일 내 복구 가능합니다.', 'success');
            await fetchOrganizations();
        } catch (err) {
            logger.error('삭제 실패:', err);
        showToast('삭제에 실패했습니다.', 'error');
        }
    }, [confirm, showToast]);

    const handleRestore = async (org: Organization) => {
        if (!await confirm({ message: `${org.name} 기관을 복구하시겠습니까?` })) return;
        try {
            await restoreOrganization(org.id);
            showToast('기관이 복구되었습니다.', 'success');
            await fetchOrganizations();
        } catch (err) {
            logger.error('복구 실패:', err);
        showToast('복구에 실패했습니다.', 'error');
        }
    };

    const handlePermanentDelete = async (org: Organization) => {
        if (!await confirm({ title: '⚠️ 영구 삭제', message: `${org.name} 기관을 영구 삭제하시겠습니까?\n\n이 작업은 되돌릴 수 없습니다.\n소속 직원 계정과 함께 이 기관의 모든 데이터\n(이용자·활동기록·활동계획·반별매칭·바우처 결제 등)가 삭제됩니다.`, confirmText: '영구 삭제', confirmColor: 'danger' })) return;
        if (!await confirm({ message: '정말로 영구 삭제를 진행하시겠습니까? 마지막 확인입니다.', confirmText: '확인', confirmColor: 'danger' })) return;
        setDeletingOrgId(org.id);
        try {
            await permanentDeleteOrganization(org.id);
            showToast('기관이 영구 삭제되었습니다.', 'success');
            await fetchOrganizations();
        } catch (err) {
            logger.error('영구 삭제 실패:', err);
        showToast('영구 삭제에 실패했습니다.', 'error');
        } finally {
            setDeletingOrgId(null);
        }
    };

    const handleRoleChange = useCallback(async (member: OrgMember, orgId: string, newRole: string) => {
        if (member.role === newRole) return;
        const roleLabel = newRole === 'admin' ? '기관관리자' : '직원';
        if (!await confirm({ message: `${member.name || member.email}의 역할을 "${roleLabel}"(으)로 변경하시겠습니까?` })) return;

        setChangingRole(member.id);
        try {
            await updateUser(member.id, { role: newRole as import('../types').UserRole });
            setMembersMap(prev => ({
                ...prev,
                [orgId]: prev[orgId].map((m) =>
                    m.id === member.id ? { ...m, role: newRole } : m
                )
            }));
        } catch (err) {
            logger.error('역할 변경 실패:', err);
        showToast('역할 변경에 실패했습니다.', 'error');
        } finally {
            setChangingRole(null);
        }
    }, [confirm, showToast]);

    const handleRemoveMember = useCallback(async (member: OrgMember, orgId: string) => {
        if (!await confirm({ message: `${member.name || member.email || '이 사용자'}를 기관에서 제거하시겠습니까?\n\n제거된 사용자는 초대 코드를 통해 다시 가입할 수 있습니다.`, confirmColor: 'danger' })) return;
        try {
            await leaveOrganization(member.id);
            setMembersMap(prev => ({
                ...prev,
                [orgId]: prev[orgId].filter((m) => m.id !== member.id)
            }));
            showToast('직원이 제거되었습니다.', 'success');
        } catch (err) {
            logger.error('직원 제거 실패:', err);
        showToast('직원 제거에 실패했습니다.', 'error');
        }
    }, [confirm, showToast]);

    const handleEditOrg = useCallback(async (orgId: string, updates: { name: string; address: string }) => {
        try {
            await updateOrganization(orgId, updates as Record<string, unknown>);
            setOrganizations(prev => prev.map(o =>
                o.id === orgId ? { ...o, ...updates } : o
            ));
            showToast('기관 정보가 수정되었습니다.', 'success');
        } catch (err) {
            logger.error('기관 정보 수정 실패:', err);
        showToast('기관 정보 수정에 실패했습니다.', 'error');
            throw err;
        }
    }, [showToast]);

    const handleRestoreUser = useCallback(async (email: string, orgId: string, name: string) => {
        if (!await confirm({ message: `${email} 계정을 복원하시겠습니까?\n\n• Auth 계정이 다시 활성화됩니다.\n• 이 기관의 직원으로 복원됩니다.` })) return;
        try {
            const restoreUser = httpsCallable(getFunctions(undefined, 'asia-northeast3'), 'restoreUser');
            const result = await restoreUser({ email, organizationId: orgId, name: name || undefined });
            const data = result.data as { uid: string; name?: string; email?: string };
            // 멤버 목록에 추가
            setMembersMap(prev => ({
                ...prev,
                [orgId]: [...(prev[orgId] || []), { id: data.uid, name: data.name, email: data.email, role: 'employee' }]
            }));
            showToast(`${data.name || email} 계정이 복원되었습니다.`, 'success');
        } catch (err: unknown) {
            logger.error('계정 복원 실패:', err);
        const msg = (err as Error)?.message || '계정 복원에 실패했습니다.';
            showToast(msg, 'error');
            throw err;
        }
    }, [confirm, showToast]);

    // 파생 목록은 organizations/memberCountMap/tab/검색어에 대해서만 재계산한다.
    // (매 렌더·검색 키 입력·역할변경 상태 변화마다 전체 filter+sort 를 반복하지 않도록 memo화)
    // 직원 1명 이상 = 활성 기관, 0명 = 미활성 기관. 활성 기관은 생성일(createdAt) 최신순 정렬.
    const activeOrgs = useMemo(() => {
        const toMs = (v: unknown) => (v as { toDate?: () => Date } | undefined)?.toDate?.()?.getTime?.() ?? 0;
        return organizations
            .filter(org => memberCountMap[org.id] > 0)
            .sort((a, b) => toMs(b.createdAt) - toMs(a.createdAt)); // 최신순
    }, [organizations, memberCountMap]);
    const inactiveOrgs = useMemo(
        () => organizations.filter(org => !memberCountMap[org.id] || memberCountMap[org.id] === 0),
        [organizations, memberCountMap]
    );

    // 검색 기준 목록 결정
    const baseOrgs = activeTab === 'active' ? activeOrgs : activeTab === 'inactive' ? inactiveOrgs : organizations;

    // 검색 필터
    const filteredOrgs = useMemo(() => baseOrgs.filter(org => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
            org.name?.toLowerCase().includes(q) ||
            org.uniqueNumber?.toLowerCase().includes(q) ||
            org.address?.toLowerCase().includes(q) ||
            org.applicantName?.toLowerCase().includes(q) ||
            org.applicantEmail?.toLowerCase().includes(q) ||
            org.applicantPhone?.includes(q) ||
            org.inviteCode?.toLowerCase().includes(q)
        );
    }), [baseOrgs, searchQuery]);

    return {
        organizations,
        deletedOrgs,
        withdrawnOrgs,
        loading,
        membersMap,
        memberCountMap,
        loadingMembers,
        expandedOrg,
        searchQuery,
        setSearchQuery,
        changingRole,
        activeTab,
        setActiveTab,
        deletingOrgId,
        toggleExpand,
        handleDelete,
        handleRestore,
        handlePermanentDelete,
        handleRoleChange,
        handleRemoveMember,
        handleEditOrg,
        handleRestoreUser,
        activeOrgs,
        inactiveOrgs,
        baseOrgs,
        filteredOrgs,
    };
}
