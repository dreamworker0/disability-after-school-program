/**
 * usePaymentThresholdSettings — 인정결제 기준(결제율 임계) 이력 상태 관리 + 비즈니스 로직
 * 패턴은 useCityHoursSettings 와 동일하다(effectiveFrom 기반 이력, 중복 월 가드).
 */
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import {
    getPaymentThresholdSettings,
    addPaymentThresholdSetting,
    updatePaymentThresholdSetting,
    deletePaymentThresholdSetting,
} from '../lib/firestore/paymentThresholdSettings';
import type {
    PaymentThresholdSetting,
    PaymentThresholdSettingFormData,
} from '../types/paymentThresholdSetting';
import { getApplicableTiers } from '../types/paymentThresholdSetting';
import { logger } from '../lib/logger';

/**
 * 폼 데이터를 저장 가능한 형태로 정규화한다.
 * - 빈/비정상 단계 제거, 비율은 1~100 범위로 제한(통계 표 레이아웃 보호)
 * - 같은 비율 중복 제거(중복 열 렌더 방지) — 라벨 있는 쪽을 우선 채택
 * - 비율 오름차순 정렬
 */
function normalize(data: PaymentThresholdSettingFormData): PaymentThresholdSettingFormData {
    const byRatio = new Map<number, string>();
    data.tiers.forEach(t => {
        const ratio = Number(t.ratio);
        if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) return;
        const label = t.label.trim();
        // 이미 있는 비율이면, 라벨이 비어있을 때만 새 라벨로 덮어쓴다(라벨 있는 쪽 우선).
        if (!byRatio.has(ratio) || (label && !byRatio.get(ratio))) byRatio.set(ratio, label);
    });
    const tiers = [...byRatio.entries()]
        .map(([ratio, label]) => ({ label, ratio }))
        .sort((a, b) => a.ratio - b.ratio);
    return { effectiveFrom: data.effectiveFrom, tiers };
}

export default function usePaymentThresholdSettings() {
    const { userData } = useAuth();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const [settings, setSettings] = useState<PaymentThresholdSetting[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const orgId = userData?.organizationId;

    // 이력 불러오기
    useEffect(() => {
        if (!orgId) {
            setLoading(false); // orgId 없으면 즉시 로딩 해제
            return;
        }
        // 늦게 도착한 이전 orgId 의 응답이 현재 상태를 덮어쓰지 않도록 가드.
        let active = true;
        const fetch = async () => {
            try {
                const data = await getPaymentThresholdSettings(orgId);
                if (active) setSettings(data);
            } catch (err) {
                if (!active) return;
                logger.error('인정결제 기준 이력 로드 실패:', err);
                showToast('인정결제 기준 이력을 불러오지 못했습니다.', 'error');
            } finally {
                if (active) setLoading(false);
            }
        };
        fetch();
        return () => { active = false; };
    }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

    // 추가
    const handleAdd = useCallback(async (raw: PaymentThresholdSettingFormData): Promise<boolean> => {
        if (!orgId) return false;
        const data = normalize(raw);
        if (data.tiers.length === 0) {
            showToast('1개 이상의 기준 단계를 입력해주세요.', 'error');
            return false;
        }

        const duplicate = settings.find(s => s.effectiveFrom === data.effectiveFrom);
        if (duplicate) {
            showToast(`${data.effectiveFrom}에 이미 인정결제 기준이 존재합니다. 수정을 이용해주세요.`, 'error');
            return false;
        }

        setSaving(true);
        try {
            const id = await addPaymentThresholdSetting(orgId, data);
            const newSetting: PaymentThresholdSetting = { id, ...data };
            setSettings(prev =>
                [...prev, newSetting].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('인정결제 기준이 추가되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('인정결제 기준 추가 실패:', err);
            showToast('기준 추가에 실패했습니다.', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }, [orgId, settings, showToast]);

    // 수정
    const handleUpdate = useCallback(async (
        settingId: string,
        raw: PaymentThresholdSettingFormData
    ): Promise<boolean> => {
        if (!orgId) return false;
        const data = normalize(raw);
        if (data.tiers.length === 0) {
            showToast('1개 이상의 기준 단계를 입력해주세요.', 'error');
            return false;
        }

        const duplicate = settings.find(
            s => s.effectiveFrom === data.effectiveFrom && s.id !== settingId
        );
        if (duplicate) {
            showToast(`${data.effectiveFrom}에 이미 기준이 존재합니다.`, 'error');
            return false;
        }

        setSaving(true);
        try {
            await updatePaymentThresholdSetting(orgId, settingId, data);
            setSettings(prev =>
                prev
                    .map(s => s.id === settingId ? { ...s, ...data } : s)
                    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('인정결제 기준이 수정되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('인정결제 기준 수정 실패:', err);
            showToast('기준 수정에 실패했습니다.', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }, [orgId, settings, showToast]);

    // 삭제
    const handleDelete = useCallback(async (settingId: string): Promise<void> => {
        if (!orgId) return;
        const confirmed = await confirm({
            message: '이 인정결제 기준 이력을 삭제하시겠습니까?',
            confirmColor: 'danger',
        });
        if (!confirmed) return;

        setSaving(true);
        try {
            await deletePaymentThresholdSetting(orgId, settingId);
            setSettings(prev => prev.filter(s => s.id !== settingId));
            showToast('인정결제 기준이 삭제되었습니다.', 'success');
        } catch (err) {
            logger.error('인정결제 기준 삭제 실패:', err);
            showToast('기준 삭제에 실패했습니다.', 'error');
        } finally {
            setSaving(false);
        }
    }, [orgId, confirm, showToast]);

    /** 현재 월 기준으로 적용 중인 기준 단계 (비율 오름차순) */
    const currentTiers = (() => {
        const now = new Date();
        const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        return getApplicableTiers(settings, currentYM);
    })();

    return {
        settings,
        loading,
        saving,
        currentTiers,
        handleAdd,
        handleUpdate,
        handleDelete,
    };
}
