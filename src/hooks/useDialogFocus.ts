import { useEffect, type RefObject } from 'react';

const FOCUSABLE = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
].join(',');

function focusableIn(container: HTMLElement): HTMLElement[] {
    return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE))
        .filter(el => !el.hasAttribute('inert') && el.getAttribute('aria-hidden') !== 'true');
}

/**
 * 모달 대화상자의 키보드 포커스를 관리한다 (WAI-ARIA dialog 패턴).
 *
 * - 열릴 때: 대화상자 자체로 포커스를 옮긴다(안쪽 요소가 autoFocus 로 이미 가져갔으면 그대로 둔다).
 * - 열려 있는 동안: Tab/Shift+Tab 이 대화상자 밖으로 나가지 않게 가둔다.
 *   단, 그 위에 다른 모달(aria-modal)이 떠서 포커스를 가진 동안에는 손대지 않는다.
 * - 닫힐 때: 열기 직전에 포커스가 있던 요소(보통 여는 버튼)로 포커스를 돌려준다.
 *
 * 키보드·스크린리더 사용자가 모달 뒤의 화면을 헤매지 않게 한다. 장애인 서비스 앱이라 필수다.
 * ESC 닫기는 모달마다 데이터 손실 여부가 달라 여기서 다루지 않는다(ModalShell 의 closeOnEsc).
 *
 * @param ref    대화상자 컨테이너(role="dialog") 요소
 * @param active 대화상자가 열려 있는지
 */
export function useDialogFocus(ref: RefObject<HTMLElement | null>, active: boolean) {
    useEffect(() => {
        if (!active) return;
        const container = ref.current;
        if (!container) return;

        const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;

        // 첫 렌더 직후 대화상자 자체로 포커스를 옮긴다. 첫 입력란으로 옮기면 휴대폰에서 키보드가 저절로
        // 올라와 화면을 가린다(직원 기록 모달은 주로 휴대폰에서 쓴다). 대화상자에 포커스가 가면
        // 스크린리더는 aria-labelledby 의 제목을 읽고, Tab 한 번이면 첫 요소로 들어간다.
        const initialTimer = window.setTimeout(() => {
            if (container.contains(document.activeElement)) return; // 모달이 autoFocus 를 이미 처리했다
            if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
            container.focus({ preventScroll: true });
        }, 0);

        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== 'Tab') return;
            const items = focusableIn(container);
            if (items.length === 0) {
                e.preventDefault();
                return;
            }
            const first = items[0];
            const last = items[items.length - 1];
            const current = document.activeElement;
            // 위에 뜬 다른 모달(useConfirm 확인창 등)이 포커스를 갖고 있으면 그 모달의 가두기에 맡긴다.
            // 이 리스너는 document 에 붙어 window 에 붙은 ConfirmModal 보다 먼저 실행되므로, 여기서 끌어오면
            // 확인창 안의 Tab 이 오버레이 뒤 모달로 포커스를 빼 버린다(기관 탈퇴 → 탈퇴 진행 확인).
            if (current instanceof Element && !container.contains(current) && current.closest('[aria-modal="true"]')) return;
            // 대화상자 자체에 포커스가 있을 때(열린 직후)도 안쪽 처음/끝으로 보낸다
            if (current === container) {
                e.preventDefault();
                (e.shiftKey ? last : first).focus();
            } else if (e.shiftKey && (current === first || !container.contains(current))) {
                e.preventDefault();
                last.focus();
            } else if (!e.shiftKey && (current === last || !container.contains(current))) {
                e.preventDefault();
                first.focus();
            }
        };
        document.addEventListener('keydown', onKeyDown);

        return () => {
            window.clearTimeout(initialTimer);
            document.removeEventListener('keydown', onKeyDown);
            // 여는 버튼이 아직 화면에 있을 때만 돌려준다
            if (previouslyFocused && document.contains(previouslyFocused)) {
                previouslyFocused.focus();
            }
        };
    }, [ref, active]);
}
