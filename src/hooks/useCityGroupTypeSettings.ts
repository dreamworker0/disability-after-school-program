/**
 * useCityGroupTypeSettings — 시비 그룹형태(단가) 이력 상태 관리 + 비즈니스 로직
 * (useCityHoursSettings 패턴 미러)
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import {
    getCityGroupTypeSettings,
    addCityGroupTypeSetting,
    updateCityGroupTypeSetting,
    deleteCityGroupTypeSetting,
} from '../lib/firestore/cityGroupTypeSettings';
import type { CityGroupTypeSetting, CityGroupTypeSettingFormData } from '../types/cityGroupTypeSetting';
import { getApplicableGroupTypes } from '../types/cityGroupTypeSetting';
import { logger } from '../lib/logger';

export default function useCityGroupTypeSettings() {
    const { userData } = useAuth();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const [settings, setSettings] = useState<CityGroupTypeSetting[]>([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    const orgId = userData?.organizationId;

    // 이력 불러오기
    useEffect(() => {
        if (!orgId) {
            setLoading(false); // orgId 없으면 즉시 로딩 해제
            return;
        }
        const fetch = async () => {
            try {
                const data = await getCityGroupTypeSettings(orgId);
                setSettings(data);
            } catch (err) {
                logger.error('시비 그룹형태 이력 로드 실패:', err);
                showToast('시비 그룹형태 설정을 불러오지 못했습니다.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetch();
    }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

    // 추가
    const handleAdd = useCallback(async (data: CityGroupTypeSettingFormData): Promise<boolean> => {
        if (!orgId) return false;

        const duplicate = settings.find(s => s.effectiveFrom === data.effectiveFrom);
        if (duplicate) {
            showToast(`${data.effectiveFrom}에 이미 그룹형태 설정이 존재합니다. 수정을 이용해주세요.`, 'error');
            return false;
        }

        setSaving(true);
        try {
            const id = await addCityGroupTypeSetting(orgId, data);
            const newSetting: CityGroupTypeSetting = { id, ...data };
            setSettings(prev =>
                [...prev, newSetting].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('시비 그룹형태 설정이 추가되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('시비 그룹형태 설정 추가 실패:', err);
            showToast('설정 추가에 실패했습니다.', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }, [orgId, settings, showToast]);

    // 수정
    const handleUpdate = useCallback(async (
        settingId: string,
        data: Partial<CityGroupTypeSettingFormData>
    ): Promise<boolean> => {
        if (!orgId) return false;

        if (data.effectiveFrom) {
            const duplicate = settings.find(
                s => s.effectiveFrom === data.effectiveFrom && s.id !== settingId
            );
            if (duplicate) {
                showToast(`${data.effectiveFrom}에 이미 설정이 존재합니다.`, 'error');
                return false;
            }
        }

        setSaving(true);
        try {
            await updateCityGroupTypeSetting(orgId, settingId, data);
            setSettings(prev =>
                prev
                    .map(s => s.id === settingId ? { ...s, ...data } : s)
                    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('시비 그룹형태 설정이 수정되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('시비 그룹형태 설정 수정 실패:', err);
            showToast('설정 수정에 실패했습니다.', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }, [orgId, settings, showToast]);

    // 삭제
    const handleDelete = useCallback(async (settingId: string): Promise<void> => {
        if (!orgId) return;
        const confirmed = await confirm({
            message: '이 시비 그룹형태 설정 이력을 삭제하시겠습니까?',
            confirmColor: 'danger',
        });
        if (!confirmed) return;

        setSaving(true);
        try {
            await deleteCityGroupTypeSetting(orgId, settingId);
            setSettings(prev => prev.filter(s => s.id !== settingId));
            showToast('시비 그룹형태 설정이 삭제되었습니다.', 'success');
        } catch (err) {
            logger.error('시비 그룹형태 설정 삭제 실패:', err);
            showToast('설정 삭제에 실패했습니다.', 'error');
        } finally {
            setSaving(false);
        }
    }, [orgId, confirm, showToast]);

    /** 현재 월 기준으로 적용 중인 그룹형태 이름 목록 반환 (이용자 관리 select 옵션용).
     *  settings 가 바뀔 때만 재계산 — 매 렌더마다 새 배열을 만들어 소비처의 불필요한 리렌더를 유발하지 않도록 useMemo. */
    const currentGroupTypeLabels = useMemo(() => {
        const now = new Date();
        const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        return getApplicableGroupTypes(settings, currentYM).map(g => g.label).filter(Boolean);
    }, [settings]);

    return {
        settings,
        loading,
        saving,
        currentGroupTypeLabels,
        handleAdd,
        handleUpdate,
        handleDelete,
    };
}
