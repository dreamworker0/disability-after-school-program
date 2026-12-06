import { useId } from 'react';
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { Edit2, Plus, Shield, User, Clock, FileText } from 'lucide-react';
import type { User as AppUser } from '../../../types/user';
import type { Beneficiary } from '../../../types/beneficiary';
import type { ActivityPlanFormData, TimeSlot } from '../../../types/activityPlan';
import { TIME_SLOTS } from '../../../types/activityPlan';

interface ActivityPlanSingleModalProps {
  isOpen: boolean;
  onClose: () => void;
  editingId: string | null;
  selectedDate: Date;
  planType: '1:1' | 'group';
  setPlanType: (type: '1:1' | 'group') => void;
  formData: Partial<ActivityPlanFormData>;
  setFormData: React.Dispatch<React.SetStateAction<Partial<ActivityPlanFormData>>>;
  employees: AppUser[];
  beneficiaries: Beneficiary[];
  handleSubmit: (e: React.FormEvent) => Promise<void>;
}

export default function ActivityPlanSingleModal({
  isOpen,
  onClose,
  editingId,
  selectedDate,
  planType,
  setPlanType,
  formData,
  setFormData,
  employees,
  beneficiaries,
  handleSubmit
}: ActivityPlanSingleModalProps) {
  const fieldId = useId();
  if (!isOpen) return null;

  return (
    <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg">
      <div className="flex justify-between items-start mb-6">
        <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2">
          {editingId ? <Edit2 className="w-5 h-5 text-primary-500" /> : <Plus className="w-5 h-5 text-primary-500" />}
          {format(selectedDate, 'M월 d일 (E)', { locale: ko })} 일정 {editingId ? '수정' : '등록'}
        </h3>
        <button onClick={onClose} className="text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
          </svg>
        </button>
      </div>
      
      <form id="plan-form" onSubmit={handleSubmit} className="space-y-4">
        <div className="flex bg-surface-100 dark:bg-surface-800 p-1 rounded-lg">
          <button
            type="button"
            className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${planType === '1:1' ? 'bg-white dark:bg-surface-700 shadow text-primary-600 dark:text-primary-400' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'}`}
            onClick={() => setPlanType('1:1')}
          >
            1:1 활동지원
          </button>
          <button
            type="button"
            className={`flex-1 py-1.5 text-sm font-medium rounded-md transition-colors ${planType === 'group' ? 'bg-white dark:bg-surface-700 shadow text-amber-600 dark:text-amber-400' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'}`}
            onClick={() => setPlanType('group')}
          >
            집단 방과후활동
          </button>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${fieldId}-staff`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
            <Shield className="w-4 h-4" />
            담당 직원 선택 *
          </label>
          <select
            id={`${fieldId}-staff`}
            required
            className="input w-full bg-white dark:bg-surface-900 border-primary-200 dark:border-primary-800 focus:ring-primary-500"
            value={formData.staffUid || ''}
            onChange={e => setFormData({...formData, staffUid: e.target.value})}
          >
            <option value="" disabled>직원을 선택하세요</option>
            {employees.map(e => (
              <option key={e.id || e.uid} value={e.id || e.uid}>{e.name} ({e.email})</option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${fieldId}-beneficiary`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
            <User className="w-4 h-4" />
            당사자 선택 *
          </label>
          <select
            id={`${fieldId}-beneficiary`}
            required
            className="input w-full bg-white dark:bg-surface-900"
            value={formData.beneficiaryId || ''}
            onChange={e => setFormData({...formData, beneficiaryId: e.target.value})}
          >
            <option value="" disabled>당사자를 선택하세요</option>
            {beneficiaries.map(b => (
              <option key={b.id} value={b.id}>{b.name} ({b.disabilityType}장애)</option>
            ))}
          </select>
        </div>

        {planType === '1:1' ? (
          <>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-start`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  시작 시간 *
                </label>
                <input
                  id={`${fieldId}-start`}
                  type="time"
                  required 
                  className="input w-full"
                  value={formData.startTime || ''}
                  onChange={e => setFormData({...formData, startTime: e.target.value})}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${fieldId}-end`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  종료 시간 *
                </label>
                <input
                  id={`${fieldId}-end`}
                  type="time"
                  required 
                  className="input w-full"
                  value={formData.endTime || ''}
                  onChange={e => setFormData({...formData, endTime: e.target.value})}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-activity-type`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                <FileText className="w-4 h-4" />
                활동 유형 *
              </label>
              <select
                id={`${fieldId}-activity-type`}
                required
                className="input w-full"
                value={formData.activityType || ''}
                onChange={e => setFormData({...formData, activityType: e.target.value})}
              >
                <option value="신체활동지원">신체활동지원 (목욕, 세면, 식사 등)</option>
                <option value="가사활동지원">가사활동지원 (청소, 세탁, 취사 등)</option>
                <option value="사회활동지원">사회활동지원 (등하교, 출퇴근, 외출 동행 등)</option>
                <option value="기타활동지원">기타활동지원</option>
              </select>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-time-slot`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                <Clock className="w-4 h-4" />
                시간대 *
              </label>
              <select
                id={`${fieldId}-time-slot`}
                required
                className="input w-full bg-white dark:bg-surface-900"
                value={formData.timeSlot || ''}
                onChange={e => setFormData({...formData, timeSlot: e.target.value as TimeSlot})}
              >
                {TIME_SLOTS.map(slot => (
                  <option key={slot} value={slot}>{slot}</option>
                ))}
              </select>
            </div>
            
            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-group`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                <User className="w-4 h-4" />
                반 이름 *
              </label>
              <input
                id={`${fieldId}-group`}
                type="text"
                required 
                placeholder="예: A, 하늘, 햇살 등"
                className="input w-full"
                value={formData.group || ''}
                onChange={e => setFormData({...formData, group: e.target.value})}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${fieldId}-program`} className="text-sm font-medium text-surface-700 dark:text-surface-300 flex items-center gap-1">
                <FileText className="w-4 h-4" />
                프로그램명 *
              </label>
              <input
                id={`${fieldId}-program`}
                type="text"
                required 
                placeholder="예: 미술교실, 딸기따기체험 등"
                className="input w-full bg-white dark:bg-surface-900 border-surface-300"
                value={formData.program || ''}
                onChange={e => setFormData({...formData, program: e.target.value})}
                list="program-suggestions"
              />
            </div>
          </>
        )}
      </form>

      <div className="mt-6 pt-6 border-t border-surface-200 dark:border-surface-700 flex justify-end gap-3 shrink-0">
        <button type="button" onClick={onClose} className="btn btn-outline">닫기</button>
        <button type="submit" form="plan-form" className="btn btn-primary">
          {editingId ? '수정 내용 저장' : '일정 등록'}
        </button>
      </div>
    </div>
  );
}
