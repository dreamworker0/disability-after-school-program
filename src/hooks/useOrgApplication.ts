/**
 * useOrgApplication — 기관 사용 신청 폼 로직 훅
 * 폼 상태, 파일 처리(검증/압축/드래그), 제출(익명로그인+업로드+OCR) 관리
 */
import { useState, useRef, useCallback } from 'react';
import { auth as firebaseAuth, firebaseFunctions } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { TERMS_VERSION, PRIVACY_VERSION } from '../lib/legalVersions';
import { describeOrgApplicationError } from '../lib/orgApplicationError';

// 허용 파일 타입
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/**
 * 이미지 압축 (최대 1200px, JPEG)
 */
async function compressImage(file: File): Promise<File> {
    try {
        // 압축 라이브러리(~20KB gz)는 파일 선택 시점에만 로드 — 경량 /apply 첫 로드에서 제외
        const { default: imageCompression } = await import('browser-image-compression');
        return await imageCompression(file, {
            maxSizeMB: 1,
            maxWidthOrHeight: 1200,
            useWebWorker: true,
            fileType: 'image/jpeg'
        });
    } catch (e) {
        console.error('이미지 압축 실패, 원본 반환:', e);
        return file;
    }
}

/**
 * File을 Base64 문자열로 변환 (data: MIME;base64, 포맷)
 */
async function fileToBase64(file: File | Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result === 'string') {
                resolve(reader.result);
            } else {
                reject(new Error('파일 읽기 실패(결과가 문자열이 아님)'));
            }
        };
        reader.onerror = error => reject(error);
        reader.readAsDataURL(file);
    });
}

/**
 * 전화번호 포맷팅 (000-0000-0000)
 */
export function formatPhoneNumber(value: string) {
    const nums = value.replace(/[^0-9]/g, '').slice(0, 11);
    if (nums.length <= 3) return nums;
    if (nums.length <= 7) return `${nums.slice(0, 3)}-${nums.slice(3)}`;
    return `${nums.slice(0, 3)}-${nums.slice(3, 7)}-${nums.slice(7)}`;
}

/**
 * 휴대폰 번호인가 (010·011·016~019, 하이픈 등 구분자는 무시)
 *
 * 기관 신청이 승인되면 초대 코드가 신청자 번호로 카카오 알림톡으로 간다
 * (functions/utils/sendApprovalSideEffects.ts·sendManualApprovalAlimtalk.ts).
 * 사무실 유선 번호로는 받을 수 없으므로 휴대폰 번호만 받는다.
 * 서버(functions/api/submitOrgApplication.ts)도 같은 규칙으로 다시 검사한다.
 */
export function isMobilePhoneNumber(value: string) {
    return /^01[016789]\d{7,8}$/.test(value.replace(/[^0-9]/g, ''));
}

/** 휴대폰 번호가 아닐 때 보여 줄 안내 (서버 문구와 같은 뜻) */
export const MOBILE_PHONE_REQUIRED_MESSAGE =
    '휴대폰 번호(010으로 시작)를 입력해 주세요. 승인되면 초대 코드를 카카오톡으로 보내 드립니다.';

