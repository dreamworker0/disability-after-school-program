/**
 * ModalShell — 모달의 backdrop + 중앙 정렬 + 카드 컨테이너를 공통화한 순수 구조 래퍼.
 *
 * 프로젝트 전반의 모달이 동일한 backdrop/컨테이너 마크업을 중복 작성하던 것을
 * 한곳으로 모은다. 헤더·바디·푸터는 children 으로 자유롭게 구성한다.
 *
 * 동작(ESC/backdrop 클릭 닫기·배경 스크롤 잠금)은 모달마다 제각각이거나 없었으므로,
 * 기본값을 모두 off 로 두어 기존 동작을 그대로 보존한다. 필요한 모달만 opt-in 한다.
 * (ESC 를 기본으로 켜지 않는 이유: 입력 폼 모달에서 실수로 눌러 작성 내용을 잃을 수 있다.)
 *
 * 키보드 포커스(열릴 때 대화상자로 이동·Tab 가두기·닫힐 때 여는 버튼으로 복귀)는 데이터 손실이 없어
 * 모든 모달에 항상 적용한다 — useDialogFocus.
 */
import { useEffect, useRef } from 'react';
import { useDialogFocus } from '../../hooks/useDialogFocus';

interface ModalShellProps {
    /** 열림 여부. false 면 아무것도 렌더하지 않는다. */
    isOpen: boolean;
    children: React.ReactNode;
    /** ESC/backdrop 닫기를 사용할 때 호출된다. */
    onClose?: () => void;
    /** Tailwind max-width 클래스(완전한 클래스명). 기본 'max-w-lg' */
    maxWidthClass?: string;
    /** backdrop z-index 클래스. 중첩 모달은 'z-[80]' 'z-[100]' 등 지정. 기본 'z-50' */
    zIndexClass?: string;
    /** 카드 컨테이너에 추가할 클래스(높이 등). 예: 'h-[90vh]', 'max-h-[80vh]' */
    containerClassName?: string;
    /** backdrop 에 추가할 클래스 */
    backdropClassName?: string;
    /** backdrop(바깥 영역) 클릭 시 onClose 호출. 기본 false */
    closeOnBackdrop?: boolean;
    /** ESC 키 입력 시 onClose 호출. 기본 false */
    closeOnEsc?: boolean;
    /** 스크린리더용 대화상자 이름. 제목 요소가 있으면 ariaLabelledBy 를 우선 쓴다. */
    ariaLabel?: string;
    /** 대화상자 제목 요소의 id */
    ariaLabelledBy?: string;
}

export default function ModalShell({
    isOpen,
    children,
    onClose,
    maxWidthClass = 'max-w-lg',
    zIndexClass = 'z-50',
    containerClassName = '',
    backdropClassName = '',
    closeOnBackdrop = false,
    closeOnEsc = false,
    ariaLabel,
    ariaLabelledBy,
}: ModalShellProps) {
    const dialogRef = useRef<HTMLDivElement>(null);
    useDialogFocus(dialogRef, isOpen);

    useEffect(() => {
        if (!isOpen || !closeOnEsc) return;
        const handler = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onClose?.();
        };
        document.addEventListener('keydown', handler);
        return () => document.removeEventListener('keydown', handler);
    }, [isOpen, closeOnEsc, onClose]);

    if (!isOpen) return null;

    return (
        <div
            className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-fade-in ${backdropClassName}`}
        >
            {closeOnBackdrop && (
                <button
                    type="button"
                    aria-label="닫기"
                    className="absolute inset-0 cursor-default"
                    onClick={() => onClose?.()}
                />
            )}
            <div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label={ariaLabelledBy ? undefined : ariaLabel}
                aria-labelledby={ariaLabelledBy}
                className={`relative outline-none bg-white dark:bg-surface-900 rounded-2xl shadow-xl w-full ${maxWidthClass} overflow-hidden flex flex-col ${containerClassName}`}
            >
                {children}
            </div>
        </div>
    );
}
