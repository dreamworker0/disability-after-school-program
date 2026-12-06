
export default function UnassignedChip({
  name,
  emoji,
  groups,
  onAssign,
  onEdit
}: {
  name: string;
  emoji: string;
  groups: string[];
  onAssign: (g: string) => void;
  onEdit: () => void;
}) {
  return (
    <div className="inline-flex items-center gap-0 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-full text-sm overflow-hidden">
      <button
        onClick={onEdit}
        className="pl-2.5 pr-2 py-1.5 text-amber-800 dark:text-amber-300 font-medium whitespace-nowrap flex items-center gap-1 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
        title="당사자 정보 수정"
      >
        <span className="text-base leading-none">{emoji}</span>
        {name}
      </button>
      <select
        className="h-full pr-2 py-1.5 text-xs bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300 border-l border-amber-200 dark:border-amber-800/40 focus:outline-none cursor-pointer"
        value=""
        onChange={e => { if (e.target.value) onAssign(e.target.value); }}
      >
        <option value="" className="bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100">반 선택 ▾</option>
        {groups.map(g => (
          <option key={g} value={g} className="bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100">{g}</option>
        ))}
      </select>
    </div>
  );
}
