import React, { useEffect, useRef, useState } from 'react';
import { parseRewardQr } from '../lib/rewardQr';

interface Props {
  onScan: (code: string) => void;
  onClose: () => void;
}

export default function RewardQrScanner({ onScan, onClose }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [notice, setNotice] = useState('正在啟動相機…');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const video = videoRef.current;
    const release = () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (video) video.srcObject = null;
    };
    const fail = (message: string) => {
      if (stopped) return;
      release();
      setNotice(message);
      setFailed(true);
    };
    const onVisibility = () => {
      if (document.hidden) fail('相機已暫停，請關閉後重新掃描，或直接輸入兌換碼。');
    };
    document.addEventListener('visibilitychange', onVisibility);

    async function start() {
      try {
        if (!video || !navigator.mediaDevices?.getUserMedia) {
          fail('這個瀏覽器無法開啟相機，請使用手動輸入兌換碼。');
          return;
        }
        // Decode locally, including on browsers without BarcodeDetector.
        const { default: decode } = await import('jsqr');
        if (stopped) return;
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 720 } },
        });
        if (stopped) {
          stream.getTracks().forEach(track => track.stop());
          return;
        }
        video.srcObject = stream;
        await video.play();
        if (stopped) return;
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          fail('無法讀取相機畫面，請使用手動輸入。');
          return;
        }
        stream.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
          fail('相機已中斷，請重新掃描或手動輸入。');
        }, { once: true }));
        setNotice('將客人手機上的兌換券 QR Code 對準畫面。');

        function scan() {
          if (stopped || !video || !ctx) return;
          try {
            if (video.readyState >= 2 && video.videoWidth && video.videoHeight) {
              const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
              canvas.width = Math.round(video.videoWidth * scale);
              canvas.height = Math.round(video.videoHeight * scale);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const result = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'dontInvert' });
              if (result) {
                const code = parseRewardQr(result.data);
                if (code) {
                  release();
                  onScan(code);
                  return;
                }
                setNotice('這不是有效的 Passport 兌換券 QR Code，請重新對準兌換券。');
              }
            }
            timer = setTimeout(scan, 160);
          } catch {
            fail('無法讀取相機畫面，請使用手動輸入。');
          }
        }
        scan();
      } catch (error) {
        const denied = error instanceof DOMException && error.name === 'NotAllowedError';
        fail(denied ? '相機權限未開啟，請允許相機存取並重新整理頁面，或使用手動輸入。' : '目前無法開啟相機，請使用手動輸入。');
      }
    }
    void start();

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [onScan]);

  return (
    <div className="redeem-scanner">
      {!failed && <video ref={videoRef} autoPlay playsInline muted aria-label="QR Code 掃描畫面" />}
      <p role="status">{notice}</p>
      <button type="button" className="member-button" onClick={onClose}>關閉相機／手動輸入</button>
    </div>
  );
}
