 
import { useState, useMemo, useEffect } from 'react';
import { getPrograms } from '../lib/firestore/programs';
import { addActivityRecord, updateActivityRecord, getActivityRecordById, ActivityRecordConflictError } from '../lib/firestore/activityRecords';
import toast from '../lib/toast';
import type { ActivityPlan } from '../types/activityPlan';
import type { ActivityRecord, ActivityRecordFormData } from '../types/activityRecord';
import type { Beneficiary } from '../types/beneficiary';
import type { User as AppUser } from '../types/user';
import type { Program } from '../types/program';
import { resolveNewProgramDefaults } from '../lib/activityPlanProgramCategory';

import { logger } from '../lib/logger';

const DEFAULT_TIMES: Record<string, { start: string, end: string }> = {
  '오전송영': { start: '09:00', end: '09:30' },
  '오전': { start: '09:30', end: '12:00' },
  '점심': { start: '12:00', end: '13:00' },
  '오후1': { start: '13:00', end: '15:00' },
  '오후2': { start: '15:00', end: '17:30' },
  '오후송영': { start: '17:30', end: '18:00' }
};

const REQUIRED_SLOTS = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'];

interface UseActivityRecordModalProps {
  isOpen: boolean;
  selectedDate: string;
  selectedClient: string;
  clientGroup: string;
  plans: ActivityPlan[];
  records: ActivityRecord[];
  setRecords: React.Dispatch<React.SetStateAction<ActivityRecord[]>>;
  beneficiaries: Beneficiary[];
  employees: AppUser[];
  organizationId: string;
  userId: string;
  dailyPlanTemplate?: { id: string; name: string; startTime: string; endTime: string; }[];
}

