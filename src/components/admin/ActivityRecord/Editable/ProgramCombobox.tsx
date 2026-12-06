import React, { useState } from 'react';
import type { Program } from '../../../../types/program';

interface Props {
  initialValue: string;
  programs: Program[];
  slot: string;
  onSave: (val: string) => void;
  onCancel: () => void;
}

export function ProgramCombobox({
  initialValue,
  programs,
  slot,
  onSave,
  onCancel
}: Props) {
  const [value, setValue] = useState(initialValue || '');

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 animate-fade-in w-full">
      <div className="relative w-full">
        <input
          list={`program-list-${slot}`}
          className="input w-full text-sm py-2 px-3 pr-8 bg-white dark:bg-surface-900 border-primary-300 focus:border-primary-500 shadow-inner"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="프로그램을 직접 입력하거나 선택하세요"
          autoFocus
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onSave(value);
            } else if (e.key === 'Escape') {
              onCancel();
            }
          }}
        />
        <datalist id={`program-list-${slot}`}>
          {programs.map(p => (
            <option key={p.id} value={p.subCategory} />
          ))}
        </datalist>
      </div>
      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-auto">
        <button 
          type="button"
          onClick={() => onSave(value)}
          className="btn btn-primary text-xs px-3 py-2 whitespace-nowrap shadow-sm"
        >
          저장
        </button>
        <button 
          type="button"
          onClick={onCancel}
          className="btn btn-outline text-xs px-3 py-2 whitespace-nowrap"
        >
          취소
        </button>
      </div>
    </div>
  );
}

export default React.memo(ProgramCombobox);
