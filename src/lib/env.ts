import { Capacitor } from '@capacitor/core';

/**
 * 현재 앱이 순수 웹인지, 네이티브 컨테이너(Capacitor) 내부에서 동작 중인지 확인합니다.
 */
export const isNativeApp = () => {
    return Capacitor.isNativePlatform();
};
