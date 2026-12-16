import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import MarkdownText from './MarkdownText';
import { toggleWrap, toggleLinePrefix, insertLink, type EditResult } from '../../lib/markdownEditing';

/**
 * 마크다운 입력 칸 — 서식 단추 줄 + [쓰기]/[미리보기] 탭 (GitHub 댓글 칸과 같은 방식)
 *
 * ⚠️ 운영자(superAdmin) 답변 칸 전용이다. 사용자 건의·문의 입력 칸(FeedbackForm·PublicFeedbackModal)에는
 * 붙이지 않는다 — 사용자 글은 짧고, `**글자**` 기호가 보이면 글이 깨졌다고 여기며, 휴대폰에서 복잡해진다
 * (같은 구조의 다른 앱에서 붙였다가 되돌렸다). 사용자 글은 표시만 마크다운으로 한다.
 *
 * 워드처럼 바로 보이는 편집기(WYSIWYG)는 쓰지 않는다. 라이브러리가 무겁고, 그 편집기가 만드는
 * 마크다운이 src/lib/miniMarkdown.ts 의 해석과 어긋날 수 있다. 단추는 기호를 대신 쳐 줄 뿐이고,
 * 미리보기는 알림함·운영자 화면과 같은 MarkdownText 로 그린다.
 *
 * 단축키: Ctrl/⌘+B 굵게, Ctrl/⌘+I 기울임, Ctrl/⌘+K 링크.
 */
interface MarkdownEditorProps {
    id: string;
    value: string;
    onChange: (value: string) => void;
    /** 입력 칸의 접근성 이름 — 화면에 보이는 <label htmlFor={id}> 가 없을 때 */
    ariaLabel?: string;
    placeholder?: string;
    /** 칸 아래 서식 안내 — textarea 의 aria-describedby 로 이어진다 */
    help?: string;
    /** 글자 수 상한. 단추로 넣은 기호 때문에 넘게 되면 서식을 적용하지 않는다. */
    maxLength?: number;
    textareaClassName?: string;
}

type Action = (text: string, start: number, end: number) => EditResult;

interface ToolButton {
    key: string;
    /** 접근성 이름 */
    label: string;
    /** 단축키 글자(Ctrl/⌘ 와 함께) — 마우스를 올리면 보이는 설명과 aria-keyshortcuts 에 쓴다 */
    shortcut?: 'B' | 'I' | 'K';
    /** 단추에 보이는 글자 */
    glyph: string;
    glyphClass?: string;
    action: Action;
}

const TOOLS: ToolButton[] = [
    { key: 'bold', label: '굵게', shortcut: 'B', glyph: 'B', glyphClass: 'font-bold', action: (t, s, e) => toggleWrap(t, s, e, '**', '굵은 글자') },
    { key: 'italic', label: '기울임', shortcut: 'I', glyph: 'I', glyphClass: 'italic font-serif', action: (t, s, e) => toggleWrap(t, s, e, '*', '기울인 글자') },
    { key: 'heading', label: '제목', glyph: 'H', glyphClass: 'font-bold', action: (t, s, e) => toggleLinePrefix(t, s, e, 'heading') },
    { key: 'bullet', label: '목록', glyph: '•', glyphClass: 'text-lg leading-none', action: (t, s, e) => toggleLinePrefix(t, s, e, 'bullet') },
    { key: 'ordered', label: '번호 목록', glyph: '1.', action: (t, s, e) => toggleLinePrefix(t, s, e, 'ordered') },
    { key: 'quote', label: '인용', glyph: '❝', action: (t, s, e) => toggleLinePrefix(t, s, e, 'quote') },
    { key: 'code', label: '코드', glyph: '</>', glyphClass: 'font-mono text-xs', action: (t, s, e) => toggleWrap(t, s, e, '`', '코드') },
    { key: 'link', label: '링크', shortcut: 'K', glyph: '🔗', action: insertLink },
];


