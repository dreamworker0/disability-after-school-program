/**
 * useSettings — 기관 설정 상태 관리 + 비즈니스 로직
 * Settings에서 추출된 커스텀 훅
 */
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from './useAuth';
import { useToast } from './useToast';
import { useConfirm } from './useConfirm';
import { getOrganization, updateOrganization, regenerateInviteCode, getCustomHolidays, addCustomHoliday, deleteCustomHoliday } from '../lib/firestore';
import { fetchPublicHolidays, groupHolidaysByMonth } from '../lib/holidayApi';
import { formatDateKr } from '../lib/dateUtils';
import { formatPhoneNumber } from './useOrgApplication';
import type { Organization } from '../types/organization';
import type { CustomHoliday } from '../types/holiday';
import { DEFAULT_ALLOTTED_HOURS } from '../schemas/beneficiary';
import { logger } from '../lib/logger';

/** Blob → data URI(base64) 문자열 변환 */
const blobToDataUrl = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error || new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
});

interface SettingsForm {
    name: string;
    adminEmail: string;
    address: string;
    phone: string;
    approvalLine: { title: string }[];
    hideApprovalLine: boolean;
    beneficiaryGroups: string[];
    excludeWeekends: boolean;
    excludeHolidays: boolean;
    /** 당사자 신규 등록 시 채워지는 월 배정시간 기본값 (시간/월) */
    defaultAllottedHours: number;
}

interface HolidayForm {
    date: string;
    name: string;
}

