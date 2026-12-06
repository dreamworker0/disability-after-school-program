/**
 * ThemeSwitch — 다크 모드 켜기/끄기 스위치.
 *
 * Admin·SuperAdmin 레이아웃과 직원 '더보기' 화면에 같은 마크업이 복사돼 있었고, 모두
 * - 스크린리더가 켜짐/꺼짐을 알 수 없었고(role="switch"·aria-checked 없음, 이름 없음),
 * - focus:outline-none 으로 키보드 포커스 표시가 사라졌으며,
 * - 누르는 영역이 28px 로 모바일 권장 크기(48px)에 못 미쳤다.
 * 보이는 트랙 크기는 그대로 두고, 버튼(누르는 영역)만 48px 로 넓힌다.
 *
 * 포커스 표시는 트랙의 ring(box-shadow)이다. Windows 고대비 모드는 box-shadow 를 지우므로 버튼에
 * outline-none 을 쓰면 그 모드에서 포커스 표시가 전혀 없다. outline-hidden 은 평소엔 윤곽선을 숨기고
 * 고대비 모드(forced-colors)에서만 시스템 색 윤곽선을 다시 그린다 — outline-none 으로 되돌리지 말 것.
 *
 * 옆에 보이는 글자는 상태와 무관하게 '다크 모드'로 고정한다(켜졌을 때의 상태로 이름 붙임). 예전처럼
 * 꺼지면 '라이트 모드'로 바꾸면 보이는 라벨이 접근 가능한 이름(aria-label)과 어긋난다(WCAG 2.5.3).
 * 켜짐/꺼짐은 aria-checked·트랙 색·손잡이 위치·해/달 아이콘이 알려 준다.
 *
 * 손잡이 이동은 '동작 줄이기'(prefers-reduced-motion: reduce)를 켠 사용자에게는 애니메이션 없이 바로
 * 옮긴다(motion-safe:). 트랙 색 전환은 움직임이 아니라 그대로 둔다.
 */
interface ThemeSwitchProps {
    isDark: boolean;
    onToggle: () => void;
}

export default function ThemeSwitch({ isDark, onToggle }: ThemeSwitchProps) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={isDark}
            aria-label="다크 모드"
            onClick={onToggle}
            className="group -my-2.5 -mr-1 inline-flex min-h-12 min-w-12 items-center justify-center rounded-full focus:outline-hidden"
        >
            <span
                aria-hidden="true"
                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-300 group-focus-visible:ring-2 group-focus-visible:ring-primary-500 group-focus-visible:ring-offset-2 dark:group-focus-visible:ring-offset-surface-900 ${isDark ? 'bg-primary-600' : 'bg-surface-200'}`}
            >
                <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md motion-safe:transition-transform motion-safe:duration-300 ${isDark ? 'translate-x-6' : 'translate-x-1'}`} />
            </span>
        </button>
    );
}