export default function MarkdownEditor({
    id, value, onChange, ariaLabel, placeholder, help, maxLength, textareaClassName = '',
}: MarkdownEditorProps) {
    const [mode, setMode] = useState<'write' | 'preview'>('write');
    const ref = useRef<HTMLTextAreaElement>(null);
    // 단추로 글을 바꾼 뒤 되돌릴 선택 범위 — 값이 다시 그려진 다음에 걸어야 한다
    const pendingSelection = useRef<[number, number] | null>(null);
    // [미리보기]에서 [쓰기]로 돌아오면 다시 나타난 입력 칸에 한 번만 포커스한다(autoFocus 속성은 쓰지 않는다)
    const focusAfterSwitch = useRef(false);
    const helpId = help ? `${id}-help` : undefined;

    useLayoutEffect(() => {
        const sel = pendingSelection.current;
        const el = ref.current;
        if (!sel || !el) return;
        pendingSelection.current = null;
        el.focus();
        el.setSelectionRange(sel[0], sel[1]);
    }, [value]);

    useLayoutEffect(() => {
        if (mode !== 'write' || !focusAfterSwitch.current) return;
        focusAfterSwitch.current = false;
        ref.current?.focus();
    }, [mode]);

    const apply = (action: Action) => {
        const el = ref.current;
        if (!el) return;
        const result = action(value, el.selectionStart, el.selectionEnd);
        if (maxLength !== undefined && result.text.length > maxLength) return;
        pendingSelection.current = [result.selectionStart, result.selectionEnd];
        onChange(result.text);
    };

    const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
        const key = e.key.toUpperCase();
        const tool = TOOLS.find(t => t.shortcut === key);
        if (!tool) return;
        e.preventDefault();
        apply(tool.action);
    };

    const switchTo = (next: 'write' | 'preview') => {
        if (next === 'write' && mode === 'preview') focusAfterSwitch.current = true;
        setMode(next);
    };

    const tabClass = (active: boolean) =>
        `px-3 py-1.5 min-h-[36px] rounded-lg text-sm font-medium transition-colors ${active
            ? 'bg-white dark:bg-surface-700 text-surface-800 dark:text-surface-100 shadow-sm'
            : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-200'}`;

    return (
        <div>
            <div className="rounded-xl border border-surface-200 dark:border-surface-600 bg-white dark:bg-surface-700 focus-within:ring-2 focus-within:ring-primary-300 dark:focus-within:ring-primary-700 transition-all">
                <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-1.5 border-b border-surface-200 dark:border-surface-600 bg-surface-50 dark:bg-surface-800/60 rounded-t-xl">
                    <div className="flex gap-1 p-0.5 rounded-lg bg-surface-100 dark:bg-surface-800">
                        <button type="button" aria-pressed={mode === 'write'} onClick={() => switchTo('write')} className={tabClass(mode === 'write')}>
                            쓰기
                        </button>
                        <button type="button" aria-pressed={mode === 'preview'} onClick={() => switchTo('preview')} className={tabClass(mode === 'preview')}>
                            미리보기
                        </button>
                    </div>
                    {mode === 'write' && (
                        <div className="flex flex-wrap gap-0.5" role="toolbar" aria-label="서식">
                            {TOOLS.map(t => (
                                <button
                                    key={t.key}
                                    type="button"
                                    title={t.shortcut ? `${t.label} (Ctrl+${t.shortcut})` : t.label}
                                    aria-label={t.label}
                                    aria-keyshortcuts={t.shortcut ? `Control+${t.shortcut} Meta+${t.shortcut}` : undefined}
                                    // 단추를 눌러도 입력 칸의 선택이 풀리지 않게 한다
                                    onMouseDown={e => e.preventDefault()}
                                    onClick={() => apply(t.action)}
                                    className="min-w-[36px] min-h-[36px] px-2 rounded-lg text-sm text-surface-600 dark:text-surface-300 hover:bg-surface-200 dark:hover:bg-surface-700 transition-colors"
                                >
                                    <span aria-hidden="true" className={t.glyphClass}>{t.glyph}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </div>

                {mode === 'write' ? (
                    <textarea
                        id={id}
                        ref={ref}
                        value={value}
                        onChange={e => onChange(e.target.value)}
                        onKeyDown={onKeyDown}
                        placeholder={placeholder}
                        maxLength={maxLength}
                        aria-label={ariaLabel}
                        aria-describedby={helpId}
                        className={`block w-full p-3 rounded-b-xl bg-transparent border-0 focus:ring-0 focus:outline-none resize-y text-sm md:text-base text-surface-700 dark:text-surface-300 ${textareaClassName}`}
                    />
                ) : (
                    <div className="p-3 min-h-[200px]">
                        {value.trim()
                            ? <MarkdownText text={value} className="text-sm md:text-base text-surface-700 dark:text-surface-300" />
                            : <p className="text-sm text-surface-400 dark:text-surface-500">미리 볼 내용이 없어요.</p>}
                    </div>
                )}
            </div>
            {help && (
                <p id={helpId} className="mt-1 text-xs text-surface-400 dark:text-surface-500">
                    {help}
                </p>
            )}
        </div>
    );
}
