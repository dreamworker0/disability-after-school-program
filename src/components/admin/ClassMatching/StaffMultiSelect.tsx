import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { User } from '../../../types/user';

// 재직 중이 아닌 담당자 칩에 표시할 라벨 (퇴사자 등 재배정 안내용)
const INACTIVE_LABEL: Record<string, string> = {
  resigned: '퇴사',
  disabled: '비활성',
  on_leave: '휴직',
};

export default function StaffMultiSelect({
  value,
  staffs,
  assignableStaffs,
  onChange,
}: {
  value: string[];
  /** 칩 이름 해석용 전체 멤버 목록 (퇴사·비활성 포함) */
  staffs: User[];
  /** 새로 배정 가능한 후보 목록(재직자만). 미지정 시 staffs 전체를 후보로 사용 */
  assignableStaffs?: User[];
  onChange: (newIds: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const candidates = assignableStaffs ?? staffs;
  const selectedStaffs = staffs.filter(s => value.includes(s.id));
  const unselectedStaffs = candidates.filter(
    s => !value.includes(s.id) && s.name.includes(search)
  );

  const handleAdd = (staffId: string) => {
    onChange([...value, staffId]);
    setSearch('');
    setOpen(false);
  };

  const handleRemove = (staffId: string) => {
    onChange(value.filter(id => id !== staffId));
  };

  return (
    <div className="space-y-2">
      {/* 선택된 인력 태그 */}
      {selectedStaffs.length > 0 ? (
        <div className="flex flex-wrap gap-1">
          {selectedStaffs.map(s => {
            const inactiveLabel = s.status && s.status !== 'active' ? INACTIVE_LABEL[s.status] : undefined;
            return (
              <span
                key={s.id}
                className={`inline-flex items-center gap-1 pl-2 pr-1 py-0.5 border rounded-full text-xs font-medium ${
                  inactiveLabel
                    ? 'bg-amber-50 dark:bg-amber-900/30 border-amber-200 dark:border-amber-800/50 text-amber-700 dark:text-amber-400'
                    : 'bg-primary-50 dark:bg-primary-900/30 border-primary-100 dark:border-primary-800/40 text-primary-600 dark:text-primary-400'
                }`}
                title={inactiveLabel ? `${inactiveLabel} 직원 — 재배정이 필요합니다` : undefined}
              >
                {s.name}
                {inactiveLabel && <span className="text-[10px] font-semibold">({inactiveLabel})</span>}
                <button
                  onClick={() => handleRemove(s.id)}
                  className={`w-3.5 h-3.5 rounded-full flex items-center justify-center transition-colors ${
                    inactiveLabel
                      ? 'hover:bg-amber-200 dark:hover:bg-amber-800/60'
                      : 'hover:bg-primary-200 dark:hover:bg-primary-800/60'
                  }`}
                  title="제거"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </span>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-surface-400 dark:text-surface-500">담당 인력 미지정</p>
      )}

      {/* 추가 드롭다운 */}
      <div className="relative">
        <button
          onClick={() => { setOpen(v => !v); setSearch(''); }}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-dashed border-surface-300 dark:border-surface-600 text-xs text-surface-400 dark:text-surface-500 hover:border-primary-400 hover:text-primary-500 dark:hover:border-primary-600 dark:hover:text-primary-400 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> 담당인력 추가
        </button>
        {open && (
          <div className="absolute top-full mt-1 left-0 right-0 z-30 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-600 rounded-xl shadow-xl overflow-hidden">
            <div className="p-2 border-b border-surface-100 dark:border-surface-700">
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="이름 검색..."
                className="input text-sm py-1 w-full"
                autoFocus
              />
            </div>
            <div className="max-h-40 overflow-y-auto">
              {unselectedStaffs.length === 0 ? (
                <p className="text-xs text-surface-400 text-center py-3">
                  {candidates.length === 0 ? '배정 가능한 재직 인력이 없습니다.' : '모든 인력이 배정되었습니다.'}
                </p>
              ) : (
                unselectedStaffs.map(s => (
                  <button
                    key={s.id}
                    onClick={() => handleAdd(s.id)}
                    className="w-full text-left px-3 py-2 text-sm text-surface-700 dark:text-surface-200 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                  >
                    {s.name}
                  </button>
                ))
              )}
            </div>
            <div className="p-2 border-t border-surface-100 dark:border-surface-700">
              <button
                onClick={() => setOpen(false)}
                className="w-full text-xs text-surface-400 hover:text-surface-600 py-1"
              >
                닫기
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
