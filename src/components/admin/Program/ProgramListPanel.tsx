import React from 'react';
import { Search, Loader2, Trash2 } from 'lucide-react';
import type { Program } from '../../../types/program';
import type { ProgramStatusFilter } from '../../../hooks/programManager/useProgramCalculations';
import ProgramStatusTabs from './ProgramStatusTabs';

interface GroupedProgram {
  category: string;
  items: Program[];
}

interface Props {
  searchTerm: string;
  setSearchTerm: (term: string) => void;
  statusFilter: ProgramStatusFilter;
  setStatusFilter: (value: ProgramStatusFilter) => void;
  counts: { all: number; active: number; inactive: number };
  loading: boolean;
  filteredPrograms: Program[];
  grouped: GroupedProgram[];
  selectedProgramId: string | null;
  setSelectedProgramId: (id: string | null) => void;
  setShowAddForm: (show: boolean) => void;
  setEditingId: (id: string | null) => void;
  handleToggleActive: (p: Program) => void;
  onDeleteClick: (p: Program) => void;
}

function ProgramListPanel({
  searchTerm,
  setSearchTerm,
  statusFilter,
  setStatusFilter,
  counts,
  loading,
  filteredPrograms,
  grouped,
  selectedProgramId,
  setSelectedProgramId,
  setShowAddForm,
  setEditingId,
  handleToggleActive,
  onDeleteClick,
}: Props) {
  return (
    <div className="flex-1 w-full min-w-0 flex flex-col gap-4">
      <ProgramStatusTabs value={statusFilter} onChange={setStatusFilter} counts={counts} />

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-surface-400" />
        <input
          type="text"
          placeholder="프로그램명(소분류), 대분류, 중분류 검색..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="input w-full pl-10"
        />
      </div>

      {loading ? (
        <div className="flex justify-center p-12">
          <Loader2 className="w-8 h-8 animate-spin text-primary-500" />
        </div>
      ) : filteredPrograms.length === 0 ? (
        <div className="card p-12 text-center text-surface-500">
          {!searchTerm && statusFilter === 'active'
            ? '활성 프로그램이 없습니다.'
            : !searchTerm && statusFilter === 'inactive'
            ? '비활성 프로그램이 없습니다.'
            : '검색 결과가 없습니다.'}
        </div>
      ) : (
        <div className="space-y-6">
          {grouped.map(({ category, items }) => (
            <div key={category} className="space-y-3">
              <div className="sticky top-0 z-30 -mx-4 lg:-mx-6 px-4 lg:px-6 py-2 bg-surface-50/95 dark:bg-surface-950/95 backdrop-blur-md flex items-center gap-2 border-b border-surface-200 dark:border-surface-800">
                <span className="font-bold text-surface-800 dark:text-surface-200">{category}</span>
                <span className="text-xs px-2.5 py-0.5 bg-white dark:bg-surface-800 text-surface-600 dark:text-surface-300 rounded-full border border-surface-200 dark:border-surface-700 font-medium shadow-sm">
                  {items.length}
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {items.map(p => (
                  <div
                    key={p.id}
                    role="button"
                    tabIndex={0}
                    aria-label={`${p.subCategory} 프로그램 선택`}
                    className={`glass-card p-4 hover:shadow-glass-lg transition-all cursor-pointer ${!p.isActive ? 'opacity-80 border-l-4 border-surface-400' : ''} ${selectedProgramId === p.id ? 'ring-2 ring-primary-500 bg-primary-50/50 dark:bg-primary-900/20' : ''}`}
                    onClick={() => { setSelectedProgramId(p.id); setShowAddForm(false); setEditingId(null); }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedProgramId(p.id); setShowAddForm(false); setEditingId(null); } }}
                  >
                    <div className="flex justify-between items-start gap-4">
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <p className="font-bold text-surface-900 dark:text-surface-100 truncate">{p.subCategory}</p>
                          {!p.isActive && <span className="badge badge-neutral text-xs">비활성</span>}
                        </div>
                        <p className="text-sm text-surface-500 truncate">
                          {p.midCategory ? `${p.midCategory}` : '중분류 없음'}
                        </p>
                      </div>
                      <div className="flex flex-col items-end gap-2 flex-shrink-0">
                        <button
                          role="switch"
                          aria-checked={p.isActive}
                          aria-label={`${p.subCategory} ${p.isActive ? '비활성화' : '활성화'}`}
                          onClick={(e) => { e.stopPropagation(); handleToggleActive(p); }}
                          className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${p.isActive ? 'bg-primary-500' : 'bg-surface-200 dark:bg-surface-700'}`}
                        >
                          <span className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${p.isActive ? 'translate-x-5' : 'translate-x-1'}`} />
                        </button>
                        <button aria-label={`${p.subCategory} 삭제`} onClick={(e) => { e.stopPropagation(); onDeleteClick(p); }} className="btn-icon btn-sm text-surface-400 hover:text-red-500 p-0">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default React.memo(ProgramListPanel);
