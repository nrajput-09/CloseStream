import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../../lib/api';
import { ApiError } from '../../../lib/mock/backend';
import { realtime } from '../../../lib/realtime';
import { generateTwoFactorQrDataUrl } from '../../../lib/totp';
import { useAppStore } from '../../../store/useAppStore';
import type { UserSession } from '../../../types';

const inputCls =
  'w-full rounded-[6px] bg-base border border-white/[0.08] px-3 py-2 text-sm text-cream focus:border-amber focus:outline-none';

export function SecurityTab({ onClose }: { onClose: () => void }) {
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [deletePw, setDeletePw] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [twoFaEnabled, setTwoFaEnabled] = useState(false);
  const [recoveryRemaining, setRecoveryRemaining] = useState(0);
  const [setupData, setSetupData] = useState<{
    secret: string;
    otpauthUri: string;
    qrUrl: string;
    recoveryCodes: string[];
  } | null>(null);
  const [verifyTotpInput, setVerifyTotpInput] = useState('');
  const [savedRecoveryCodes, setSavedRecoveryCodes] = useState<string[]>([]);
  const [disablePromptOpen, setDisablePromptOpen] = useState(false);
  const [disablePassword, setDisablePassword] = useState('');
  const [disableCode, setDisableCode] = useState('');
  const [sessions, setSessions] = useState<UserSession[]>([]);

  useEffect(() => {
    api.getTwoFactorStatus().then((st) => {
      setTwoFaEnabled(st.enabled);
      setRecoveryRemaining(st.recoveryRemaining);
    }).catch(() => {});
    api.listSessions().then(setSessions).catch(() => {});
  }, []);

  const handleBegin2FA = async () => {
    try {
      const res = await api.beginTwoFactorSetup();
      const qrUrl = await generateTwoFactorQrDataUrl(res.otpauthUri);
      setSetupData({ ...res, qrUrl });
    } catch {
      pushToast({ title: 'Could not start 2FA setup', tone: 'error' });
    }
  };

  const handleEnable2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await api.enableTwoFactor(verifyTotpInput);
      setTwoFaEnabled(res.enabled);
      setSavedRecoveryCodes(res.recoveryCodes);
      setRecoveryRemaining(res.recoveryCodes.length);
      setSetupData(null);
      setVerifyTotpInput('');
      pushToast({ title: 'Two-factor authentication enabled', tone: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof ApiError ? err.message : 'Invalid verification code',
        tone: 'error',
      });
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.changePassword(currentPw, newPw);
      setCurrentPw('');
      setNewPw('');
      pushToast({ title: 'Password updated', tone: 'success' });
    } catch (err) {
      pushToast({
        title: err instanceof ApiError ? err.message : 'Password change failed',
        tone: 'error',
      });
    }
  };

  const handleDeleteAccount = async () => {
    try {
      await api.deleteAccount(deletePw);
      realtime.disconnect();
      setUser(null);
      onClose();
      navigate('/login', { replace: true });
    } catch (err) {
      pushToast({
        title: err instanceof ApiError ? err.message : 'Could not delete account',
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-cream">Two-factor authentication</p>
            <p className="text-[13px] text-secondary mt-0.5">
              {twoFaEnabled
                ? `Enabled · ${recoveryRemaining} recovery codes left`
                : 'Require a code from your authenticator app when signing in.'}
            </p>
          </div>
          {twoFaEnabled ? (
            <button
              type="button"
              onClick={() => setDisablePromptOpen((v) => !v)}
              className="px-3 py-1.5 rounded-[6px] bg-dnd/15 text-dnd text-xs font-medium cursor-pointer"
            >
              {disablePromptOpen ? 'Cancel' : 'Disable'}
            </button>
          ) : !setupData ? (
            <button
              type="button"
              onClick={() => void handleBegin2FA()}
              className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer"
            >
              Enable 2FA
            </button>
          ) : null}
        </div>

        {twoFaEnabled && disablePromptOpen && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api.disableTwoFactor({
                  password: disablePassword || undefined,
                  code: disableCode.trim() || undefined,
                });
                setTwoFaEnabled(false);
                setSavedRecoveryCodes([]);
                setDisablePassword('');
                setDisableCode('');
                setDisablePromptOpen(false);
                pushToast({ title: '2FA disabled', tone: 'info' });
              } catch (err) {
                pushToast({
                  title: err instanceof ApiError ? err.message : 'Could not disable 2FA',
                  tone: 'error',
                });
              }
            }}
            className="pt-3 border-t border-white/[0.07] flex flex-col gap-2.5"
          >
            <p className="text-xs text-secondary">
              Confirm with your current password or a 6-digit authenticator / recovery code.
            </p>
            <div className="grid sm:grid-cols-2 gap-2">
              <input
                type="password"
                value={disablePassword}
                onChange={(e) => setDisablePassword(e.target.value)}
                placeholder="Current password"
                className={inputCls}
              />
              <input
                type="text"
                value={disableCode}
                onChange={(e) => setDisableCode(e.target.value)}
                placeholder="Or 2FA / recovery code"
                className={`${inputCls} font-mono`}
              />
            </div>
            <button
              type="submit"
              disabled={!disablePassword && !disableCode.trim()}
              className="self-end px-3.5 py-1.5 rounded-[6px] bg-dnd text-cream text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Confirm disable
            </button>
          </form>
        )}

        {setupData && (
          <form onSubmit={handleEnable2FA} className="pt-3 border-t border-white/[0.07] flex flex-col gap-3">
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <img
                src={setupData.qrUrl}
                alt="TOTP QR Code"
                className="w-32 h-32 rounded-[6px] border border-white/10 bg-cream p-1"
              />
              <div className="flex-1 flex flex-col gap-2 text-xs">
                <p className="text-secondary">
                  Scan this code with your authenticator app, or enter the key manually:
                </p>
                <code className="px-2.5 py-1.5 rounded-[6px] bg-base text-amber font-mono break-all">
                  {setupData.secret}
                </code>
                <div className="flex gap-2 mt-1">
                  <input
                    type="text"
                    value={verifyTotpInput}
                    onChange={(e) => setVerifyTotpInput(e.target.value)}
                    placeholder="6-digit code"
                    className={`${inputCls} font-mono`}
                  />
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-full bg-amber text-base text-xs font-semibold cursor-pointer shrink-0"
                  >
                    Confirm
                  </button>
                </div>
              </div>
            </div>
          </form>
        )}

        {savedRecoveryCodes.length > 0 && (
          <div className="rounded-[6px] bg-base border border-white/[0.08] p-3">
            <p className="text-xs font-medium text-amber mb-2">Save these recovery codes:</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 font-mono text-xs text-cream">
              {savedRecoveryCodes.map((c) => (
                <span key={c} className="px-2 py-1 rounded-[6px] bg-raised text-center">
                  {c}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="rounded-[12px] bg-raised border border-white/[0.07] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium text-cream">Active sessions ({sessions.length})</p>
          {sessions.length > 1 && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await api.revokeAllOtherSessions();
                  setSessions(await api.listSessions());
                  pushToast({ title: 'Revoked other sessions', tone: 'info' });
                } catch (err) {
                  pushToast({
                    title: err instanceof ApiError ? err.message : 'Could not revoke sessions',
                    tone: 'error',
                  });
                }
              }}
              className="text-xs text-coral hover:underline cursor-pointer"
            >
              Revoke others
            </button>
          )}
        </div>
        <div className="flex flex-col gap-2">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="rounded-[6px] bg-base border border-white/[0.06] px-3 py-2.5 flex items-center justify-between text-xs"
            >
              <div>
                <p className="text-cream font-medium">
                  {s.device} · {s.browser}
                  {s.current && <span className="ml-2 text-online">Current</span>}
                </p>
                <p className="text-muted mt-0.5">
                  {s.location} · <span className="font-mono">{new Date(s.lastSeenAt).toLocaleString()}</span>
                </p>
              </div>
              {!s.current && (
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await api.revokeSession(s.id);
                      setSessions((prev) => prev.filter((x) => x.id !== s.id));
                    } catch (err) {
                      pushToast({
                        title: err instanceof ApiError ? err.message : 'Could not revoke session',
                        tone: 'error',
                      });
                    }
                  }}
                  className="text-xs text-dnd hover:underline cursor-pointer"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleChangePassword} className="pt-4 border-t border-white/[0.07] flex flex-col gap-3">
        <p className="text-sm font-medium text-cream">Change password</p>
        <div className="grid sm:grid-cols-2 gap-3">
          <input
            type="password"
            value={currentPw}
            onChange={(e) => setCurrentPw(e.target.value)}
            placeholder="Current password"
            className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream focus:border-amber focus:outline-none"
          />
          <input
            type="password"
            value={newPw}
            onChange={(e) => setNewPw(e.target.value)}
            placeholder="New password (8+ chars)"
            className="rounded-[6px] bg-raised border border-white/[0.08] px-3 py-2 text-sm text-cream focus:border-amber focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="self-end px-4 py-1.5 rounded-[6px] bg-raised hover:bg-high text-xs font-medium text-cream cursor-pointer"
        >
          Update password
        </button>
      </form>

      <div className="pt-4 border-t border-white/[0.07]">
        {!confirmDelete ? (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="text-xs font-medium text-dnd hover:underline cursor-pointer"
          >
            Delete account
          </button>
        ) : (
          <div className="rounded-[12px] bg-dnd/10 border border-dnd/30 p-4 flex flex-col gap-3">
            <p className="text-xs text-cream">Enter your password to permanently delete this account:</p>
            <div className="flex gap-2">
              <input
                type="password"
                value={deletePw}
                onChange={(e) => setDeletePw(e.target.value)}
                placeholder="Password"
                className={inputCls}
              />
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                className="px-4 py-2 rounded-[6px] bg-dnd text-cream text-xs font-medium cursor-pointer shrink-0"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
