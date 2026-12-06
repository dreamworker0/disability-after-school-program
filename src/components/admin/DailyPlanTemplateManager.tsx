/**
 * DailyPlanTemplateManager — 하루 계획틀 관리 페이지
 */
import { useState, useEffect, useCallback } from 'react';
import { Clock, Plus } from 'lucide-react';
import toast from '../../lib/toast';
import { useAuth } from '../../hooks/useAuth';
import { useConfirm } from '../../hooks/useConfirm';
import {
  getDailyPlanTemplates,
  addDailyPlanTemplate,
  updateDailyPlanTemplate,
  deleteDailyPlanTemplate,
  getBeneficiaries,
  getOrganization,
} from '../../lib/firestore';
import {
  getBeneficiaryMonthlyActivitiesByMonth,
  getMonthlyActivitiesByTemplate,
} from '../../lib/firestore/beneficiaryMonthlyActivities';
import { format } from 'date-fns';
import type { DailyPlanTemplate, DailyPlanTemplateSlot, SlotsByWeekday } from '../../types/dailyPlanTemplate';
import { WEEKDAY_ORDER } from '../../types/dailyPlanTemplate';
import DailyPlanTemplateModal from './DailyPlanTemplateModal';
import DailyPlanTemplateCard from './DailyPlanTemplate/DailyPlanTemplateCard';
import DailyPlanTemplateList from './DailyPlanTemplate/DailyPlanTemplateList';
import type { DailyPlanTemplateItem, DailyPlanTemplateSaveData, SlotsByWeekdayItems } from './DailyPlanTemplate/types';

