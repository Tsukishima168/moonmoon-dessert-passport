/** 每日簽到入口卡片：點擊後開啟 CheckinModal。 */
import React from 'react';
import { Calendar, ChevronRight, CheckCircle } from 'lucide-react';
import { nextCheckinReward, type CheckinStatus } from '../src/lib/checkinService';

interface CheckinCardProps {
    status: CheckinStatus | null | undefined;
    onOpen: () => void;
}

const CheckinCard: React.FC<CheckinCardProps> = ({ status, onOpen }) => {
    const done = status?.checkedToday ?? false;
    const next = nextCheckinReward(status?.streak ?? 0);
    return (
        <button type="button" onClick={onOpen} className={`checkin-card ${done ? 'is-done' : ''}`}>
            <span className="member-icon">{done ? <CheckCircle size={22} aria-hidden="true" /> : <Calendar size={22} aria-hidden="true" />}</span>
            <span className="checkin-card-copy">
                <strong>每日簽到{status && status.streak > 0 && <small>連續 {status.streak} 天</small>}</strong>
                <span>{status
                    ? `${done ? '今天已簽到，' : ''}再簽 ${next.days} 天可得 ${next.points} 點`
                    : '連續簽到，累積可兌換點數'}</span>
            </span>
            <span className="checkin-card-action">{done ? '查看' : '簽到'}<ChevronRight size={16} aria-hidden="true" /></span>
        </button>
    );
};

export default CheckinCard;
