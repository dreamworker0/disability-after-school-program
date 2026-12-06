import { useState, useRef, useEffect } from 'react';
import { ChevronDown, X } from 'lucide-react';

export interface SearchableOption {
  value: string;
  label: string;
}

interface SearchableSelectProps {
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  className?: string;
}

export default function SearchableSelect({
  options,
  value,
  onChange,
  placeholder = '검색...',
  emptyLabel = '선택 안 함',
  className = '',
}: SearchableSelectProps) {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const selectedLabel = options.find(o => o.value === value)?.label ?? '';

  // 필터링 (+선택 안 함 포함하여 index 0으로 취급)
  const filtered = query.trim()
    ? options.filter(o => o.label.includes(query))
    : options;

  // index 0 = "선택 안 함", 1~ = filtered items
  const totalItems = filtered.length + 1;

  const close = () => {
    setIsOpen(false);
    setQuery('');
    setHighlightedIndex(-1);
  };

  // 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        close();
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // 하이라이트된 항목 자동 스크롤
  useEffect(() => {
    if (highlightedIndex >= 0 && itemRefs.current[highlightedIndex]) {
      itemRefs.current[highlightedIndex]?.scrollIntoView({ block: 'nearest' });
    }
  }, [highlightedIndex]);

  const handleFocus = () => {
    setIsOpen(true);
    setQuery('');
    setHighlightedIndex(-1);
  };

  const handleSelect = (option: SearchableOption | null) => {
    onChange(option ? option.value : '');
    close();
    inputRef.current?.blur();
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    close();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        setIsOpen(true);
        setHighlightedIndex(0);
        e.preventDefault();
      }
      return;
    }

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setHighlightedIndex(prev => (prev + 1) % totalItems);
        break;

      case 'ArrowUp':
        e.preventDefault();
        setHighlightedIndex(prev => (prev - 1 + totalItems) % totalItems);
        break;

      case 'Enter':
        e.preventDefault();
        if (highlightedIndex === 0) {
          handleSelect(null); // 선택 안 함
        } else if (highlightedIndex > 0 && filtered[highlightedIndex - 1]) {
          handleSelect(filtered[highlightedIndex - 1]);
        } else if (filtered.length > 0) {
          handleSelect(filtered[0]);
        }
        break;

      case 'Escape':
        close();
        inputRef.current?.blur();
        break;

      default:
        // 타이핑 시 하이라이트 초기화
        setHighlightedIndex(-1);
        break;
    }
  };

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* 단일 input — 항상 동일 크기 유지 */}
      <div className="relative flex items-center">
        <input
          ref={inputRef}
          type="text"
          value={isOpen ? query : selectedLabel}
          onChange={e => { setQuery(e.target.value); setHighlightedIndex(-1); }}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          placeholder={isOpen ? placeholder : emptyLabel}
          className={`w-full input py-1.5 text-sm pr-14 truncate ${
            !isOpen && !selectedLabel ? 'text-surface-400 placeholder:text-surface-400' : ''
          }`}
          autoComplete="off"
        />
        <span className="absolute right-1 flex items-center gap-0.5">
          {value && !isOpen && (
            <button
              type="button"
              onClick={handleClear}
              className="p-0.5 text-surface-400 hover:text-red-500 rounded transition-colors cursor-pointer"
              title="선택 해제"
              aria-label="선택 해제"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <ChevronDown
            className={`w-4 h-4 text-surface-400 transition-transform pointer-events-none ${isOpen ? 'rotate-180' : ''}`}
          />
        </span>
      </div>

      {/* 드롭다운 목록 */}
      {isOpen && (
        <div
          ref={listRef}
          className="absolute z-50 mt-1 left-0 w-full bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-lg shadow-lg max-h-52 overflow-y-auto"
        >
          {/* index 0: 선택 안 함 */}
          <button
            type="button"
            ref={el => { itemRefs.current[0] = el; }}
            onMouseDown={() => handleSelect(null)}
            className={`w-full px-3 py-2 text-left text-sm transition-colors ${
              highlightedIndex === 0
                ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300'
                : 'text-surface-400 hover:bg-surface-50 dark:hover:bg-surface-700'
            }`}
          >
            {emptyLabel}
          </button>
          <div className="border-t border-surface-100 dark:border-surface-700" />

          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-sm text-surface-400 text-center">
              검색 결과 없음
            </div>
          ) : (
            filtered.map((option, i) => {
              const itemIndex = i + 1; // 0은 "선택 안 함"
              return (
                <button
                  key={option.value}
                  type="button"
                  ref={el => { itemRefs.current[itemIndex] = el; }}
                  onMouseDown={() => handleSelect(option)}
                  className={`w-full px-3 py-2 text-left text-sm transition-colors ${
                    highlightedIndex === itemIndex
                      ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-300 font-medium'
                      : option.value === value
                        ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 font-medium'
                        : 'text-surface-800 dark:text-surface-200 hover:bg-primary-50 dark:hover:bg-primary-900/20'
                  }`}
                >
                  {option.label}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