export function useActivityRecordModal(props: UseActivityRecordModalProps) {
  const {
    isOpen,
    selectedDate,
    selectedClient,
    clientGroup,
    plans,
    records,
    setRecords,
    beneficiaries,
    organizationId,
    userId,
    dailyPlanTemplate
  } = props;

  const [programs, setPrograms] = useState<Program[]>([]);
  const [editingSlot, setEditingSlot] = useState<string | null>(null);
  const [isRecordEditing, setIsRecordEditing] = useState(false);

  // '새로운 프로그램 분류 지정' 모달 상태 — 활동계획 화면과 동일하게, 분류표에 없는
  // 프로그램명으로 활동내용을 수정하면 저장 전에 대분류/중분류를 지정하도록 한다.
  // 지정하지 않으면 월별 보고서에서 대분류가 '내부'로 처리된다(useMonthlyCalculations).
  const [newProgramModalOpen, setNewProgramModalOpen] = useState(false);
  const [pendingNewPrograms, setPendingNewPrograms] = useState<{ subCategory: string; mainCategory: string; midCategory: string }[]>([]);
  const [submitCallback, setSubmitCallback] = useState<(() => Promise<void>) | null>(null);

  // 분류표 등록 여부 판별용 이름 집합. getPrograms 는 활성/비활성 전체를 반환하므로
  // 비활성 프로그램을 신규로 오인해 중복 등록하지 않는다.
  // 보고서 매칭(getSlotCategory: subCategory.trim() 비교)·사용자 입력(trim)과 일관되게 trim 후 비교
  const knownProgramNames = useMemo(
    () => new Set(programs.map(p => p.subCategory.trim()).filter(Boolean)),
    [programs]
  );

  const client = beneficiaries.find(b => b.id === selectedClient);
  const selectedClientName = client?.name || '';

  const dynamicSlots = useMemo(() => {
    return dailyPlanTemplate?.length ? dailyPlanTemplate.map(t => t.name) : REQUIRED_SLOTS;
  }, [dailyPlanTemplate]);

  const getSlotDefaultTime = (slotName: string) => {
    const tpl = dailyPlanTemplate?.find(t => t.name === slotName);
    if (tpl) return { start: tpl.startTime, end: tpl.endTime };
    return DEFAULT_TIMES[slotName] || { start: '09:00', end: '10:00' };
  };

  const hiddenSlots = useMemo(() => {
    if (!isOpen) return [];
    return records
      .filter(r => r.date === selectedDate && r.beneficiaryId === selectedClient && r.status === 'hidden' && r.timeSlot)
      .map(r => r.timeSlot as string);
  }, [isOpen, records, selectedDate, selectedClient]);



  useEffect(() => {
    if (isOpen) {
      setIsRecordEditing(false);
      setEditingSlot(null);
    }
  }, [isOpen, selectedDate, selectedClient]);

  useEffect(() => {
    if (isOpen && organizationId) {
      getPrograms(organizationId).then(setPrograms).catch(console.error);
    }
  }, [isOpen, organizationId]);

  const handleSlotDelete = async (slot: string, record: ActivityRecord | undefined) => {
    try {
      if (record?.id) {
        setRecords(prev => prev.map(r => r.id === record.id ? { ...r, status: 'hidden', programCategory: '', supportContent: '' } : r));
        toast.success('항목이 제거되었습니다.');
        await updateActivityRecord(record.id, { status: 'hidden', programCategory: '', supportContent: '' });
      } else {
        if (!organizationId || !userId) {
          toast.error('권한 정보가 없어 삭제할 수 없습니다.');
          return;
        }
        const defTime = getSlotDefaultTime(slot);
        const hiddenRecordData: ActivityRecordFormData = {
          date: selectedDate,
          beneficiaryId: selectedClient,
          beneficiaryName: selectedClientName,
          timeSlot: slot,
          programCategory: '',
          startTime: defTime.start,
          endTime: defTime.end,
          status: 'hidden',
          supportContent: '',
          paymentApproved: false,
          paymentModified: false,
        };
        const tempId = `temp_${new Date().getTime()}`;
        setRecords(prev => [...prev, { 
          id: tempId, 
          orgId: organizationId,
          createdBy: userId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...hiddenRecordData 
        } as ActivityRecord]);
        toast.success('항목이 제거되었습니다.');
        const docId = await addActivityRecord(organizationId, userId, hiddenRecordData);
        setRecords(prev => prev.map(r => r.id === tempId ? { ...r, id: docId } : r));
      }
    } catch (err: unknown) {
      logger.error('Delete error:', err);
        toast.error(`삭제 중 오류가 발생했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}`);
    }
  };

  const handleSlotRestore = async (slot: string, record: ActivityRecord | undefined) => {
    if (record?.id) {
      try {
        await updateActivityRecord(record.id, { status: 'completed' });
        setRecords(prev => prev.map(r => r.id === record.id ? { ...r, status: 'completed' } : r));
        toast.success(`${slot} 항목이 복원되었습니다.`);
      } catch (err) {
        logger.error(err);
        toast.error('복원에 실패했습니다.');
      }
    }
  };

  const performAddOrUpdate = async (record: ActivityRecord | undefined, sourcePlan: ActivityPlan | undefined, timeSlot: string, field: string, value: string) => {
    try {
      if (record && record.id) {
        let newStatus = record.status;
        if (field === 'supportContent' || field === 'programCategory') {
          newStatus = 'completed';
        }
        try {
          // 온라인 동시편집 가드: 내가 본 시점(updatedAt) 이후 남이 먼저 고쳤으면 충돌로 처리
          const newUpdatedAt = await updateActivityRecord(
            record.id, { [field]: value, status: newStatus }, record.updatedAt || undefined
          );
          setRecords(prev => prev.map(r => r.id === record.id
            ? { ...r, [field]: value, status: newStatus, updatedAt: typeof newUpdatedAt === 'string' && newUpdatedAt ? newUpdatedAt : r.updatedAt }
            : r));
          toast.success('저장되었습니다.', { id: 'auto-save' });
        } catch (err) {
          if (err instanceof ActivityRecordConflictError) {
            // 무음 덮어쓰기 금지 — 최신본으로 갱신하고 사용자에게 알림
            const fresh = organizationId ? await getActivityRecordById(organizationId, record.id).catch(() => null) : null;
            if (fresh) setRecords(prev => prev.map(r => r.id === record.id ? fresh : r));
            toast.error('다른 사용자가 이 기록을 먼저 수정했어요. 최신 내용으로 새로고침했습니다. 확인 후 다시 저장해 주세요.', { id: 'conflict', duration: 6000 });
            return;
          }
          throw err; // 그 외 오류는 아래 공통 처리로
        }
      } else {
        if (!organizationId || !userId) return;
        // 기타 슬롯의 activityNote(일일 종합 특이사항)는 빈 값도 저장 허용
        // → 사용자가 명시적으로 지운 경우 isExplicitlyCleared가 true가 되어 다음 열기 시 빈 상태 유지
        const isNoteField = timeSlot === '기타' && field === 'activityNote';
        if (!isNoteField && (!value || value.trim() === '')) return;
        
        const newStatus = 'completed';
        const defTime = getSlotDefaultTime(timeSlot);

        const newRecordData: ActivityRecordFormData = {
          date: selectedDate,
          beneficiaryId: selectedClient,
          beneficiaryName: selectedClientName,
          timeSlot: timeSlot,
          programCategory: sourcePlan?.program || '',
          startTime: sourcePlan?.startTime || defTime.start,
          endTime: sourcePlan?.endTime || defTime.end,
          status: newStatus as 'completed' | 'hidden',
          supportContent: '',
          paymentApproved: false,
          paymentModified: false
        };
        (newRecordData as Record<string, unknown>)[field] = value;

        const docId = await addActivityRecord(organizationId, userId, newRecordData);
        const newRecord = {
          id: docId,
          orgId: organizationId,
          createdBy: userId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...newRecordData
        } as ActivityRecord;
        setRecords(prev => [...prev, newRecord]);
        toast.success('새 항목으로 저장되었습니다.', { id: 'auto-save' });
      }
    } catch (err) {
      logger.error(err);
        toast.error('저장에 실패했습니다.');
    }
  };

  /**
   * 진행 프로그램(programCategory)을 분류표에 없는 값으로 수정하면 저장 전에
   * '새로운 프로그램 분류 지정' 모달을 띄워 대분류/중분류를 지정하게 한다.
   * 그 외 필드(시간·특이사항 등)나 이미 등록된 프로그램은 즉시 저장한다.
   */
  const handleAddOrUpdate = async (record: ActivityRecord | undefined, sourcePlan: ActivityPlan | undefined, timeSlot: string, field: string, value: string) => {
    if (field === 'programCategory') {
      const name = (value || '').trim();
      if (name && !knownProgramNames.has(name)) {
        // 삭제된 프로그램이 계획에 대분류를 남겼다면 그 값으로 복원, 없으면 '기타'
        setPendingNewPrograms(resolveNewProgramDefaults([name], plans));
        setSubmitCallback(() => () => performAddOrUpdate(record, sourcePlan, timeSlot, field, name));
        setNewProgramModalOpen(true);
        return;
      }
    }
    await performAddOrUpdate(record, sourcePlan, timeSlot, field, value);
  };

  /** 신규 프로그램 등록 후 분류표(programs)를 갱신해 콤보박스·재판별에 반영한다. */
  const handleNewProgramSuccess = () => {
    if (!organizationId) return;
    getPrograms(organizationId).then(setPrograms).catch(logger.error);
  };

  const handleSubstituteStaffChange = async (
    record: ActivityRecord | undefined,
    patch: { substituteStaffId?: string; substituteStaffName?: string; substituteStaffNameOverride?: string }
  ) => {
    try {
      if (record && record.id) {
        await updateActivityRecord(record.id, patch);
        setRecords(prev => prev.map(r => r.id === record?.id ? { ...r, ...patch } : r));
        toast.success('대체인력이 설정되었습니다.', { id: 'auto-save-staff' });
      } else {
        if (!organizationId || !userId) return;
        const newRecordData: ActivityRecordFormData = {
          date: selectedDate,
          beneficiaryId: selectedClient,
          beneficiaryName: selectedClientName,
          timeSlot: '기타',
          programCategory: '',
          startTime: '09:00',
          endTime: '18:00',
          status: 'completed',
          supportContent: '',
          paymentApproved: false,
          paymentModified: false,
          substituteStaffId: patch.substituteStaffId ?? '',
          substituteStaffName: patch.substituteStaffName ?? '',
          substituteStaffNameOverride: patch.substituteStaffNameOverride ?? ''
        };
        const docId = await addActivityRecord(organizationId, userId, newRecordData);
        setRecords(prev => [...prev, { 
          id: docId, 
          orgId: organizationId,
          createdBy: userId,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          ...newRecordData 
        } as ActivityRecord]);
        toast.success('대체인력이 설정되었습니다.', { id: 'auto-save-staff' });
      }
    } catch (err) {
      logger.error(err);
        toast.error('대체인력 설정에 실패했습니다.');
    }
  };

  /** 계획틀에 없는 시간대를 수동 추가 (빈 기록 생성 → extra slot card로 자동 표시) */
  const handleAddCustomSlot = async (slotName: string, startTime: string, endTime: string) => {
    if (!organizationId || !userId) {
      toast.error('권한 정보가 없어 추가할 수 없습니다.');
      return;
    }
    if (!slotName.trim() || !startTime || !endTime) {
      toast.error('시간대 이름과 시작·종료 시간을 모두 입력해 주세요.');
      return;
    }
    try {
      const newRecordData: ActivityRecordFormData = {
        date: selectedDate,
        beneficiaryId: selectedClient,
        beneficiaryName: selectedClientName,
        timeSlot: slotName.trim(),
        programCategory: '',
        startTime,
        endTime,
        status: 'completed',
        supportContent: '',
        paymentApproved: false,
        paymentModified: false,
      };
      const tempId = `temp_custom_${Date.now()}`;
      setRecords(prev => [...prev, {
        id: tempId,
        orgId: organizationId,
        createdBy: userId,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        ...newRecordData,
      } as ActivityRecord]);
      const docId = await addActivityRecord(organizationId, userId, newRecordData);
      setRecords(prev => prev.map(r => r.id === tempId ? { ...r, id: docId } : r));
      toast.success(`${slotName} 시간대가 추가되었습니다.`);
    } catch (err) {
      logger.error('Custom slot add error:', err);
      toast.error('시간대 추가에 실패했습니다.');
    }
  };

  const handleSaveAll = async () => {
    try {
      const promises: Promise<unknown>[] = [];
      const updatedRecords: ActivityRecord[] = [...records];
      
      for (const slot of dynamicSlots) {
        if (hiddenSlots.includes(slot)) continue;
        
        const record = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
        const plan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.clientId === selectedClient);
        const groupPlan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.group === clientGroup && !p.clientId);
        const currentPlan = plan || groupPlan;
        
        if (record) {
          if (record.status !== 'completed' && record.status !== 'hidden') {
            promises.push(updateActivityRecord(record.id!, { status: 'completed' }));
            const index = updatedRecords.findIndex(r => r.id === record.id);
            if (index !== -1) updatedRecords[index] = { ...updatedRecords[index], status: 'completed' };
          }
        } else {
          if (!organizationId || !userId) continue;
          const defTime = getSlotDefaultTime(slot);
          
          const newRecordData: ActivityRecordFormData = {
            date: selectedDate,
            beneficiaryId: selectedClient,
            beneficiaryName: selectedClientName,
            timeSlot: slot,
            programCategory: currentPlan?.program || '',
            startTime: currentPlan?.startTime || defTime.start,
            endTime: currentPlan?.endTime || defTime.end,
            status: 'completed',
            supportContent: '',
            paymentApproved: false,
            paymentModified: false
          };
          promises.push(
            addActivityRecord(organizationId, userId, newRecordData).then(docId => {
              updatedRecords.push({ 
                id: docId, 
                orgId: organizationId,
                createdBy: userId,
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                ...newRecordData 
              } as ActivityRecord);
            })
          );
        }
      }
      
      await Promise.all(promises);
      setRecords(updatedRecords);
      toast.success('활동 기록이 완료되었습니다.', { id: 'save-all' });
      
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setTimeout(() => {
        setIsRecordEditing(false);
      }, 150);
      
    } catch (error) {
      logger.error(error);
        toast.error('기록 완료 처리 중 오류가 발생했습니다.');
    }
  };

  return {
    programs,
    editingSlot,
    setEditingSlot,
    isRecordEditing,
    setIsRecordEditing,
    client,
    selectedClientName,
    dynamicSlots,
    hiddenSlots,
    getSlotDefaultTime,
    handleSlotDelete,
    handleSlotRestore,
    handleAddOrUpdate,
    handleSubstituteStaffChange,
    handleAddCustomSlot,
    handleSaveAll,
    // 새로운 프로그램 분류 지정 모달
    newProgramModalOpen,
    setNewProgramModalOpen,
    pendingNewPrograms,
    setPendingNewPrograms,
    submitCallback,
    setSubmitCallback,
    handleNewProgramSuccess
  };
}