export default function useSettings() {
    const { userData, loading: authLoading } = useAuth();
    const { showToast } = useToast();
    const { confirm } = useConfirm();
    const [org, setOrg] = useState<Organization | null>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [sealUploading, setSealUploading] = useState(false);
    const [success, setSuccess] = useState(false);
    const [form, setForm] = useState<SettingsForm>({
        name: '',
        adminEmail: '',
        address: '',
        phone: '',
        approvalLine: [{ title: '담당' }, { title: '팀장' }],
        hideApprovalLine: false,
        beneficiaryGroups: [],
        excludeWeekends: true,
        excludeHolidays: true,
        defaultAllottedHours: DEFAULT_ALLOTTED_HOURS,
    });

    // 공휴일 관리 상태
    const [holidayYear, setHolidayYear] = useState(new Date().getFullYear());
    const [customHolidays, setCustomHolidays] = useState<CustomHoliday[]>([]);
    const [holidayForm, setHolidayForm] = useState<HolidayForm>({ date: '', name: '' });
    const [addingHoliday, setAddingHoliday] = useState(false);
    const [publicHolidays, setPublicHolidays] = useState<Record<string, { date: string; name: string }[]>>({});

    const orgId = userData?.organizationId;

    useEffect(() => {
        // 인증 정보가 아직 로딩 중이면 기다린다 — orgId 가 잠깐 비어 보이는 것뿐이다.
        if (authLoading) return;
        // 소속 기관이 없는 계정(예: 기관을 고르지 않은 채 admin 화면을 보는 슈퍼관리자)은
        // 불러올 설정이 없다. 여기서 로딩을 끝내지 않으면 스피너가 영원히 돈다.
        if (!orgId) {
            setLoading(false);
            return;
        }
        const fetch = async () => {
            try {
                const [data, holidays] = await Promise.all([
                    getOrganization(orgId),
                    getCustomHolidays(orgId),
                ]);
                if (data) {
                    const orgData = data as Organization;
                    setOrg(orgData);
                    setForm({
                        name: orgData.name || '',
                        adminEmail: orgData.adminEmail || '',
                        address: orgData.address || '',
                        phone: formatPhoneNumber(orgData.phone || ''),
                        approvalLine: (orgData.approvalLine && orgData.approvalLine.length > 0)
                            ? orgData.approvalLine
                            : [{ title: '담당' }, { title: '팀장' }],
                        hideApprovalLine: orgData.hideApprovalLine ?? false,
                        beneficiaryGroups: orgData.beneficiaryGroups || [],
                        excludeWeekends: orgData.excludeWeekends ?? true,
                        excludeHolidays: orgData.excludeHolidays ?? true,
                        defaultAllottedHours: orgData.defaultAllottedHours ?? DEFAULT_ALLOTTED_HOURS,
                    });
                }
                setCustomHolidays(holidays as CustomHoliday[]);
            } catch (err) {
                logger.error('기관 정보 로드 실패:', err);
        } finally {
                setLoading(false);
            }
        };
        fetch();
    }, [orgId, authLoading]);

    useEffect(() => {
        let cancelled = false;
        const loadHolidays = async () => {
            try {
                const map = await fetchPublicHolidays(holidayYear);
                if (!cancelled) setPublicHolidays(groupHolidaysByMonth(map));
            } catch (err) {
                logger.error('공휴일 로드 실패:', err);
        }
        };
        loadHolidays();
        return () => { cancelled = true; };
    }, [holidayYear]);

    const filteredCustomHolidays = useMemo(() => {
        return customHolidays
            .filter(h => h.date?.startsWith(String(holidayYear)))
            .sort((a, b) => a.date.localeCompare(b.date));
    }, [customHolidays, holidayYear]);

    const handleSave = async (e?: React.FormEvent | null, overrides?: Partial<SettingsForm>) => {
        if (e) e.preventDefault();
        if (!orgId) return;
        setSaving(true);
        const targetData = { ...form, ...overrides };
        try {
            await updateOrganization(orgId, {
                name: targetData.name.trim(),
                adminEmail: targetData.adminEmail.trim(),
                address: targetData.address.trim(),
                phone: targetData.phone.trim(),
                approvalLine: targetData.approvalLine.filter(a => a.title.trim()).map(a => ({ title: a.title.trim() })),
                hideApprovalLine: targetData.hideApprovalLine,
                beneficiaryGroups: targetData.beneficiaryGroups.map(g => g.trim()).filter(Boolean),
                excludeWeekends: targetData.excludeWeekends,
                excludeHolidays: targetData.excludeHolidays,
                defaultAllottedHours: targetData.defaultAllottedHours,
            });
            if (overrides) {
                setForm(targetData);
            }
            setSuccess(true);
            showToast('저장되었습니다.', 'success');
            setTimeout(() => setSuccess(false), 3000);
        } catch (err) {
            logger.error('저장 실패:', err);
        showToast('저장에 실패했습니다.', 'error');
        } finally {
            setSaving(false);
        }
    };

    // 기관 직인 업로드 — Storage URL이 아니라 압축 PNG data URI 로 org 문서에 즉시 저장한다.
    // (과거 html2canvas 캡처 출력에서 Storage 이미지는 CORS 미설정 시 직인이 누락됐다.
    //  네이티브 인쇄로 전환된 뒤에도 data URI 는 외부 로드 없이 안전)
    const handleSealUpload = async (file: File) => {
        if (!orgId) return;
        if (!file.type.startsWith('image/')) {
            showToast('이미지 파일만 업로드할 수 있습니다.', 'error');
            return;
        }
        setSealUploading(true);
        try {
            // 압축 라이브러리(~20KB gz)는 실제 업로드 시점에만 로드
            const { default: imageCompression } = await import('browser-image-compression');
            const compressed = await imageCompression(file, {
                maxSizeMB: 0.2,
                maxWidthOrHeight: 500,
                fileType: 'image/png', // 도장 투명 배경 보존
                useWebWorker: true,
            });
            const dataUrl = await blobToDataUrl(compressed);
            // Firestore 문서 1MB 한도에 여유를 둔 안전선 — 압축 후에도 과도하면 차단
            if (dataUrl.length > 500_000) {
                showToast('직인 이미지가 너무 큽니다. 더 작고 단순한 이미지를 사용해주세요.', 'error');
                return;
            }
            await updateOrganization(orgId, { sealImageDataUrl: dataUrl });
            setOrg(prev => prev ? { ...prev, sealImageDataUrl: dataUrl } : prev);
            showToast('직인이 저장되었습니다.', 'success');
        } catch (err) {
            logger.error('직인 업로드 실패:', err);
            showToast('직인 업로드에 실패했습니다.', 'error');
        } finally {
            setSealUploading(false);
        }
    };

    const handleSealDelete = async () => {
        if (!orgId) return;
        if (!await confirm({ message: '등록된 직인을 삭제하시겠습니까?', confirmColor: 'danger' })) return;
        try {
            await updateOrganization(orgId, { sealImageDataUrl: '' });
            setOrg(prev => prev ? { ...prev, sealImageDataUrl: '' } : prev);
            showToast('직인이 삭제되었습니다.', 'success');
        } catch (err) {
            logger.error('직인 삭제 실패:', err);
            showToast('직인 삭제에 실패했습니다.', 'error');
        }
    };

    // 전화번호 포맷팅 핸들러 (010-0000-0000)
    const handlePhoneChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const formatted = formatPhoneNumber(e.target.value);
        setForm(prev => ({ ...prev, phone: formatted }));
    }, []);

    const handleRegenCode = async () => {
        if (!orgId) return;
        if (!await confirm({ message: '초대 코드를 재발급하시겠습니까?\n기존 코드는 더 이상 사용할 수 없습니다.', confirmColor: 'warning' })) return;
        try {
            const newCode = await regenerateInviteCode(orgId);
            setOrg(prev => prev ? ({ ...prev, inviteCode: newCode }) : null);
            showToast('초대 코드를 재발급했습니다.', 'success');
        } catch (err) {
            // 재발급은 화면에 코드가 그대로 남아 실패가 보이지 않는다.
            // 기존 코드가 이미 무효화됐다고 오해한 채 배포하면 직원이 가입하지 못한다.
            logger.error('코드 재발급 실패:', err);
            showToast('초대 코드 재발급에 실패했습니다. 기존 코드는 그대로 유효합니다.', 'error');
        }
    };

    const handleAddHoliday = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!holidayForm.date || !holidayForm.name.trim() || !orgId) return;
        setAddingHoliday(true);
        try {
            const id = await addCustomHoliday(orgId, {
                date: holidayForm.date,
                name: holidayForm.name.trim(),
            });
            setCustomHolidays(prev => [...prev, { id, date: holidayForm.date, name: holidayForm.name.trim() }]);
            setHolidayForm({ date: '', name: '' });
        } catch (err) {
            logger.error('휴일 추가 실패:', err);
        showToast('휴일 추가에 실패했습니다.', 'error');
        } finally {
            setAddingHoliday(false);
        }
    };

    const handleDeleteHoliday = async (holidayId: string) => {
        if (!orgId) return;
        if (!await confirm({ message: '이 휴일을 삭제하시겠습니까?', confirmColor: 'danger' })) return;
        try {
            await deleteCustomHoliday(orgId, holidayId);
            setCustomHolidays(prev => prev.filter(h => h.id !== holidayId));
        } catch (err) {
            logger.error('휴일 삭제 실패:', err);
        showToast('휴일 삭제에 실패했습니다.', 'error');
        }
    };

    return {
        org, orgId, loading, saving, sealUploading, success,
        form, setForm,
        // 기관 직인
        handleSealUpload, handleSealDelete,
        // 공휴일
        holidayYear, setHolidayYear,
        holidayForm, setHolidayForm,
        addingHoliday, publicHolidays,
        filteredCustomHolidays,
        // 핸들러
        handleSave, handleRegenCode, handlePhoneChange,
        handleAddHoliday, handleDeleteHoliday,
        formatDate: formatDateKr,
    };
}
