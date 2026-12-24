import React, { useEffect, useRef } from 'react';

interface KiwimuDialogProps {
  labelledBy: string;
  onClose: () => void;
  className?: string;
  children: React.ReactNode;
}

/** 會員頁共用彈窗：用瀏覽器原生 dialog，焦點鎖定與 Esc 關閉都由瀏覽器處理。 */
export const KiwimuDialog: React.FC<KiwimuDialogProps> = ({ labelledBy, onClose, className = '', children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      className={`member-dialog ${className}`}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="member-dialog-body">{children}</div>
    </dialog>
  );
};
