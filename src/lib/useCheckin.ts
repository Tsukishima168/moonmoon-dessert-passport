import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCheckinStatus, performDailyCheckin, type CheckinResult, type CheckinStatus } from './checkinService';
import { msUntilTaipeiMidnight } from './taipeiDate';

/** 目前登入會員的簽到狀態：undefined = 未登入或讀取中，null = 讀不到。 */
export function useCheckin(userId: string | null) {
    const [state, setState] = useState<{ owner: string; status: CheckinStatus | null } | null>(null);
    const version = useRef(0);
    const currentUser = useRef(userId);

    const refresh = useCallback(async () => {
        const request = ++version.current;
        if (!userId) {
            setState(null);
            return;
        }
        const status = await fetchCheckinStatus();
        if (request === version.current) setState({ owner: userId, status });
    }, [userId]);

    useEffect(() => {
        currentUser.current = userId;
        void refresh();
        // 放到隔天再打開、或在別台手機簽過，回到畫面時重讀。
        const onVisible = () => { if (document.visibilityState === 'visible') void refresh(); };
        window.addEventListener('pageshow', refresh);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', onVisible);
        return () => {
            version.current++;
            window.removeEventListener('pageshow', refresh);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', onVisible);
        };
    }, [refresh, userId]);

    // 畫面一直開著跨過午夜：換日後重讀，不會停在「今天已簽到」。
    useEffect(() => {
        if (!state) return;
        const timer = setTimeout(() => void refresh(), msUntilTaipeiMidnight() + 2000);
        return () => clearTimeout(timer);
    }, [state, refresh]);

    const checkin = useCallback(async (): Promise<CheckinResult | null> => {
        const result = await performDailyCheckin();
        // 等待期間換了帳號，就不要用舊帳號的重讀蓋掉新帳號。
        if (result && currentUser.current === userId) await refresh();
        return result;
    }, [refresh, userId]);

    return { status: state && state.owner === userId ? state.status : undefined, checkin, refresh };
}
