import React, { useState, useEffect, useId } from 'react';
import { X, Calendar as CalendarIcon, Clock, BookOpen, AlertCircle, LayoutTemplate } from 'lucide-react';
import type { DailyPlanTemplate } from '../../../types/dailyPlanTemplate';
import { getSlotsForDate } from '../../../types/dailyPlanTemplate';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (date: Date, templateId: string, timeSlots: string[], program: string) => Promise<void>;
  fallbackSlots: string[];
  templates: DailyPlanTemplate[];
  programs: string[];
}

export default function ActivityPlanCommonInputModal({
  isOpen,
  onClose,
  onSubmit,
  fallbackSlots,
  templates,
  programs
}: Props) {
  const [date, setDate] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [selectedSlots, setSelectedSlots] = useState<string[]>([]);
  const [program, setProgram] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fieldId = useId();

  const availableSlots = React.useMemo(() => {
    if (selectedTemplateId === '__fallback__') return fallbackSlots;
    const tmpl = templates.find(t => t.id === selectedTemplateId);
    if (tmpl) {
      if (date) {
        return getSlotsForDate(tmpl, date).map(s => s.name);
      }
      return tmpl.slots.map(s => s.name);
    }
    return fallbackSlots;
  }, [selectedTemplateId, templates, fallbackSlots, date]);

  useEffect(() => {
    if (isOpen) {
      setDate('');
      // 기본적으로 첫 번째 템플릿 선택, 없으면 fallback
      if (templates.length > 0) {
        setSelectedTemplateId(templates[0].id!);
      } else {
        setSelectedTemplateId('__fallback__');
      }
      setSelectedSlots([]);
      setProgram('');
    }
  }, [isOpen, templates]);

  // availableSlots 가 바뀔 때 체크된 슬롯 중 유효하지 않은 것 제거
  useEffect(() => {
    setSelectedSlots(prev => prev.filter(s => availableSlots.includes(s)));
  }, [availableSlots]);

  if (!isOpen) return null;

  const handleToggleSlot = (slot: string) => {
    setSelectedSlots(prev => 
      prev.includes(slot) ? prev.filter(s => s !== slot) : [...prev, slot]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || selectedSlots.length === 0 || !program.trim()) return;

    setIsSubmitting(true);
    try {
      await onSubmit(new Date(date), selectedTemplateId, selectedSlots, program.trim());
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-surface-900/50 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between p-6 border-b border-surface-100 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50">
          <div>
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50">공통 일정 입력</h2>
            <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">모든 반의 특정 시간대에 동일한 일정을 일괄 적용합니다.</p>
          </div>
          <button 
            onClick={onClose}
            className="p-2 text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 rounded-full hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="space-y-4">
            <div>
              <label htmlFor={`${fieldId}-date`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <CalendarIcon className="w-4 h-4 mr-2 text-surface-400" />
                적용 날짜 <span className="text-red-500 ml-1">*</span>
              </label>
              <input
                id={`${fieldId}-date`}
                type="date"
                required
                value={date}
                onChange={e => setDate(e.target.value)}
                className="input"
              />
            </div>

            <div>
              <label htmlFor={`${fieldId}-template`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <LayoutTemplate className="w-4 h-4 mr-2 text-surface-400" />
                하루 계획틀 <span className="text-red-500 ml-1">*</span>
              </label>
              <select
                id={`${fieldId}-template`}
                required
                value={selectedTemplateId}
                onChange={e => setSelectedTemplateId(e.target.value)}
                className="input"
              >
                {templates.map(tmpl => (
                  <option key={tmpl.id} value={tmpl.id}>{tmpl.label}</option>
                ))}
                {templates.length === 0 && (
                  <option value="__fallback__">기본 시간대 (기관 설정)</option>
                )}
              </select>
            </div>

            <div>
              <span id={`${fieldId}-slots`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <Clock className="w-4 h-4 mr-2 text-surface-400" />
                적용 시간대 (복수 선택) <span className="text-red-500 ml-1">*</span>
              </span>
              <div role="group" aria-labelledby={`${fieldId}-slots`} className="bg-surface-50 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-lg p-3 max-h-40 overflow-y-auto space-y-2">
                {availableSlots.length > 0 ? (
                  availableSlots.map(slot => (
                    <label key={slot} className="flex items-center gap-2 cursor-pointer p-1 hover:bg-surface-100 dark:hover:bg-surface-800 rounded">
                      <input
                        type="checkbox"
                        checked={selectedSlots.includes(slot)}
                        onChange={() => handleToggleSlot(slot)}
                        className="w-4 h-4 rounded border-surface-300 text-primary-600 focus:ring-primary-500"
                      />
                      <span className="text-sm text-surface-700 dark:text-surface-300">{slot}</span>
                    </label>
                  ))
                ) : (
                  <p className="text-sm text-surface-500 text-center py-2">사용 가능한 시간대가 없습니다.</p>
                )}
              </div>
            </div>

            <div>
              <label htmlFor={`${fieldId}-program`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <BookOpen className="w-4 h-4 mr-2 text-surface-400" />
                프로그램 내용 <span className="text-red-500 ml-1">*</span>
              </label>
              <input
                id={`${fieldId}-program`}
                type="text"
                required
                value={program}
                onChange={e => setProgram(e.target.value)}
                list="common-program-suggestions"
                placeholder="공통 프로그램명 입력"
                className="input"
              />
              <datalist id="common-program-suggestions">
                {programs.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>
          </div>

          <div className="bg-yellow-50 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-200 p-4 rounded-xl flex items-start gap-3 mt-6">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-semibold mb-1">주의: 덮어쓰기 안내</p>
              <p>선택하신 날짜와 시간대에 이미 입력된 일정이 있다면, 이 공통 일정으로 <span className="font-bold underline">모두 덮어쓰기</span> 됩니다.</p>
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn btn-outline flex-1"
              disabled={isSubmitting}
            >
              취소
            </button>
            <button
              type="submit"
              className="btn btn-primary flex-1"
              disabled={!date || selectedSlots.length === 0 || !program.trim() || isSubmitting}
            >
              {isSubmitting ? '저장 중...' : '일괄 적용하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
