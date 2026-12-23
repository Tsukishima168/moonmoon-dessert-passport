import React, { useEffect, useState } from 'react';
import { STAMPS } from '../constants';

// 收到印章時，畫面中央落下一枚紅印。純裝飾：文字通知仍由原本的 role="status" 負責。
// 事件由 passportUtils.unlockStamp 在印章真的存好之後送出，重複或沒存成功都不會播。
const StampMoment: React.FC = () => {
    const [landed, setLanded] = useState<{ name: string; count: number; key: number } | null>(null);

    useEffect(() => {
        const onStamp = (event: Event) => {
            if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
            const { stampId } = (event as CustomEvent<{ stampId: string }>).detail;
            const stamp = STAMPS.find(s => s.id === stampId);
            // 同時收到好幾枚時只落一次章，改寫總數
            if (stamp) setLanded(prev => (prev
                ? { ...prev, count: prev.count + 1 }
                : { name: stamp.name, count: 1, key: Date.now() }));
        };
        document.addEventListener('stamp-unlocked', onStamp);
        return () => document.removeEventListener('stamp-unlocked', onStamp);
    }, []);

    const key = landed?.key;
    useEffect(() => {
        if (!key) return;
        const timer = window.setTimeout(() => setLanded(null), 1700);
        return () => window.clearTimeout(timer);
    }, [key]);

    if (!landed) return null;
    return (
        <div key={landed.key} className="stamp-moment" aria-hidden="true" onClick={() => setLanded(null)}>
            <div className="stamp-moment-seal">
                <small>MOON ISLAND</small>
                <b>{landed.count > 1 ? `${landed.count} 枚印章` : landed.name}</b>
                <small>已集章</small>
            </div>
        </div>
    );
};

export default StampMoment;
