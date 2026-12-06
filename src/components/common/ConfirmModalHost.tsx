/**
 * ConfirmModalHost — useConfirm() 호출을 화면의 ConfirmModal 하나에 연결한다.
 *
 * App 루트에서 한 번만 렌더한다. 스토어 구독을 여기로 모아 두면 확인 창이 열리고 닫힐 때
 * App 전체가 다시 렌더되지 않고, 테스트도 실제와 같은 연결(type·input 옵션 전달)을 검증한다.
 * (예전에는 App 이 type/input 옵션을 넘기지 않아 입력 모드 확인 창이 입력칸 없이 떴고,
 *  기관 신청 반려처럼 사유가 필요한 흐름이 항상 실패했다.)
 */
import ConfirmModal from './ConfirmModal';
import { useConfirmStore } from '../../store/useConfirmStore';

export default function ConfirmModalHost() {
    const open = useConfirmStore(state => state.open);
    const options = useConfirmStore(state => state.options);
    const handleConfirm = useConfirmStore(state => state.handleConfirm);
    const handleCancel = useConfirmStore(state => state.handleCancel);

    return (
        <ConfirmModal
            open={open}
            title={options.title}
            message={options.message}
            type={options.type}
            inputLabel={options.inputLabel}
            inputPlaceholder={options.inputPlaceholder}
            inputDefault={options.inputDefault}
            confirmText={options.confirmText || '확인'}
            cancelText={options.cancelText || '취소'}
            confirmColor={options.confirmColor || 'primary'}
            onConfirm={handleConfirm}
            onCancel={handleCancel}
        />
    );
}