export default function useOrgApplication() {
    const fileInputRef = useRef<HTMLInputElement | null>(null);
    const currentUser = firebaseAuth.currentUser;

    // 폼 상태
    const [form, setForm] = useState({
        applicantName: currentUser?.displayName || '',
        orgName: '',
        applicantEmail: currentUser?.email || '',
        applicantPhone: '',
        message: '',
    });
    const [imageFile, setImageFile] = useState<File | null>(null);
    const [imagePreview, setImagePreview] = useState<string | null>(null);
    const [loading, setLoading] = useState(false);
    const [ocrStatus, setOcrStatus] = useState(''); // '' | 'uploading' | 'analyzing' | 'done'
    const [error, setError] = useState('');
    // 서버가 증빙서류를 반려한 상태 — 파일 선택 영역을 강조해 '다시 올리기'를 유도한다.
    const [docRejected, setDocRejected] = useState(false);
    const [isDragging, setIsDragging] = useState(false);
    const [success, setSuccess] = useState(false);
    const [agreeTerms, setAgreeTerms] = useState(false);
    const [agreePrivacy, setAgreePrivacy] = useState(false);

    // 폼 입력 핸들러
    const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setForm(prev => ({ ...prev, [e.target.name]: e.target.value }));
    }, []);

    const handlePhoneChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        const formatted = formatPhoneNumber(e.target.value);
        setForm(prev => ({ ...prev, applicantPhone: formatted }));
    }, []);

    // 파일 검증 및 설정
    const processFile = useCallback((file: File | undefined) => {
        if (!file) return;
        if (!ALLOWED_TYPES.includes(file.type)) {
            setError('JPG, PNG 이미지 또는 PDF 파일만 업로드 가능합니다.');
            return;
        }
        if (file.size > MAX_FILE_SIZE) {
            setError('파일 크기는 5MB 이하여야 합니다.');
            return;
        }
        setError('');
        setDocRejected(false); // 새 파일을 골랐으면 지난 반려 표시는 지운다
        setImageFile(file);
        setImagePreview(URL.createObjectURL(file));
    }, []);

    const handleImageChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
        processFile(e.target.files?.[0]);
    }, [processFile]);

    // 드래그 앤 드롭
    const handleDragOver = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(true);
    }, []);

    const handleDragLeave = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
    }, []);

    const handleDrop = useCallback((e: React.DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragging(false);
        processFile(e.dataTransfer.files[0]);
    }, [processFile]);

    // 제출
    const handleSubmit = useCallback(async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();

        if (!form.orgName || !form.applicantName || !form.applicantEmail || !form.applicantPhone) {
            setError('필수 항목을 모두 입력해주세요.');
            return;
        }

        if (!isMobilePhoneNumber(form.applicantPhone)) {
            setError(MOBILE_PHONE_REQUIRED_MESSAGE);
            return;
        }

        // 제출 버튼 disabled 만으로는 동의를 강제할 수 없다(개발자도구로 해제 가능).
        // 서버도 같은 검증을 하지만, 여기서 막아야 사용자에게 이유를 알려줄 수 있다.
        if (!agreeTerms || !agreePrivacy) {
            setError('이용약관과 개인정보 처리방침에 모두 동의해주세요.');
            return;
        }

        if (!imageFile) {
            setError('비영리 증빙서류를 업로드해주세요.');
            return;
        }

        setLoading(true);
        setError('');
        setDocRejected(false);

        try {
            // 1. 파일 압축 및 변환
            let fileToUpload: File | Blob = imageFile;
            let finalMimeType = imageFile.type;

            if (imageFile.type.startsWith('image/')) {
                setOcrStatus('uploading');
                fileToUpload = await compressImage(imageFile) as Blob;
                finalMimeType = 'image/jpeg';
            }

            const base64Data = await fileToBase64(fileToUpload);

            // 2. Cloud Functions Callable 호출 (서류 AI 판별 → 기관 생성 + Storage 업로드)
            //    서버가 업로드 전에 증빙서류를 OCR 로 검증하므로, 대기 시간의 대부분은 분석이다.
            //    비영리 증빙으로 인정되지 않으면 여기서 failed-precondition 으로 되돌아온다.
            setOcrStatus('analyzing');
            // 서버가 OCR(Gemini)까지 수행하므로 기본 70초 타임아웃으로는 콜드스타트 시 모자란다.
            const submitAppFn = httpsCallable(firebaseFunctions, 'submitOrgApplication', { timeout: 120000 });


            await submitAppFn({
                orgName: form.orgName.trim(),
                applicantName: form.applicantName.trim(),
                applicantEmail: form.applicantEmail.trim(),
                applicantPhone: form.applicantPhone.trim(),
                message: form.message.trim(),
                imageBase64: base64Data,
                imageMimeType: finalMimeType,
                // 동의 증빙 — 화면에 실제로 표시한 문서 버전을 함께 보낸다.
                // 서버가 현재 버전과 대조해, 구버전 번들이 옛 문서를 보여준 채 받은 동의를 걸러낸다.
                agreements: {
                    terms: agreeTerms,
                    privacy: agreePrivacy,
                    termsVersion: TERMS_VERSION,
                    privacyVersion: PRIVACY_VERSION,
                },
            });

            // 완료
            setOcrStatus('done');
            setSuccess(true);
        } catch (err: unknown) {
            // 서류 반려 사유는 서버 문구를 그대로 보여준다 — 무엇을 다시 올려야 하는지가 담겨 있다.
            const { message, needsNewDocument } = describeOrgApplicationError(err);
            setError(message);
            setDocRejected(needsNewDocument);
            console.error(err);
        } finally {
            setLoading(false);
            setOcrStatus('');
        }
    }, [form, imageFile, agreeTerms, agreePrivacy]);

    const handleGoBack = useCallback(async (navigate: (path: string) => void) => {
        navigate('/');
    }, []);

    return {
        // 상태
        form, imageFile, imagePreview, loading, ocrStatus,
        error, docRejected, isDragging, success, agreeTerms, agreePrivacy,
        fileInputRef, currentUser,
        // 세터
        setAgreeTerms, setAgreePrivacy,
        // 핸들러
        handleChange, handlePhoneChange, handleImageChange,
        handleDragOver, handleDragLeave, handleDrop,
        handleSubmit, handleGoBack,
    };
}
