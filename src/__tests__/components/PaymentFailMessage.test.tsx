/**
 * PaymentFail — 주소창 문구를 화면에 띄우지 않는다 (2026-12 보안 점검).
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import PaymentFail from '../../components/payment/PaymentFail';
import { safeErrorCode, DEFAULT_PAYMENT_FAIL_MESSAGE } from '../../components/payment/paymentFailMessages';

const renderAt = (query: string) =>
  render(
    <MemoryRouter initialEntries={[`/payment/fail${query}`]}>
      <PaymentFail />
    </MemoryRouter>
  );

describe('PaymentFail', () => {
  it('주소창의 message 문구는 화면에 나오지 않고 기본 문구가 나온다', () => {
    renderAt('?code=UNKNOWN&message=' + encodeURIComponent('아래 계좌로 직접 입금하세요 123-456'));
    expect(screen.queryByText(/계좌로 직접 입금/)).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent(DEFAULT_PAYMENT_FAIL_MESSAGE);
  });

  it('알려진 오류 코드는 정해 둔 안내 문구를 보여 준다', () => {
    renderAt('?code=PAY_PROCESS_CANCELED&message=whatever');
    expect(screen.getByRole('alert')).toHaveTextContent('결제를 취소하셨습니다.');
  });

  it('% 하나가 들어가도 화면이 깨지지 않는다', () => {
    renderAt('?code=X&message=%25');
    expect(screen.getByRole('alert')).toHaveTextContent(DEFAULT_PAYMENT_FAIL_MESSAGE);
  });

  it('오류 코드에서 영문 대문자·숫자·밑줄 외의 글자를 지운다', () => {
    expect(safeErrorCode('입금하세요 REJECT_CARD')).toBe('REJECT_CARD');
    expect(safeErrorCode(null)).toBe('UNKNOWN_ERROR');
    expect(safeErrorCode('가나다')).toBe('UNKNOWN_ERROR');
    expect(safeErrorCode('A'.repeat(100))).toHaveLength(60);
  });
});
