import React, { useCallback, useState } from 'react'
import { ScanLine } from 'lucide-react'
import RewardQrScanner from '../components/RewardQrScanner'
import { redeemPuddingStaff } from '../api/passportSystem'
import { fulfillRewardRedemptionStaff, type RewardRedemption } from '../api/rewards'
import PageHeader from '../components/PageHeader'

export default function RedeemPage() {
  const [mode, setMode] = useState<'reward' | 'passport'>('reward')
  const [pwInput, setPwInput] = useState('')
  const [passportNum, setPassportNum] = useState('')
  const [redemptionCode, setRedemptionCode] = useState('')
  const [scanning, setScanning] = useState(false)
  const [scanNotice, setScanNotice] = useState(false)
  const [redeeming, setRedeeming] = useState(false)
  const [redeemSuccess, setRedeemSuccess] = useState(false)
  const [fulfilledReward, setFulfilledReward] = useState<RewardRedemption | null>(null)
  const [preview, setPreview] = useState<RewardRedemption | null>(null)
  const [purchaseConfirmed, setPurchaseConfirmed] = useState(false)
  const [noOtherDiscount, setNoOtherDiscount] = useState(false)
  const resetPreview = useCallback(() => {
    setPreview(null)
    setPurchaseConfirmed(false)
    setNoOtherDiscount(false)
  }, [])
  const [redeemError, setRedeemError] = useState<string | null>(null)

  const handleScan = useCallback((code: string) => {
    resetPreview()
    setRedemptionCode(code)
    setRedeemError(null)
    setFulfilledReward(null)
    setScanning(false)
    setScanNotice(true)
  }, [resetPreview])

  async function handleRedeem(e: React.FormEvent) {
    e.preventDefault()
    const num = parseInt(passportNum, 10)
    if (!num || num < 1 || num > 100) { setRedeemError('請輸入 1–100 的護照編號'); return }
    if (!pwInput.trim()) { setRedeemError('請輸入店員密碼'); return }

    setRedeeming(true)
    setRedeemError(null)

    const { error } = await redeemPuddingStaff({
      passport_number: num,
      staff_password: pwInput,
    })

    if (error) {
      const msgMap: Record<string, string> = {
        'Invalid password': '密碼錯誤',
        'Passport not found': '找不到此護照編號',
        'Invite slots not full': '邀請尚未集滿',
        'Already redeemed': '已兌換，無法重複使用',
        too_many_attempts_locked: '密碼錯太多次，請稍後再試。',
      }
      setRedeemError(Object.hasOwn(msgMap, error.message) ? msgMap[error.message] : '核銷未完成，請確認網路後再試；若持續發生，請聯繫門市負責人。')
      setRedeeming(false)
    } else {
      setRedeemSuccess(true)
      setRedeeming(false)
    }
  }

  async function handleRewardFulfill(e: React.FormEvent) {
    e.preventDefault()
    const code = redemptionCode.replace(/\s/g, '').toUpperCase()
    if (code.length < 10) { setRedeemError('請輸入完整兌換碼'); return }
    if (!pwInput.trim()) { setRedeemError('請輸入店員密碼'); return }

    if (scanning || (preview && (!purchaseConfirmed || !noOtherDiscount))) return
    setRedeeming(true)
    setRedeemError(null)
    setFulfilledReward(null)

    const { data, error } = await fulfillRewardRedemptionStaff({
      redemptionCode: code,
      staffPassword: pwInput,
      confirm: Boolean(preview && purchaseConfirmed && noOtherDiscount),
    })

    if (error) {
      const msgMap: Record<string, string> = {
        invalid_password: '密碼錯誤',
        invalid_code: '兌換碼格式不正確',
        invalid_used_or_expired: '兌換碼不存在、已核銷或已過期',
        not_found: '找不到這組兌換碼，請確認後再輸入一次',
        already_fulfilled: '這組兌換碼已經核銷過，無法重複使用',
        cancelled: '這組兌換碼已取消，無法核銷',
        expired: '這組兌換碼已過期，無法核銷',
        cannot_fulfill: '這組兌換碼目前無法核銷，請聯繫門市負責人協助。',
        too_many_attempts_locked: '密碼錯太多次，請稍後再試。',
        server_configuration_error: '目前無法核銷，請聯繫門市負責人協助。',
      }
      setRedeemError(Object.hasOwn(msgMap, error.message) ? msgMap[error.message] : '核銷未完成，請確認網路後再試；若持續發生，請聯繫門市負責人。')
      setRedeeming(false)
      return
    }

    if (preview) {
      setFulfilledReward(data)
      resetPreview()
    } else {
      setPreview(data)
    }
    setRedeeming(false)
  }

  return (
    <div className="ku-passport-route-shell bg-brand-bg font-sans">
      <PageHeader />
      <main className="redeem-main">

        <div className="redeem-head">
          <p className="redeem-eyebrow">月島端驗證</p>
          <h1 className="redeem-title">兌換核銷</h1>
        </div>

        <div className="redeem-card">

          <div className="redeem-toggle">
            <button
              type="button"
              disabled={redeeming}
              onClick={() => { setScanning(false); setScanNotice(false); resetPreview(); setMode('reward'); setRedeemError(null); setRedeemSuccess(false) }}
              className={`redeem-toggle-btn${mode === 'reward' ? ' is-active' : ''}`}
              aria-pressed={mode === 'reward'}
            >
              點數兌換碼
            </button>
            <button
              type="button"
              disabled={redeeming}
              onClick={() => { setScanning(false); setScanNotice(false); resetPreview(); setMode('passport'); setRedeemError(null); setFulfilledReward(null) }}
              className={`redeem-toggle-btn${mode === 'passport' ? ' is-active' : ''}`}
              aria-pressed={mode === 'passport'}
            >
              護照布丁
            </button>
          </div>

          {mode === 'reward' && (
            <div className="redeem-checklist">
              <strong>核銷前確認</strong>
              <ul>
                <li>客人這次有消費，金額不限</li>
                <li>每筆消費用一張</li>
                <li>沒有和扭蛋獎品、優惠碼一起用</li>
              </ul>
            </div>
          )}

          <form onSubmit={mode === 'reward' ? handleRewardFulfill : handleRedeem} className="redeem-form">
            <input
              type="password"
              value={pwInput}
              disabled={redeeming}
              onChange={e => { resetPreview(); setPwInput(e.target.value); setRedeemError(null) }}
              placeholder="店員密碼"
              className="redeem-input"
              aria-label="店員密碼"
              autoComplete="current-password"
              required
            />
            {mode === 'reward' && (
              <>
                {!scanning && <button type="button" className="member-button redeem-scan-button"
                  disabled={redeeming} onClick={() => {
                    resetPreview(); setScanNotice(false); setRedeemError(null); setFulfilledReward(null); setRedemptionCode(''); setScanning(true)
                  }}>
                  <ScanLine size={21} aria-hidden="true" /> 掃描兌換券 QR Code
                </button>}
                {scanning && <RewardQrScanner onScan={handleScan} onClose={() => setScanning(false)} />}
                {scanNotice && <p role="status" className="redeem-scan-notice">已讀取 QR Code，請查詢兌換券。</p>}
              </>
            )}
            {mode === 'reward' ? (
              <div className="redeem-row">
                <div className="redeem-field">
                  <span className="redeem-field-label">CODE</span>
                  <input
                    type="text"
                    value={redemptionCode}
                    disabled={redeeming}
                    onChange={e => { setScanning(false); setScanNotice(false); resetPreview(); setRedemptionCode(e.target.value.toUpperCase()); setRedeemError(null); setFulfilledReward(null) }}
                    placeholder="AB12CD34EF56"
                    className="redeem-field-input"
                    aria-label="兌換碼 CODE"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={redeeming || scanning || Boolean(fulfilledReward) || Boolean(preview && (!purchaseConfirmed || !noOtherDiscount))}
                  className="member-button redeem-submit"
                >
                  {redeeming ? '處理中...' : preview ? '確認核銷' : '查詢兌換券'}
                </button>
              </div>
            ) : (
              <div className="redeem-row">
                <div className="redeem-field">
                  <span className="redeem-field-label">#</span>
                  <input
                    type="number"
                    value={passportNum}
                    onChange={e => { setPassportNum(e.target.value); setRedeemError(null); setRedeemSuccess(false) }}
                    placeholder="001"
                    min={1}
                    max={100}
                    className="redeem-field-input"
                    aria-label="護照編號"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={redeeming || redeemSuccess}
                  className="member-button redeem-submit"
                >
                  {redeeming ? '確認中...' : '確認兌換'}
                </button>
              </div>
            )}
            {preview && mode === 'reward' && (
              <div className="redeem-checklist" role="status">
                <strong>{preview.reward_name} · {preview.points_cost} 點</strong>
                <p>有效至 {new Date(preview.expires_at).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })}</p>
                <label><input type="checkbox" checked={purchaseConfirmed} disabled={redeeming} onChange={e => setPurchaseConfirmed(e.target.checked)} /> 已確認本筆消費且只使用一張券</label>
                <br />
                <label><input type="checkbox" checked={noOtherDiscount} disabled={redeeming} onChange={e => setNoOtherDiscount(e.target.checked)} /> 已確認無其他優惠併用</label>
              </div>
            )}
            {redeemError && <p className="redeem-error" role="alert">{redeemError}</p>}
          </form>

          {fulfilledReward && (
            <div className="redeem-result" role="status">
              <p className="redeem-result-title">✓ 核銷完成</p>
              <p className="redeem-result-body">{fulfilledReward.reward_name}</p>
              <p className="redeem-result-note">兌換碼 {fulfilledReward.redemption_code} 已核銷</p>
              <button type="button" className="member-button mt-4" onClick={() => { setScanning(false); setScanNotice(false); setFulfilledReward(null); setRedemptionCode('') }}>核銷下一張</button>
            </div>
          )}

          {redeemSuccess && (
            <div className="redeem-result" role="status">
              <p className="redeem-result-title">✓ 兌換完成</p>
              <p className="redeem-result-note">護照 #{passportNum.padStart(3, '0')} 已完成兌換</p>
            </div>
          )}

        </div>

      </main>
    </div>
  )
}
