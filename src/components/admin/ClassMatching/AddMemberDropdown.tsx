import { useState } from 'react';
import { Plus } from 'lucide-react';
import type { ClassMatching } from '../../../types/classMatching';

export default function AddMemberDropdown({ unassigned, getBeneficiaryName, getBeneficiaryEmoji, onAdd }: {
  unassigned: ClassMatching[];
  getBeneficiaryName: (id: string) => string;
  getBeneficiaryEmoji: (id: string) => string;
  onAdd: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = unassigned.filter(m => getBeneficiaryName(m.beneficiaryId).includes(search));

  return (
    <div className="relative">
      <button
        onClick={() => { setOpen(v => !v); setSearch(''); }}
        className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg border border-dashed border-surface-300 dark:border-surface-600 text-xs text-surface-400 dark:text-surface-500 hover:border-primary-400 hover:text-primary-500 dark:hover:border-primary-600 dark:hover:text-primary-400 transition-colors"
      >
        <Plus className="w-3.5 h-3.5" /> 이용자 추가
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
            {filtered.length === 0 ? (
              <p className="text-xs text-surface-400 text-center py-3">미배정 이용자가 없습니다.</p>
            ) : (
              filtered.map(m => (
                <button
                  key={m.id}
                  onClick={() => { onAdd(m.beneficiaryId); setOpen(false); }}
                  className="w-full text-left px-3 py-2 text-sm text-surface-700 dark:text-surface-200 hover:bg-primary-50 dark:hover:bg-primary-900/20 hover:text-primary-600 dark:hover:text-primary-400 transition-colors flex items-center gap-2"
                >
                  <span className="text-base leading-none">{getBeneficiaryEmoji(m.beneficiaryId)}</span>
                  {getBeneficiaryName(m.beneficiaryId)}
                </button>
              ))
            )}
          </div>
          <div className="p-2 border-t border-surface-100 dark:border-surface-700">
            <button onClick={() => setOpen(false)} className="w-full text-xs text-surface-400 hover:text-surface-600 py-1">닫기</button>
          </div>
        </div>
      )}
    </div>
  );
}
