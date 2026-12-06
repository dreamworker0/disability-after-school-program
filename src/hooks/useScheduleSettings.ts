/**
 * useScheduleSettings — 기관 일정 설정 이력 상태 관리 + 비즈니스 로직
 */
import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import {
    getScheduleSettings,
    addScheduleSetting,
    updateScheduleSetting,
    deleteScheduleSetting,
} from '../lib/firestore/scheduleSettings';
import type { ScheduleSetting, ScheduleSettingFormData } from '../types/scheduleSetting';
import { logger } from '../lib/logger';

export default function useScheduleSettings() {
    const { userData } = useAuth();
    const { showToast } = useToast();
    const { confirm } = useConfirm();

    const [settings, setSettings] = useState<ScheduleSetting[]>([]);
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
                const data = await getScheduleSettings(orgId);
                setSettings(data);
            } catch (err) {
                logger.error('일정 설정 이력 로드 실패:', err);
                showToast('설정 이력을 불러오지 못했습니다.', 'error');
            } finally {
                setLoading(false);
            }
        };
        fetch();
    }, [orgId]); // eslint-disable-line react-hooks/exhaustive-deps

    // 추가
    const handleAdd = useCallback(async (data: ScheduleSettingFormData): Promise<boolean> => {
        if (!orgId) return false;

        const duplicate = settings.find(s => s.effectiveFrom === data.effectiveFrom);
        if (duplicate) {
            showToast(`${data.effectiveFrom}에 이미 설정이 존재합니다. 수정을 이용해주세요.`, 'error');
            return false;
        }

        setSaving(true);
        try {
            const id = await addScheduleSetting(orgId, data);
            const newSetting: ScheduleSetting = { id, ...data };
            setSettings(prev =>
                [...prev, newSetting].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('설정이 추가되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('설정 추가 실패:', err);
            showToast('설정 추가에 실패했습니다.', 'error');
            return false;
        } finally {
            setSaving(false);
        }
    }, [orgId, settings, showToast]);

    // 수정
    const handleUpdate = useCallback(async (
        settingId: string,
        data: Partial<ScheduleSettingFormData>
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
            await updateScheduleSetting(orgId, settingId, data);
            setSettings(prev =>
                prev
                    .map(s => s.id === settingId ? { ...s, ...data } : s)
                    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))
            );
            showToast('설정이 수정되었습니다.', 'success');
            return true;
        } catch (err) {
            logger.error('설정 수정 실패:', err);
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
            message: '이 설정 이력을 삭제하시겠습니까?\n해당 기간의 활동계획 생성 기준이 달라질 수 있습니다.',
            confirmColor: 'danger',
        });
        if (!confirmed) return;

        setSaving(true);
        try {
            await deleteScheduleSetting(orgId, settingId);
            setSettings(prev => prev.filter(s => s.id !== settingId));
            showToast('설정이 삭제되었습니다.', 'success');
        } catch (err) {
            logger.error('설정 삭제 실패:', err);
            showToast('설정 삭제에 실패했습니다.', 'error');
        } finally {
            setSaving(false);
        }
    }, [orgId, confirm, showToast]);

    return {
        settings,
        loading,
        saving,
        handleAdd,
        handleUpdate,
        handleDelete,
    };
}
