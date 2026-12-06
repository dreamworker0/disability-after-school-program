import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { getBeneficiaries, addBeneficiary, updateBeneficiary, deleteBeneficiary } from '../lib/firestore/beneficiaries';
import {
  BeneficiaryDeletionBlockedError,
  BeneficiaryDeletionCheckFailedError,
} from '../lib/firestore/beneficiaryDeletionGuard';
import { getOrganization } from '../lib/firestore';
import { toLocalDateStr } from '../lib/dateUtils';
import { DEFAULT_ALLOTTED_HOURS } from '../schemas/beneficiary';
import type { Beneficiary, BeneficiaryFormData, BeneficiaryBasicFormData, BeneficiaryAdditionalFormData } from '../types/beneficiary';
import type { Organization } from '../types/organization';
import { useConfirmStore } from '../store/useConfirmStore';
import toast from '../lib/toast';
import { logger } from '../lib/logger';

/** 신규 등록/편집 폼 상태 — 이력 기록 필드(appliedYearMonth, changeReason)를 포함한다. */
export type BeneficiaryFormState = BeneficiaryFormData & {
  assignedStaffUids: string[];
  appliedYearMonth: string;
  changeReason: string;
};

export function useBeneficiaryManager() {
  const { userData } = useAuth();
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Bulk Input Modal state
  const [isBulkInputModalOpen, setIsBulkInputModalOpen] = useState(false);

  // Panel & Form state
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  
  // 구획별 수정 상태 추가
  const [editingBasicId, setEditingBasicId] = useState<string | null>(null);
  const [editingAdditionalId, setEditingAdditionalId] = useState<string | null>(null);

  const now = new Date();
  const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const today = toLocalDateStr(now);

  const [basicFormData, setBasicFormData] = useState<BeneficiaryBasicFormData>({
    name: '',
    birthDate: '',
    gender: '남',
    disabilityType: '지적',
    emoji: undefined,
    note: '',
  });

  /** 기관 설정의 배정시간 기본값 (미설정이면 제도 기본값 66). 신규 등록 폼의 초기값으로만 쓴다. */
  const defaultAllottedHours = organization?.defaultAllottedHours ?? DEFAULT_ALLOTTED_HOURS;

  const [additionalFormData, setAdditionalFormData] = useState<BeneficiaryAdditionalFormData>({
    allottedHours: DEFAULT_ALLOTTED_HOURS,
    isActive: true,
    registrationDate: today,
    terminationDate: '',
    appliedYearMonth: currentYM,
    changeReason: '',
  });

  const [formData, setFormData] = useState<BeneficiaryFormState>({
    name: '',
    birthDate: '',
    gender: '남',
    allottedHours: DEFAULT_ALLOTTED_HOURS,
    disabilityType: '지적',
    group: '',
    emoji: undefined,
    note: '',
    registrationDate: today,
    terminationDate: '',
    isActive: true,
    assignedStaffUids: [],
    appliedYearMonth: currentYM,
    changeReason: '',
  });

  const confirm = useConfirmStore(state => state.confirm);

  const fetchData = useCallback(async () => {
    if (!userData?.organizationId) return;
    try {
      setLoading(true);
      const [benData, orgData] = await Promise.all([
        getBeneficiaries(userData.organizationId),
        getOrganization(userData.organizationId),
      ]);
      setBeneficiaries(benData);
      setOrganization(orgData as Organization | null);
    } catch (error) {
      logger.error('Error fetching data:', error);
      toast.error('데이터를 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  }, [userData]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleEditBeneficiary = (b: Beneficiary) => {
    setEditingId(b.id);
    setFormData({
      name: b.name,
      birthDate: b.birthDate,
      gender: b.gender,
      allottedHours: b.allottedHours,
      disabilityType: b.disabilityType,
      group: b.group || '',
      emoji: b.emoji || undefined,
      note: b.note || '',
      registrationDate: b.registrationDate || today,
      terminationDate: b.terminationDate || '',
      isActive: b.isActive,
      assignedStaffUids: b.assignedStaffUids || [],
      appliedYearMonth: currentYM,
      changeReason: '정책/배정 정보 수정',
    });
    setShowAddForm(false);
  };

  const handleAddNew = () => {
    setEditingId(null);
    setSelectedBeneficiaryId(null);
    setFormData({
      name: '',
      birthDate: '',
      gender: '남',
      allottedHours: defaultAllottedHours,
      disabilityType: '지적',
      group: '',
      emoji: undefined,
      note: '',
      registrationDate: today,
      terminationDate: '',
      isActive: true,
      assignedStaffUids: [],
      appliedYearMonth: currentYM,
      changeReason: '',
    });
    setShowAddForm(true);
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setShowAddForm(false);
  };

  const handleEditBasic = (b: Beneficiary) => {
    setEditingBasicId(b.id);
    setEditingAdditionalId(null); // 다른 편집 모드는 닫기
    setBasicFormData({
      name: b.name,
      birthDate: b.birthDate,
      gender: b.gender,
      disabilityType: b.disabilityType,
      emoji: b.emoji || undefined,
      note: b.note || '',
    });
  };

  const handleCancelBasic = () => {
    setEditingBasicId(null);
  };

  const handleSaveBasic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData?.organizationId || !editingBasicId) return;

    try {
      await updateBeneficiary(editingBasicId, {
        name: basicFormData.name,
        birthDate: basicFormData.birthDate,
        gender: basicFormData.gender,
        disabilityType: basicFormData.disabilityType,
        emoji: basicFormData.emoji || undefined,
        note: basicFormData.note || ''
      });
      toast.success('기본 정보가 수정되었습니다.');
      setEditingBasicId(null);
      fetchData();
    } catch (error) {
      logger.error('Error saving basic info:', error);
      toast.error('기본 정보 저장에 실패했습니다.');
    }
  };

  const handleEditAdditional = (b: Beneficiary) => {
    setEditingAdditionalId(b.id);
    setEditingBasicId(null); // 다른 편집 모드는 닫기
    setAdditionalFormData({
      allottedHours: b.allottedHours,
      isActive: b.isActive,
      registrationDate: b.registrationDate || today,
      terminationDate: b.terminationDate || '',
      appliedYearMonth: currentYM,
      changeReason: '정책 및 배정 정보 변경',
    });
  };

  const handleCancelAdditional = () => {
    setEditingAdditionalId(null);
  };

  const handleSaveAdditional = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData?.organizationId || !editingAdditionalId) return;

    try {
      const original = beneficiaries.find(b => b.id === editingAdditionalId);
      if (!original) return;

      let newHistory = original.history || [];

      // 항상 명시적으로 이력 추가
      const historyItem = {
        appliedYearMonth: additionalFormData.appliedYearMonth || currentYM,
        allottedHours: additionalFormData.allottedHours,
        isActive: additionalFormData.isActive,
        updatedAt: new Date().toISOString(),
        reason: additionalFormData.changeReason || '정책 정보 변경'
      };

      newHistory = [
        ...newHistory.filter(h => h.appliedYearMonth !== historyItem.appliedYearMonth),
        historyItem
      ];

      await updateBeneficiary(editingAdditionalId, {
        allottedHours: additionalFormData.allottedHours,
        isActive: additionalFormData.isActive,
        registrationDate: additionalFormData.registrationDate,
        terminationDate: additionalFormData.terminationDate || '',
        history: newHistory
      });

      toast.success('추가 정보가 수정되었습니다.');
      setEditingAdditionalId(null);
      fetchData();
    } catch (error) {
      logger.error('Error saving additional info:', error);
      toast.error('추가 정보 저장에 실패했습니다.');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData?.organizationId) return;

    try {
      const { appliedYearMonth, changeReason, ...rawFormData } = formData;

      if (editingId) {
        const original = beneficiaries.find(b => b.id === editingId);
        let newHistory = original?.history || [];

        const isPolicyChanged = !original ||
          original.allottedHours !== formData.allottedHours ||
          original.isActive !== formData.isActive ||
          original.registrationDate !== formData.registrationDate ||
          (original.terminationDate || '') !== (formData.terminationDate || '') ||
          original.note !== formData.note;

        if (isPolicyChanged) {
          const historyItem = {
            appliedYearMonth: formData.appliedYearMonth || currentYM,
            allottedHours: formData.allottedHours,
            isActive: formData.isActive,
            updatedAt: new Date().toISOString(),
            reason: formData.changeReason || '정책 정보 변경'
          };
          
          newHistory = [
            ...newHistory.filter(h => h.appliedYearMonth !== historyItem.appliedYearMonth),
            historyItem
          ];
        }

        await updateBeneficiary(editingId, {
          ...rawFormData,
          history: newHistory
        });
        toast.success('수정되었습니다.');
      } else {
        const firstYM = formData.registrationDate ? formData.registrationDate.substring(0, 7) : currentYM;
        const initialHistory = [{
          appliedYearMonth: firstYM,
          allottedHours: formData.allottedHours,
          isActive: formData.isActive,
          updatedAt: new Date().toISOString(),
          reason: '최초 시스템 등록'
        }];

        await addBeneficiary(userData.organizationId, {
          ...rawFormData,
          history: initialHistory
        });
        toast.success('등록되었습니다.');
      }
      handleCancelEdit();
      fetchData();
    } catch (error) {
      logger.error('Error saving beneficiary:', error);
      toast.error('저장에 실패했습니다.');
    }
  };

  const handleDelete = useCallback(async (b: Beneficiary) => {
    const isConfirmed = await confirm({
      title: '삭제 확인',
      message: `'${b.name}' 이용자를 삭제하시겠습니까?\n활동계획·월별 활동정보·반별 매칭 배정도 함께 삭제됩니다.\n(활동기록이 있으면 삭제되지 않습니다)\n이 작업은 되돌릴 수 없습니다.`,
      confirmText: '삭제',
      confirmColor: 'danger'
    });

    if (isConfirmed) {
      try {
        await deleteBeneficiary(b.id, b.orgId);
        toast.success('삭제되었습니다.');
        fetchData();
      } catch (error) {
        // 보존 대상(활동기록)이 남아 있으면 삭제 대신 '종결' 생명주기로 안내한다.
        if (error instanceof BeneficiaryDeletionBlockedError) {
          const detail = error.blocks.map(x => `${x.label} ${x.count}건`).join(', ');
          await confirm({
            title: '삭제할 수 없습니다',
            message: `'${b.name}' 이용자에게 ${detail}이(가) 남아 있습니다.\n활동기록은 정산·증빙 근거라 이용자와 함께 지울 수 없습니다.\n\n더 이상 이용하지 않는다면 삭제 대신 '종결일자'를 입력해 주세요.\n(이용자 카드 → 배정 정보 수정 → 종결일자)\n종결월이 지나면 반별 매칭·월간활동보고서 대상에서 자동으로 빠집니다.`,
            confirmText: '확인',
            cancelText: '닫기',
          });
          return;
        }
        if (error instanceof BeneficiaryDeletionCheckFailedError) {
          logger.warn('이용자 참조 확인 실패 — 삭제를 중단했습니다.', error);
          toast.error('연결된 기록을 확인하지 못해 삭제를 중단했습니다. 잠시 후 다시 시도해 주세요.');
          return;
        }
        // 권한 오류를 일반 실패 문구로 덮으면 원인이 가려진다 — 무엇이 막혔는지 밝힌다.
        // (자동 로그아웃·리다이렉트는 하지 않는다 — AI_RULES.md)
        if ((error as { code?: string })?.code === 'permission-denied') {
          logger.error('이용자 삭제 권한 거부', error);
          toast.error('삭제 권한이 없어 중단했습니다. 종속 데이터가 일부 정리됐을 수 있으니 관리자에게 문의해 주세요.');
          return;
        }
        logger.error('Error deleting:', error);
        toast.error('삭제에 실패했습니다.');
      }
    }
  }, [confirm, fetchData]);

  const handleToggleActive = useCallback(async (b: Beneficiary, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!userData?.organizationId) return;
    
    try {
      const now = new Date();
      const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const nextActive = !b.isActive;
      
      const historyItem = {
        appliedYearMonth: currentYM,
        allottedHours: b.allottedHours,
        isActive: nextActive,
        updatedAt: now.toISOString(),
        reason: nextActive ? '당사자 이용 재개 (활성화)' : '당사자 이용 일시 중단 (비활성화)'
      };
      
      const newHistory = [
        ...(b.history || []).filter(h => h.appliedYearMonth !== historyItem.appliedYearMonth),
        historyItem
      ];
      
      await updateBeneficiary(b.id, { 
        isActive: nextActive,
        history: newHistory
      });
      toast.success(nextActive ? '활성화 되었습니다.' : '비활성화 되었습니다.');
      fetchData();
    } catch (error) {
      logger.error('Error toggling active status:', error);
      toast.error('상태 변경에 실패했습니다.');
    }
  }, [userData?.organizationId, fetchData]);

  const filtered = beneficiaries
    .filter(b => b.name.includes(searchTerm) || b.disabilityType.includes(searchTerm))
    .sort((a, b) => a.name.localeCompare(b.name));

  return {
    userData,
    beneficiaries,
    organization,
    defaultAllottedHours,
    loading,
    searchTerm,
    setSearchTerm,
    isBulkInputModalOpen,
    setIsBulkInputModalOpen,
    selectedBeneficiaryId,
    setSelectedBeneficiaryId,
    editingId,
    setEditingId,
    editingBasicId,
    setEditingBasicId,
    editingAdditionalId,
    setEditingAdditionalId,
    showAddForm,
    setShowAddForm,
    formData,
    setFormData,
    basicFormData,
    setBasicFormData,
    additionalFormData,
    setAdditionalFormData,
    handleEditBeneficiary,
    handleEditBasic,
    handleCancelBasic,
    handleSaveBasic,
    handleEditAdditional,
    handleCancelAdditional,
    handleSaveAdditional,
    handleAddNew,
    handleCancelEdit,
    handleSave,
    handleDelete,
    handleToggleActive,
    filtered,
    fetchData,
  };
}
