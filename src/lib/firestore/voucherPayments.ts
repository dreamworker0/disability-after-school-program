import {
  collection, getDocs, doc, writeBatch, query, where, serverTimestamp
} from 'firebase/firestore';
import { db } from '../firebase';
import type { VoucherPayment } from '../../types/voucherPayment';
import { VoucherPaymentSchema } from '../../types/voucherPayment';
import { type VoucherRow, getRowYearMonth } from '../../utils/voucherParserUtils';
import { selectNewVoucherRows, type VoucherFingerprintSource } from '../../utils/voucherPaymentRules';
import { logger } from '../logger';
import { createDocParser } from './parseDoc';

const COL = 'voucherPayments';
const UPLOAD_BATCH_SIZE = 250; // 미리보기 업로드 청크 크기(기존 모달 동작 유지)

// 모든 필드 변환·검증·폴백(Timestamp→ISO, 엑셀 시리얼 처리 등)은 VoucherPaymentSchema 가 담당한다.
const fromDoc = createDocParser(VoucherPaymentSchema, 'VoucherPayment');

// 정본 스키마 형상으로만 저장하던 uploadVoucherPayments 는 호출처가 없어 제거했다(2026-10).
// 업로드 경로는 saveVoucherRows 하나 — 중복 확인을 우회하는 저장 경로를 남기지 않는다.

export interface VoucherUploadPlan {
  /** 아직 저장되지 않은 행(이것만 저장한다) */
  newRows: VoucherRow[];
  /** 이미 저장된 결제와 지문이 같아 건너뛸 행 수 */
  duplicateCount: number;
}

/**
 * 업로드할 행 중 아직 저장되지 않은 것만 고른다(업로드 중복 차단).
 *
 * 파일 행이 걸치는 달(행별 서비스월 + 승인일시 월 — 옛 문서는 승인월로 저장됐을 수 있다)의
 * 기존 문서를 모두 읽어, 결제 내용 지문(voucherFingerprint — 업로드 메타·순번 제외, 레거시
 * 필드명 정규화)이 같은 행을 **개수 기준**으로 뺀다.
 * 기존 문서 조회가 실패하면 예외를 그대로 던진다 — 확인 못 한 채 저장하면 두 벌이 생길 수 있다.
 */
export async function planVoucherUpload(
  orgId: string,
  rows: VoucherRow[],
  fallbackYearMonth: string,
): Promise<VoucherUploadPlan> {
  if (rows.length === 0) return { newRows: [], duplicateCount: 0 };
  const months = new Set<string>();
  for (const row of rows) {
    months.add(getRowYearMonth(row, fallbackYearMonth));
    const approvedMonth = String(row.approvedAt ?? '').match(/^(\d{4})-(\d{2})/);
    if (approvedMonth) months.add(`${approvedMonth[1]}-${approvedMonth[2]}`);
  }
  const existing: VoucherFingerprintSource[] = [];
  for (const ym of months) {
    const snap = await getDocs(query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('yearMonth', '==', ym),
    ));
    // 지문 계산은 원본 필드를 그대로 받는다(unknown 정규화) — 도메인 바인딩이 아니라 비교용.
    snap.docs.forEach(d => existing.push(d.data()));
  }
  const { fresh, duplicates } = selectNewVoucherRows(existing, rows);
  return { newRows: fresh, duplicateCount: duplicates.length };
}

/**
 * 엑셀 미리보기 행(VoucherRow)을 청크 배치로 저장한다. **이미 저장된 결제는 건너뛴다** —
 * 저장 직전에 planVoucherUpload 로 다시 확인하므로, 확인 창이 떠 있는 사이 다른 업로드가
 * 끼어들어도 두 벌이 생기지 않는다. 기존 문서 조회가 실패하면 아무것도 저장하지 않고 던진다.
 *
 * 필드 형상(orgId·행별 yearMonth·row 스프레드)·uploadedBy(사용자 이름)·createdAt 은 기존 그대로.
 * (VoucherPaymentRow 로의 형상 통일은 ADR-0003 별도 과제.)
 * @returns 실제로 저장한 건수와 건너뛴(이미 저장된) 건수
 */
export async function saveVoucherRows(
  orgId: string,
  rows: VoucherRow[],
  opts: { uploadedBy: string; fallbackYearMonth: string }
): Promise<{ saved: number; skippedDuplicates: number }> {
  const { newRows, duplicateCount } = await planVoucherUpload(orgId, rows, opts.fallbackYearMonth);
  if (duplicateCount > 0) {
    logger.info(`[voucherPayments] saveVoucherRows: 이미 저장된 결제 ${duplicateCount}건 건너뜀`);
  }
  let saved = 0;
  const totalChunks = Math.ceil(newRows.length / UPLOAD_BATCH_SIZE);
  for (let i = 0; i < newRows.length; i += UPLOAD_BATCH_SIZE) {
    const batch = writeBatch(db);
    for (const row of newRows.slice(i, i + UPLOAD_BATCH_SIZE)) {
      // ...row 를 먼저 펼치고 서버 확정 필드로 덮어쓴다 — 행에 orgId/yearMonth 등이
      // 섞여 들어와도 조직 격리 필드를 위조할 수 없게 한다(교차 조직 오염 방어).
      batch.set(doc(collection(db, COL)), {
        ...row,
        orgId,
        yearMonth: getRowYearMonth(row, opts.fallbackYearMonth),
        uploadedBy: opts.uploadedBy,
        createdAt: serverTimestamp(),
      });
      saved++;
    }
    logger.info(`[voucherPayments] saveVoucherRows: 청크 ${Math.floor(i / UPLOAD_BATCH_SIZE) + 1}/${totalChunks} 커밋`);
    await batch.commit();
  }
  return { saved, skippedDuplicates: duplicateCount };
}

/** 월별 바우처 결제 조회 (yearMonth 필드 기준) */
export async function getVoucherPaymentsByYearMonth(orgId: string, yearMonth: string): Promise<VoucherPayment[]> {
  try {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('yearMonth', '==', yearMonth)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => fromDoc(d.id, d.data()));
  } catch (error) {
    logger.error('[voucherPayments] getVoucherPaymentsByYearMonth error:', error);
    throw error;
  }
}

