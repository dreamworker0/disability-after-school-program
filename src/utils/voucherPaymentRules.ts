/**
 * 바우처 결제 공통 규칙 — 의존성 없는 순수 모듈.
 *
 * 앱(업로드 중복 차단)과 Node 스크립트(진단·중복 정리)가 **같은 판정 함수**를 써야 하므로
 * 아무것도 import 하지 않는다. `src/types/voucherPayment.ts` 는 `schemas/common` →
 * Sentry(import.meta.env) 를 끌고 와 tsx 로 실행하는 스크립트에서 깨진다.
 *
 * voucherPayments 문서는 저장 경로에 따라 필드명이 두 갈래다(ADR-0003).
 * - 현행 업로드(saveVoucherRows, VoucherRow 형상): providerName·targetPersonnel·usedHours(시간)·retroactiveReason
 * - 정본 스키마(VoucherPaymentRow 형상, 레거시): staffName·headcount·totalMinutes(분)·retroReason
 * 지문은 두 형상을 같은 값으로 정규화한 뒤 만든다.
 */

/** 지문 계산에 쓰는 문서 필드(두 형상의 합집합). 값은 Firestore 원본 그대로 받는다. */
export interface VoucherFingerprintSource {
  approvedAt?: unknown;
  paymentType?: unknown;
  beneficiaryName?: unknown;
  providerName?: unknown;
  staffName?: unknown;
  targetPersonnel?: unknown;
  headcount?: unknown;
  amount?: unknown;
  totalMinutes?: unknown;
  usedHours?: unknown;
  startTime?: unknown;
  endTime?: unknown;
  paymentMethod?: unknown;
  retroactiveReason?: unknown;
  retroReason?: unknown;
  seq?: unknown;
}

function str(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function num(v: unknown): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** 결제 1건의 시간(분, 부호 보존). totalMinutes(분)가 있으면 그것, 없으면 usedHours(시간)×60. */
export function voucherMinutes(v: { totalMinutes?: unknown; usedHours?: unknown }): number {
  const total = num(v.totalMinutes);
  if (total !== 0) return Math.round(total);
  return Math.round(num(v.usedHours) * 60);
}

/** 승인취소·매입취소 등 '취소' 결제구분인지 */
export function isCancelledVoucherPayment(paymentType: unknown): boolean {
  return str(paymentType).includes('취소');
}

/** 합산 규칙이 읽는 필드 */
export interface VoucherAmountSource {
  paymentType?: unknown;
  serviceType?: unknown;
  amount?: unknown;
  totalMinutes?: unknown;
  usedHours?: unknown;
}

/**
 * 결제 1건이 합계에 더하는 시간(분)·금액(원). **월 합계·통계·업로드 화면 카드·활동기록 대조가
 * 모두 이 함수 하나를 쓴다** — 규칙이 화면마다 갈라지지 않게 하기 위해서다.
 *
 * - 정상결제·소급결제 → 그대로 더한다(값은 절댓값).
 * - 승인취소·매입취소 → **제외만 한다(0).** 전자바우처 엑셀의 취소 행은 원결제와 별개인
 *   차감 행이 아니라 **원결제 행 자체**다(승인일시·시간·금액이 원결제 그대로, 양수이고 결제구분만
 *   취소). 다시 결제한 건은 뒤에 별도 정상/소급결제 행으로 들어온다. 그래서 부호를 뒤집어 빼면
 *   두 번 차감되고, 같은 시간의 정상결제와 짝지어 지우면 재결제 행까지 지워진다.
 *   근거: ADR-0011 (2026-10-09 운영 데이터 — 3/28 승인취소 480분 + 같은 시간 소급결제 480분).
 * - 사업유형이 인정결제(serviceType)인 행 → 0. 기존 통계 규칙(정상결제 + 인정결제 차감 = 0)을 유지한다.
 * - 그 밖의 알 수 없는 결제구분 → 0.
 */
export function voucherContribution(v: VoucherAmountSource): { minutes: number; amount: number } {
  const pt = str(v.paymentType);
  if (pt !== '정상결제' && pt !== '소급결제') return { minutes: 0, amount: 0 };
  if (str(v.serviceType) === '인정결제') return { minutes: 0, amount: 0 };
  return { minutes: Math.abs(voucherMinutes(v)), amount: Math.abs(Math.round(num(v.amount))) };
}

/** 여러 결제의 합계 (voucherContribution 합) */
export function sumVoucherContribution(list: readonly VoucherAmountSource[]): { minutes: number; amount: number } {
  let minutes = 0;
  let amount = 0;
  for (const v of list) {
    const c = voucherContribution(v);
    minutes += c.minutes;
    amount += c.amount;
  }
  return { minutes, amount };
}

/**
 * 결제 내용 지문. 업로드 메타(id·orgId·seq·yearMonth·uploadedBy·uploadedAt·createdAt)는 뺀다.
 *
 * - seq 는 엑셀의 '순번' 열이 아니라 **파서가 붙인 파일 내 행 번호**(i+1)라, 기간이 겹치는 다른
 *   파일에 같은 결제가 들어 있으면 값이 달라진다. 기본은 제외(`includeSeq` 는 진단 비교용).
 * - serviceType·businessType 은 두 형상에서 뜻이 어긋나(정본=사업유형, 현행=서비스유형) 제외한다.
 *   승인일시(초)·시작·종료시간·금액·이용자·제공인력만으로 결제는 충분히 구별된다.
 * - 이용자명은 공백을 제거한다(computeDiscrepancies 의 이름 매칭과 같은 기준).
 */
export function voucherFingerprint(v: VoucherFingerprintSource, opts: { includeSeq?: boolean } = {}): string {
  const parts = [
    str(v.approvedAt),
    str(v.paymentType),
    str(v.beneficiaryName).replace(/\s/g, ''),
    str(v.providerName ?? v.staffName),
    str(v.targetPersonnel ?? v.headcount),
    String(Math.round(num(v.amount))),
    String(voucherMinutes(v)),
    str(v.startTime),
    str(v.endTime),
    str(v.paymentMethod),
    str(v.retroactiveReason ?? v.retroReason),
  ];
  if (opts.includeSeq) parts.push(String(num(v.seq)));
  return JSON.stringify(parts);
}

/**
 * 이미 저장된 결제(existing)와 지문이 같은 들어오는 행(incoming)을 **개수 기준**으로 걸러 낸다.
 * 파일 안에 같은 결제가 2행 있고 저장된 것이 1건이면 1행만 새 결제로 본다.
 * 업로드 중복 차단과 중복 정리 스크립트가 같이 쓴다(판정 기준을 하나로).
 */
export function selectNewVoucherRows<T extends VoucherFingerprintSource>(
  existing: readonly VoucherFingerprintSource[],
  incoming: readonly T[],
): { fresh: T[]; duplicates: T[] } {
  const remaining = new Map<string, number>();
  for (const e of existing) {
    const fp = voucherFingerprint(e);
    remaining.set(fp, (remaining.get(fp) ?? 0) + 1);
  }
  const fresh: T[] = [];
  const duplicates: T[] = [];
  for (const row of incoming) {
    const fp = voucherFingerprint(row);
    const left = remaining.get(fp) ?? 0;
    if (left > 0) {
      remaining.set(fp, left - 1);
      duplicates.push(row);
    } else {
      fresh.push(row);
    }
  }
  return { fresh, duplicates };
}
