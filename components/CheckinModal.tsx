/** 每日簽到：這一輪 7 天的進度、本月日曆與簽到按鈕。天數與點數都來自伺服器。 */
import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import {
    CHECKIN_CYCLE_DAYS, CHECKIN_REWARDS, CHECKIN_RULE_TEXT, checkinCycleDay, nextCheckinReward,
    type CheckinResult, type CheckinStatus,
} from '../src/lib/checkinService';
import { taipeiDateKey } from '../src/lib/taipeiDate';
import { KiwimuDialog } from './kiwimu/KiwimuDialog';

interface CheckinModalProps {
    /** undefined = 讀取中，null = 讀不到 */
    status: CheckinStatus | null | undefined;
    onCheckin: () => Promise<CheckinResult | null>;
    onClose: () => void;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

const CheckinModal: React.FC<CheckinModalProps> = ({ status, onCheckin, onClose }) => {
    const [checking, setChecking] = useState(false);
    const [saved, setSaved] = useState<(CheckinResult & { day: string }) | null>(null);
    const [failed, setFailed] = useState(false);
    // 換日後，昨天的簽到結果就不算今天的
    const result = saved && (!status || saved.day === status.today) ? saved : null;

    const [year, month, today] = (status?.today ?? taipeiDateKey()).split('-').map(Number);
    const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const streak = result?.streak ?? status?.streak ?? 0;
    const done = Boolean(result) || (status?.checkedToday ?? false);
    const cycleDay = checkinCycleDay(streak);
    // 剛好完成第 7 天、隔天還沒簽：下一次是新的一輪，進度從 0 開始。
    const filled = !done && cycleDay === CHECKIN_CYCLE_DAYS ? 0 : cycleDay;
    const next = nextCheckinReward(streak);
    const nextText = `再簽 ${next.days} 天可得 ${next.points} 點`;

    const handleCheckin = async () => {
        if (checking) return;
        setChecking(true);
        setFailed(false);
        const response = await onCheckin();
        if (response) setSaved({ ...response, day: taipeiDateKey() });
        else setFailed(true);
        setChecking(false);
    };

    return (
        <KiwimuDialog labelledBy="checkin-title" onClose={onClose} className="checkin-dialog">
            <header className="checkin-head">
                <div>
                    <p className="member-eyebrow">DAILY CHECK-IN</p>
                    <h2 id="checkin-title">每日簽到</h2>
                    <p>{streak > 0 ? `已連續 ${streak} 天` : status ? '今天開始第 1 天' : status === null ? '暫時讀不到紀錄，簽到一樣會算' : '紀錄讀取中…'}</p>
                </div>
                <button type="button" onClick={onClose} aria-label="關閉"><X size={20} aria-hidden="true" /></button>
            </header>

            <ol className="checkin-cycle" aria-label={`這一輪已簽到 ${filled} 天，共 ${CHECKIN_CYCLE_DAYS} 天`}>
                {Array.from({ length: CHECKIN_CYCLE_DAYS }, (_, i) => i + 1).map((day) => (
                    <li key={day} className={`${day <= filled ? 'is-done' : ''} ${CHECKIN_REWARDS[day] ? 'has-points' : ''}`}>
                        <span>{day <= filled ? <Check size={16} aria-hidden="true" /> : day}</span>
                        <small>{CHECKIN_REWARDS[day] ? `${CHECKIN_REWARDS[day]} 點` : ' '}</small>
                    </li>
                ))}
            </ol>

            <div className="checkin-month">
                <h3>{year} 年 {month} 月</h3>
                <div className="checkin-grid" aria-hidden="true">
                    {WEEKDAYS.map((day) => <small key={day}>{day}</small>)}
                    {Array.from({ length: firstWeekday }, (_, i) => <span key={`pad-${i}`} />)}
                    {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => (
                        <span key={day} className={`${status?.monthDays.includes(day) ? 'is-done' : ''} ${day === today ? 'is-today' : ''}`}>{day}</span>
                    ))}
                </div>
                {status && <p>本月簽到 {status.monthDays.length} 天</p>}
            </div>

            <div className="checkin-action" aria-live="polite">
                {done ? (
                    <p className="checkin-done">
                        <strong>{result && !result.already
                            ? (result.points > 0 ? `簽到完成，得到 ${result.points} 點` : '簽到完成')
                            : '今天已經簽到'}</strong>
                        {nextText}
                    </p>
                ) : (
                    <button type="button" className="member-button member-button-dark" onClick={handleCheckin} disabled={checking}>
                        {checking ? '簽到中…' : '今天簽到'}
                    </button>
                )}
                {failed && <p role="alert" className="member-sync-message is-error">簽到沒有完成，請確認網路後再按一次。</p>}
                <small>{CHECKIN_RULE_TEXT}</small>
            </div>
        </KiwimuDialog>
    );
};

export default CheckinModal;
