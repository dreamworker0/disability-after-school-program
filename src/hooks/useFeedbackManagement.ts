import { useState, useEffect, useMemo, useCallback } from 'react';
import { getAllFeedbacks, updateFeedback, deleteFeedback, getOrganization } from '../lib/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { z } from 'zod';
import type { Feedback } from '../types';
import { useToast } from './useToast';
import { toast } from '../lib/toast';
import { logger } from '../lib/logger';

/**
 * sendFeedbackReply 응답 — 공개 문의(비로그인)는 답변을 메일로 보내고 그 성공 여부를 emailSent 로 돌려준다.
 * 로그인 사용자 건의는 emailSent 가 없다(알림함·푸시로 전달).
 */
const SendReplyResultSchema = z.object({
    emailSent: z.boolean().optional().catch(undefined),
});

function getTime(fb: Feedback) {
    if (!fb.createdAt) return 0;
    const ms = new Date(fb.createdAt).getTime();
    return isNaN(ms) ? 0 : ms;
}

export default function useFeedbackManagement() {
    const { showToast } = useToast();
    const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [filter, setFilter] = useState<'all' | 'unread' | 'resolved'>('unread');
    const [selectedImage, setSelectedImage] = useState<string | null>(null);
    const [deleteTarget, setDeleteTarget] = useState<Feedback | null>(null);
    const [deleting, setDeleting] = useState(false);
    const [orgNames, setOrgNames] = useState<Record<string, string>>({});

    const [expandedId, setExpandedId] = useState<string | null>(null);
    const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
    const [copiedEmail, setCopiedEmail] = useState<string | null>(null);
    const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
    const [sendingReply, setSendingReply] = useState<string | null>(null);
    const [replyError, setReplyError] = useState<string | null>(null);
    const [regeneratingDraftId, setRegeneratingDraftId] = useState<string | null>(null);

    useEffect(() => {
        let isMounted = true;
        getAllFeedbacks(300).then((data) => {
            if (!isMounted) return;
            setFeedbacks(data);
            setLoading(false);

            // 고유 organizationId 수집 → 기관명 조회
            const orgIds = [...new Set(data.map(fb => fb.organizationId).filter(Boolean))] as string[];
            const newIds = orgIds.filter(id => !orgNames[id]);
            if (newIds.length > 0) {
                Promise.all(newIds.map(async id => {
                    const org = await getOrganization(id);
                    return [id, org?.name || id] as [string, string];
                })).then(entries => {
                    if (isMounted) {
                        setOrgNames(prev => ({ ...prev, ... Object.fromEntries(entries) }));
                    }
                }).catch(err => { logger.error('조직명 일괄 불러오기 실패:', err);  });
            }
        }).catch(err => {
            logger.error(err);
            toast.error('오류가 발생했습니다.');
            if (isMounted) setLoading(false);
        });

        return () => { isMounted = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const handleToggleResolve = useCallback(async (fb: Feedback) => {
        const newStatus = (fb.status === 'read' || fb.status === 'resolved') ? 'unread' : 'resolved';
        try {
            await updateFeedback(fb.id, { status: newStatus });
            setFeedbacks(prev =>
                prev.map(f => f.id === fb.id ? { ...f, status: newStatus } : f)
            );
        } catch (err) {
            // 실패를 삼키면 목록의 상태 배지가 그대로라 "눌러도 안 바뀐다"로만 보인다.
            logger.error('상태 변경 실패:', err);
            showToast('상태를 변경하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error');
        }
    }, [showToast]);

    const handleDelete = useCallback(async () => {
        if (!deleteTarget) return;
        setDeleting(true);
        try {
            await deleteFeedback(deleteTarget.id);
            setFeedbacks(prev => prev.filter(f => f.id !== deleteTarget.id));
        } catch (err) {
            // 삭제 모달은 finally 에서 닫힌다 — 실패를 알리지 않으면 지워진 줄 알고 넘어간다.
            logger.error('삭제 실패:', err);
            showToast('의견을 삭제하지 못했습니다. 잠시 후 다시 시도해 주세요.', 'error');
        } finally {
            setDeleting(false);
            setDeleteTarget(null);
        }
    }, [deleteTarget, showToast]);

    // 필터링
    const filteredRaw = feedbacks.filter(fb => {
        if (filter === 'unread' && (fb.status === 'read' || fb.status === 'resolved')) return false;
        if (filter === 'resolved' && fb.status === 'unread') return false;

        if (searchQuery.trim()) {
            const q = searchQuery.toLowerCase();
            return (
                fb.userName?.toLowerCase().includes(q) ||
                fb.userEmail?.toLowerCase().includes(q) ||
                fb.message?.toLowerCase().includes(q)
            );
        }
        return true;
    });

    // 정렬/그룹핑
    const groupedFeedbacks = useMemo(() => {
        const groups = new Map<string, { key: string; name: string; email: string; orgName: string; items: Feedback[]; unreadCount: number }>();
        for (const fb of filteredRaw) {
            const key = fb.userEmail || fb.userName || fb.id;
            if (!groups.has(key)) {
                const orgId = fb.organizationId || '';
                groups.set(key, {
                    key,
                    name: fb.userName || '이름 없음',
                    email: fb.userEmail || '',
                    orgName: fb.organizationName || (orgId ? (orgNames[orgId] || '') : ''),
                    items: [],
                    unreadCount: 0,
                });
            }
            const group = groups.get(key)!;
            group.items.push(fb);
            if (fb.status !== 'read' && fb.status !== 'resolved') group.unreadCount++;
        }

        for (const group of groups.values()) {
            group.items.sort((a, b) => getTime(b) - getTime(a));
        }

        return [...groups.values()].sort(
            (a, b) => getTime(b.items[0]) - getTime(a.items[0])
        );
    }, [filteredRaw, orgNames]);

    const toggleGroup = useCallback((key: string) => {
        setExpandedGroups(prev => {
            const next = new Set(prev);
            if (next.has(key)) next.delete(key);
            else next.add(key);
            return next;
        });
    }, []);

    const handleCopyEmail = useCallback(async (e: React.MouseEvent, email: string) => {
        e.stopPropagation();
        try {
            await navigator.clipboard.writeText(email);
            setCopiedEmail(email);
            setTimeout(() => setCopiedEmail(null), 1500);
        } catch (err) {
            logger.error('클립보드 복사 실패:', err);
        }
    }, []);

    const handleCopyMessage = useCallback(async (e: React.MouseEvent, fbId: string, message: string) => {
        e.stopPropagation();
        try {
            await navigator.clipboard.writeText(message);
            setCopiedMessage(fbId);
            setTimeout(() => setCopiedMessage(null), 1500);
        } catch (err) {
            logger.error('본문 복사 실패:', err);
        }
    }, []);

    // AI 초안 강제 재생성
    const handleRegenerateDraft = useCallback(async (feedbackId: string) => {
        setRegeneratingDraftId(feedbackId);
        try {
            const fns = getFunctions(undefined, 'asia-northeast3');
            const fn = httpsCallable<unknown, { success: boolean; faqId: string | null; confidence: number; draft: string }>(fns, 'regenerateFeedbackDraft');
            const response = await fn({ feedbackId });
            
            if (response.data && response.data.success) {
                // 로컬 상태 업데이트
                setFeedbacks(prev => prev.map(f => f.id === feedbackId ? {
                    ...f,
                    aiDraft: response.data.draft,
                    aiMatchedFaqId: response.data.faqId,
                    aiMatchedFaqIndex: undefined,
                    aiConfidence: response.data.confidence,
                } : f));
                showToast('AI 초안이 새롭게 작성되었습니다.', 'success');
            } else {
                throw new Error('응답 실패');
            }
        } catch (err) {
            logger.error('AI 초안 재생성 실패:', err);
        showToast('초안을 새로 생성하지 못했습니다. 콘솔 로그를 확인해주세요.', 'error');
        } finally {
            setRegeneratingDraftId(null);
        }
    }, [showToast]);

    // 답변 발송
    const handleSendReply = useCallback(async (feedbackId: string, replyText: string) => {
        setSendingReply(feedbackId);
        setReplyError(null);
        try {
            const fns = getFunctions(undefined, 'asia-northeast3');
            const fn = httpsCallable(fns, 'sendFeedbackReply');
            const res = await fn({ feedbackId, replyText });
            const parsed = SendReplyResultSchema.safeParse(res.data);
            const emailSent = parsed.success ? parsed.data.emailSent : undefined;
            // 로컬 상태 즉시 업데이트
            setFeedbacks(prev =>
                prev.map(f => f.id === feedbackId
                    ? { ...f, reply: replyText, status: 'resolved' as const, repliedBy: 'superAdmin' as const }
                    : f
                )
            );
            if (emailSent === false) {
                // 답변은 저장됐지만 공개 문의자에게 닿지 않았다 — 운영자가 직접 연락해야 한다
                showToast('답변은 저장했지만 문의자에게 메일을 보내지 못했습니다. 문의에 적힌 이메일로 직접 연락해 주세요.', 'warning');
            } else {
                showToast(emailSent ? '답변을 문의자 이메일로 발송했습니다.' : '답변이 성공적으로 발송되었습니다.', 'success');
            }
        } catch (err) {
            logger.error('답변 발송 실패:', err);
        setReplyError('답변 발송에 실패했습니다. 다시 시도해주세요.');
        } finally {
            setSendingReply(null);
        }
    }, [showToast]);

    const totalFiltered = groupedFeedbacks.reduce((s, g) => s + g.items.length, 0);
    const unreadCount = feedbacks.filter(f => f.status !== 'read' && f.status !== 'resolved').length;
    const resolvedCount = feedbacks.filter(f => f.status === 'read' || f.status === 'resolved').length;

    const timelineFeedbacks = useMemo(() => {
        return [...filteredRaw].sort((a, b) => getTime(b) - getTime(a));
    }, [filteredRaw]);

    return {
        loading,
        feedbacks,
        searchQuery,
        setSearchQuery,
        filter,
        setFilter,
        selectedImage,
        setSelectedImage,
        deleteTarget,
        setDeleteTarget,
        deleting,
        orgNames,
        expandedId,
        setExpandedId,
        expandedGroups,
        copiedEmail,
        copiedMessage,
        sendingReply,
        replyError,
        regeneratingDraftId,
        handleToggleResolve,
        handleDelete,
        handleSendReply,
        handleRegenerateDraft,
        groupedFeedbacks,
        timelineFeedbacks,
        toggleGroup,
        handleCopyEmail,
        handleCopyMessage,
        totalFiltered,
        unreadCount,
        resolvedCount,
    };
}
