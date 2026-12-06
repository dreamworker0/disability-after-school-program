/**
 * useBulkUploadFile — 엑셀 일괄 업로드 모달의 공통 파일 상태 훅.
 *
 * BulkUploadShell 과 짝으로 사용한다. 선택 파일 · 차단 오류 목록 · 업로드 중 플래그와
 * 숨김 file input ref, 파일 선택 핸들러, 초기화 함수를 제공한다.
 * 엑셀 파싱·업로드 같은 도메인 로직은 각 모달이 담당한다.
 */
import { useRef, useState, type ChangeEvent } from 'react';

export function useBulkUploadFile() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setUploadErrors([]);
    }
  };

  /** 선택 파일·오류 상태와 file input 값을 모두 초기화 */
  const resetFile = () => {
    setSelectedFile(null);
    setUploadErrors([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return {
    selectedFile,
    setSelectedFile,
    uploadErrors,
    setUploadErrors,
    loading,
    setLoading,
    fileInputRef,
    handleFileSelect,
    resetFile,
  };
}

/**
 * 엑셀 파일의 첫 번째 시트를 행 객체(헤더명 → 셀 값) 배열로 읽는다.
 * xlsx 모듈은 번들 크기를 위해 동적 import 한다.
 */
export async function readFirstSheetRows<T = Record<string, string | number>>(
  file: File,
): Promise<T[]> {
  const XLSX = await import('@e965/xlsx');
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array' });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json<T>(ws);
}