// DailyPlanTemplateSlot ↔ DailyPlanTemplateItem 변환 (모달 재사용)
function toModalItems(slots: DailyPlanTemplateSlot[]): DailyPlanTemplateItem[] {
  return slots.map(s => ({ id: s.id, name: s.name, startTime: s.startTime, endTime: s.endTime }));
}
function fromModalItems(items: DailyPlanTemplateItem[]): DailyPlanTemplateSlot[] {
  return items.map(i => ({ id: i.id, name: i.name, startTime: i.startTime, endTime: i.endTime }));
}
function toModalWeekdayItems(map: SlotsByWeekday | undefined): SlotsByWeekdayItems | undefined {
  if (!map) return undefined;
  const out: SlotsByWeekdayItems = {};
  for (const w of WEEKDAY_ORDER) {
    const arr = map[w];
    if (arr && arr.length > 0) out[w] = toModalItems(arr);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}
function fromModalWeekdayItems(map: SlotsByWeekdayItems | undefined): SlotsByWeekday | undefined {
  if (!map) return undefined;
  const out: SlotsByWeekday = {};
  for (const w of WEEKDAY_ORDER) {
    const arr = map[w];
    if (arr && arr.length > 0) out[w] = fromModalItems(arr);
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export default function DailyPlanTemplateManager() {
  const { userData } = useAuth();
  const { confirm } = useConfirm();
  const orgId = userData?.organizationId ?? '';

  const [templates, setTemplates] = useState<DailyPlanTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  // 기관 기존 dailyPlanTemplate 슬롯 (마이그레이션 소스)
  const [legacySlots, setLegacySlots] = useState<DailyPlanTemplateSlot[]>([]);
  // 이용자별 사용 현황: templateId → 이용자 이름 목록
  const [usageMap, setUsageMap] = useState<Record<string, string[]>>({});
  // 목록에서 선택된 계획틀 (우측 상세에 표시)
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // 모달 상태
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<DailyPlanTemplate | null>(null);
  // 새 계획틀 이름 입력
  const [newLabel, setNewLabel] = useState('');
  const [showLabelInput, setShowLabelInput] = useState(false);

  const load = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    try {
      const currentMonth = format(new Date(), 'yyyy-MM');
      const [tmplList, benList, org, monthlyActs] = await Promise.all([
        getDailyPlanTemplates(orgId),
        getBeneficiaries(orgId),
        getOrganization(orgId),
        getBeneficiaryMonthlyActivitiesByMonth(orgId, currentMonth)
      ]);
      setTemplates(tmplList);
      // 선택이 없거나 삭제된 계획틀을 가리키면 첫 번째 항목으로 되돌린다.
      setSelectedId(prev => (prev && tmplList.some(t => t.id === prev) ? prev : tmplList[0]?.id ?? null));
      // 기존 organization.dailyPlanTemplate 슬롯 저장
      const legacy = (org?.dailyPlanTemplate ?? []).map(s => ({
        id: s.id,
        name: s.name,
        startTime: s.startTime,
        endTime: s.endTime,
      }));
      setLegacySlots(legacy);
      // 이용자별 사용 현황 집계
      const map: Record<string, string[]> = {};
      benList.forEach(b => {
        const act = monthlyActs.find(m => m.beneficiaryId === b.id);
        if (act?.dailyPlanTemplateId) {
          if (!map[act.dailyPlanTemplateId]) map[act.dailyPlanTemplateId] = [];
          map[act.dailyPlanTemplateId].push(b.name);
        }
      });
      setUsageMap(map);
    } catch {
      toast.error('계획틀 목록을 불러오지 못했습니다.');
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => { load(); }, [load]);

  const selectedTemplate = templates.find(t => t.id === selectedId) ?? null;

  // 기존 기관 설정(dailyPlanTemplate)을 새 계획틀로 가져오기
  const handleImportLegacy = async () => {
    if (legacySlots.length === 0) {
      toast.error('가져올 기존 설정이 없습니다.');
      return;
    }
    
    // 중복되지 않는 고유한 이름 동적 계산
    const baseLabel = '기본형';
    let targetLabel = baseLabel;
    let counter = 1;
    while (templates.some(t => t.label === targetLabel)) {
      targetLabel = `${baseLabel}_백업${counter > 1 ? `(${counter})` : ''}`;
      counter++;
    }
    
    const ok = await confirm({
      title: '기존 설정 가져오기',
      message: `기존에 설정된 ${legacySlots.length}개 항목을 '${targetLabel}' 계획틀로 추가할까요?`,
      confirmText: '추가',
    });
    if (!ok) return;
    try {
      await addDailyPlanTemplate(orgId, { label: targetLabel, slots: legacySlots });
      toast.success(`'${targetLabel}' 계획틀이 추가되었습니다.`);
      await load();
    } catch {
      toast.error('가져오기에 실패했습니다.');
    }
  };

  // 계획틀 이름 확인 후 모달 열기 (신규)
  const handleAddClick = () => {
    setNewLabel('');
    setShowLabelInput(true);
  };

  const handleLabelConfirm = () => {
    const label = newLabel.trim();
    if (!label) { toast.error('계획틀 이름을 입력해주세요.'); return; }
    if (templates.some(t => t.label === label)) {
      toast.error(`이미 '${label}' 이름의 계획틀이 존재합니다.`);
      return;
    }
    setEditingTemplate({
      id: '',
      orgId,
      label,
      slots: [],
      slotsByWeekday: undefined,
      createdAt: '',
      updatedAt: '',
    });
    setShowLabelInput(false);
    setModalOpen(true);
  };

  // 수정 버튼
  const handleEditClick = (tmpl: DailyPlanTemplate) => {
    setEditingTemplate(tmpl);
    setModalOpen(true);
  };

  // 모달에서 저장
  const handleSave = async (data: DailyPlanTemplateSaveData) => {
    if (!editingTemplate) return;
    const slots = fromModalItems(data.slots);
    const slotsByWeekday = fromModalWeekdayItems(data.slotsByWeekday);
    if (editingTemplate.id === '') {
      // 신규 — 추가한 계획틀을 바로 선택해 상세로 보여준다.
      const newId = await addDailyPlanTemplate(orgId, { label: editingTemplate.label, slots, slotsByWeekday });
      setSelectedId(newId);
      toast.success(`'${editingTemplate.label}' 계획틀이 추가되었습니다.`);
    } else {
      // 수정 — slotsByWeekday는 항상 전달하여 override 제거도 반영
      await updateDailyPlanTemplate(orgId, editingTemplate.id, { slots, slotsByWeekday });
      toast.success('계획틀이 수정되었습니다.');
    }
    await load();
  };

  // 계획틀 이름 수정 (인라인)
  const handleLabelChange = async (tmpl: DailyPlanTemplate, target: HTMLInputElement) => {
    const trimmed = target.value.trim();
    if (!trimmed || trimmed === tmpl.label) {
      target.value = tmpl.label;
      return;
    }
    if (templates.some(t => t.id !== tmpl.id && t.label === trimmed)) {
      toast.error(`이미 '${trimmed}' 이름의 계획틀이 존재합니다.`);
      target.value = tmpl.label;
      return;
    }
    try {
      await updateDailyPlanTemplate(orgId, tmpl.id, { label: trimmed });
      toast.success('이름이 변경되었습니다.');
      await load();
    } catch {
      toast.error('이름 변경에 실패했습니다.');
      target.value = tmpl.label;
    }
  };

  // 삭제
  const handleDelete = async (tmpl: DailyPlanTemplate) => {
    // usageMap 은 이번 달만 집계한 값이라 삭제 판단 기준으로 쓸 수 없다.
    // (지난달·다음달에만 연결된 계획틀이 "0명"으로 보여 경고 없이 지워졌다)
    // 전 기간 참조를 조회하고, 조회 자체가 실패하면 삭제를 막는다(fail-closed).
    let refs;
    try {
      refs = await getMonthlyActivitiesByTemplate(orgId, tmpl.id);
    } catch {
      toast.error('연결된 이용자를 확인하지 못해 삭제를 중단했습니다. 잠시 후 다시 시도해 주세요.');
      return;
    }

    const months = new Set(refs.map(r => r.yearMonth).filter(Boolean));
    const confirmMsg = refs.length > 0
      ? `'${tmpl.label}' 계획틀은 ${months.size}개월에 걸쳐 ${refs.length}건의 이용자 월별 활동에 연결되어 있습니다.\n삭제하면 해당 연결이 해제됩니다(월별 활동 기록 자체는 유지).\n계속할까요?`
      : `'${tmpl.label}' 계획틀을 삭제할까요?\n연결된 이용자는 없습니다.`;
    const ok = await confirm({
      title: '계획틀 삭제',
      message: confirmMsg,
      confirmText: '삭제',
      confirmColor: 'danger',
    });
    if (!ok) return;
    try {
      const { clearedRefs } = await deleteDailyPlanTemplate(orgId, tmpl.id);
      toast.success(clearedRefs > 0
        ? `삭제되었습니다. 연결 ${clearedRefs}건이 해제되었습니다.`
        : '삭제되었습니다.');
      await load();
    } catch {
      toast.error('삭제에 실패했습니다.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-8 h-8 spinner" />
      </div>
    );
  }

  return (
    <div className="animate-fade-in">
      {/* 페이지 헤더 */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2">
            <Clock className="w-6 h-6 text-primary-500" />
            하루 계획틀 관리
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            기관에서 사용할 하루 시간표를 여러 개 만들고, 이용자별로 연결하세요.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {legacySlots.length > 0 && (
            <button
              onClick={handleImportLegacy}
              className="btn btn-outline flex items-center gap-2"
              id="import-legacy-daily-plan-btn"
              title="활동계획 관리에 입력된 기존 설정을 가져옵니다."
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
              </svg>
              기존 설정 가져오기 ({legacySlots.length}개)
            </button>
          )}
          <button
            onClick={handleAddClick}
            className="btn btn-primary flex items-center gap-2"
            id="add-daily-plan-template-btn"
          >
            <Plus className="w-4 h-4" />
            새 계획틀 추가
          </button>
        </div>
      </div>

      {/* 이름 입력 인라인 폼 */}
      {showLabelInput && (
        <div className="glass-card p-4 mb-4 flex items-center gap-3 animate-fade-in">
          <Clock className="w-5 h-5 text-primary-400 shrink-0" />
          <input
            type="text"
            className="input flex-1"
            placeholder="계획틀 이름 (예: 기본형, 오전반, 단시간형)"
            value={newLabel}
            onChange={e => setNewLabel(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') handleLabelConfirm(); if (e.key === 'Escape') setShowLabelInput(false); }}
            autoFocus
          />
          <button onClick={handleLabelConfirm} className="btn btn-primary btn-sm">다음 →</button>
          <button onClick={() => setShowLabelInput(false)} className="btn btn-outline btn-sm">취소</button>
        </div>
      )}

      {/* 계획틀 목록 */}
      {templates.length === 0 ? (
        <div className="glass-card p-12 text-center text-surface-400 dark:text-surface-500">
          <Clock className="w-12 h-12 mx-auto mb-4 opacity-30" />
          <p className="text-base font-medium mb-1">등록된 계획틀이 없습니다.</p>
          {legacySlots.length > 0 ? (
            <div className="mt-4 space-y-2">
              <p className="text-sm">활동계획 관리에 입력된 기존 시간표({legacySlots.length}개 항목)를 바로 가져올 수 있습니다.</p>
              <button
                onClick={handleImportLegacy}
                className="btn btn-primary mx-auto flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 0 0 5.25 21h13.5A2.25 2.25 0 0 0 21 18.75V16.5M16.5 12 12 16.5m0 0L7.5 12m4.5 4.5V3" />
                </svg>
                기존 설정 가져와서 기본형으로 추가하기
              </button>
            </div>
          ) : (
            <p className="text-sm">위의 ‘새 계획틀 추가’ 버튼으로 첫 번째 계획틀을 만들어보세요.</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 items-start">
          {/* 좌: 계획틀 목록 */}
          <DailyPlanTemplateList
            templates={templates}
            usageMap={usageMap}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />

          {/* 우: 선택한 계획틀 상세 */}
          {selectedTemplate ? (
            <DailyPlanTemplateCard
              key={selectedTemplate.id}
              tmpl={selectedTemplate}
              users={usageMap[selectedTemplate.id] ?? []}
              handleLabelChange={handleLabelChange}
              handleEditClick={handleEditClick}
              handleDelete={handleDelete}
            />
          ) : (
            <div className="glass-card p-12 text-center text-surface-400 dark:text-surface-500">
              <Clock className="w-10 h-10 mx-auto mb-3 opacity-30" />
              <p className="text-sm">왼쪽 목록에서 계획틀을 선택하세요.</p>
            </div>
          )}
        </div>
      )}

      {/* 슬롯 편집 모달 (기존 컴포넌트 재사용) */}
      {editingTemplate && (
        <DailyPlanTemplateModal
          key={editingTemplate.id || 'new'}
          isOpen={modalOpen}
          onClose={() => { setModalOpen(false); setEditingTemplate(null); }}
          templates={toModalItems(editingTemplate.slots)}
          slotsByWeekday={toModalWeekdayItems(editingTemplate.slotsByWeekday)}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
