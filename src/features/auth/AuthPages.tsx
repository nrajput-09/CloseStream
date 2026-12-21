import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff } from 'lucide-react';
import BuiltinAvatarPicker from '../../components/BuiltinAvatarPicker';
import { CloseStreamLogo } from '../../components/ui/Primitives';
import { api, isMockMode } from '../../lib/api';
import { getDefaultBuiltinAvatar } from '../../lib/builtinAvatars';
import { ApiError } from '../../lib/mock/backend';
import { realtime } from '../../lib/realtime';
import { useAppStore } from '../../store/useAppStore';
import { ProductPreview } from './ProductPreview';

const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

const registerSchema = z
  .object({
    displayName: z.string().trim().min(2, 'Display name must be at least 2 characters').max(40),
    username: z
      .string()
      .trim()
      .min(2, 'Username must be at least 2 characters')
      .max(24)
      .regex(/^[a-zA-Z0-9._-]+$/, 'Letters, numbers, dots, underscores, or hyphens only'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

const forgotSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
});

const resetSchema = z
  .object({
    token: z.string().trim().min(4, 'Enter your reset token'),
    newPassword: z.string().min(8, 'Password must be at least 8 characters'),
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    path: ['confirmPassword'],
    message: 'Passwords do not match',
  });

type LoginValues = z.infer<typeof loginSchema>;
type RegisterValues = z.infer<typeof registerSchema>;
type ForgotValues = z.infer<typeof forgotSchema>;
type ResetValues = z.infer<typeof resetSchema>;

function passwordScore(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score += 1;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score += 1;
  if (/\d/.test(pw)) score += 1;
  if (/[^A-Za-z0-9]/.test(pw)) score += 1;
  const labels = ['Too short', 'Weak', 'Fair', 'Strong', 'Very strong'];
  return { score, label: labels[score] };
}

function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen bg-base text-cream cinema-vignette flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md mb-6 flex items-center justify-between">
        <Link to="/" className="hover:opacity-90 transition-opacity">
          <CloseStreamLogo size="sm" />
        </Link>
        <Link to="/" className="text-[13px] font-medium text-secondary hover:text-cream">
          Back home
        </Link>
      </div>

      <div className="w-full max-w-md rounded-[16px] surface-glass border border-white/[0.1] p-6 sm:p-8 shadow-[0_24px_70px_-24px_rgba(0,0,0,0.75)]">
        <h1 className="font-display text-2xl font-bold tracking-[-0.025em] text-cream">{title}</h1>
        <p className="text-sm text-secondary mt-1.5 mb-6">{subtitle}</p>
        {children}
      </div>
    </div>
  );
}

const inputCls =
  'w-full rounded-[9px] bg-raised/90 border border-white/[0.1] px-3.5 py-2.5 text-sm text-cream placeholder:text-muted focus:border-cobalt focus:ring-2 focus:ring-cobalt/25 focus:outline-none transition-all';

export function LoginPage() {
  const user = useAppStore((s) => s.user);
  const authChecked = useAppStore((s) => s.authChecked);
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();
  const [showPw, setShowPw] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [pending2FAUserId, setPending2FAUserId] = useState<string | null>(null);
  const [pending2FAToken, setPending2FAToken] = useState<string | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [verifying2FA, setVerifying2FA] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: isMockMode ? 'aarav@closestream.app' : '', password: '' },
  });

  if (authChecked && user) {
    return <Navigate to="/app" replace />;
  }

  const onSubmit = async (values: LoginValues) => {
    setServerError(null);
    try {
      const res = await api.login(values);
      if (res.requires2FA && res.pending2FAUserId) {
        setPending2FAUserId(res.pending2FAUserId);
        setPending2FAToken(res.pendingToken ?? null);
        return;
      }
      setUser(res.user);
      realtime.connect(res.accessToken);
      pushToast({ title: `Welcome back, ${res.user.displayName}`, tone: 'success' });
      navigate('/app', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Sign in failed');
    }
  };

  const handleVerify2FA = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pending2FAUserId || !totpCode.trim()) return;
    setServerError(null);
    setVerifying2FA(true);
    try {
      const res = await api.verifyLoginTwoFactor(
        pending2FAUserId,
        totpCode.trim(),
        pending2FAToken ?? undefined
      );
      setUser(res.user);
      realtime.connect(res.accessToken);
      pushToast({ title: `Welcome back, ${res.user.displayName}`, tone: 'success' });
      navigate('/app', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Invalid 2FA or recovery code');
    } finally {
      setVerifying2FA(false);
    }
  };

  const quickDemoLogin = async (email: string) => {
    if (!isMockMode) return;
    setValue('email', email);
    setValue('password', 'CinemaLounge!26');
    await onSubmit({ email, password: 'CinemaLounge!26' });
  };

  if (pending2FAUserId) {
    return (
      <AuthShell
        title="Two-factor check"
        subtitle="Enter the 6-digit code from your authenticator app or a recovery code."
      >
        <form onSubmit={handleVerify2FA} className="flex flex-col gap-4">
          {serverError && (
            <div
              role="alert"
              className="rounded-[6px] bg-dnd/15 border border-dnd/40 px-3 py-2 text-xs text-cream"
            >
              {serverError}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="login-2fa">
              Verification code
            </label>
            <input
              id="login-2fa"
              type="text"
              autoFocus
              value={totpCode}
              onChange={(e) => setTotpCode(e.target.value)}
              placeholder="123456 or ABCD-1234"
              className={`${inputCls} font-mono tracking-wider`}
            />
          </div>
          <button
            type="submit"
            disabled={verifying2FA}
            className="w-full py-2.5 min-h-[42px] rounded-full bg-amber hover:bg-amber/90 text-base font-semibold text-sm cursor-pointer disabled:opacity-60 transition-colors"
          >
            {verifying2FA ? 'Verifying...' : 'Verify and sign in'}
          </button>
          <button
            type="button"
            onClick={() => {
              setPending2FAUserId(null);
              setPending2FAToken(null);
              setTotpCode('');
              setServerError(null);
            }}
            className="text-xs text-muted hover:text-cream cursor-pointer"
          >
            Back to sign in
          </button>
        </form>
      </AuthShell>
    );
  }

  return (
    <div className="min-h-screen bg-base text-cream cinema-vignette grid lg:grid-cols-12">
      <div className="lg:col-span-5 flex flex-col justify-center px-6 sm:px-10 lg:px-14 py-12">
        <div className="w-full max-w-sm mx-auto">
          <div className="mb-10 flex items-center justify-between">
            <Link to="/" className="hover:opacity-90 transition-opacity">
              <CloseStreamLogo size="sm" />
            </Link>
            <Link to="/" className="text-[13px] font-medium text-secondary hover:text-cream">
              Back home
            </Link>
          </div>

          <h1 className="text-2xl font-semibold text-cream">Sign in</h1>
          <p className="text-sm text-secondary mt-1.5 mb-7">Pick up where you left off.</p>

          <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
            {serverError && (
              <div
                role="alert"
                className="rounded-[6px] bg-dnd/15 border border-dnd/40 px-3 py-2 text-xs text-cream"
              >
                {serverError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="login-email">
                Email
              </label>
              <input
                id="login-email"
                type="email"
                autoComplete="email"
                {...register('email')}
                className={inputCls}
                placeholder="you@example.com"
              />
              {errors.email && <p className="text-xs text-dnd mt-1">{errors.email.message}</p>}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-secondary" htmlFor="login-password">
                  Password
                </label>
                <Link to="/forgot-password" className="text-xs text-amber hover:underline">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  {...register('password')}
                  className={`${inputCls} pr-10`}
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted hover:text-cream p-1 cursor-pointer"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {errors.password && <p className="text-xs text-dnd mt-1">{errors.password.message}</p>}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="mt-1 w-full py-2.5 min-h-[42px] rounded-full bg-amber hover:bg-amber/90 text-base font-semibold text-sm disabled:opacity-60 transition-colors cursor-pointer"
            >
              {isSubmitting ? 'Signing in...' : 'Sign in'}
            </button>
          </form>

          {isMockMode && (
            <div className="mt-6 pt-5 border-t border-white/[0.07] flex flex-col gap-2">
              <button
                type="button"
                onClick={() => void quickDemoLogin('aarav@closestream.app')}
                className="w-full py-2.5 min-h-[42px] rounded-full bg-raised hover:bg-high border border-white/[0.08] text-cream font-medium text-sm transition-colors cursor-pointer"
              >
                Try the demo
              </button>
              <p className="text-xs text-muted text-center">
                Opens a local preview account in your browser.
              </p>
            </div>
          )}

          <p className="mt-7 text-center text-[13px] text-secondary">
            Need an account?{' '}
            <Link to="/register" className="text-amber font-medium hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>

      <div className="hidden lg:flex lg:col-span-7 items-center justify-center bg-panel/45 border-l border-white/[0.06] p-10 xl:p-14">
        <div className="w-full max-w-3xl">
          <ProductPreview compact />
        </div>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const user = useAppStore((s) => s.user);
  const authChecked = useAppStore((s) => s.authChecked);
  const setUser = useAppStore((s) => s.setUser);
  const pushToast = useAppStore((s) => s.pushToast);
  const navigate = useNavigate();
  const [serverError, setServerError] = useState<string | null>(null);
  const [selectedAvatarUrl, setSelectedAvatarUrl] = useState<string>(() => getDefaultBuiltinAvatar());

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
  });

  const pw = watch('password') || '';
  const strength = passwordScore(pw);

  if (authChecked && user) {
    return <Navigate to="/app" replace />;
  }

  const onSubmit = async (values: RegisterValues) => {
    setServerError(null);
    try {
      const res = await api.register({
        displayName: values.displayName,
        username: values.username,
        email: values.email,
        password: values.password,
        avatarUrl: selectedAvatarUrl,
      });
      setUser(res.user);
      realtime.connect(res.accessToken);
      pushToast({ title: 'Account created', tone: 'success' });
      navigate('/app', { replace: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed');
    }
  };

  return (
    <AuthShell
      title="Create an account"
      subtitle={
        isMockMode
          ? 'Stored locally in this demo so you can try everything right away.'
          : 'Create your private account to join servers and watch parties.'
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {serverError && (
          <div
            role="alert"
            className="rounded-[6px] bg-dnd/15 border border-dnd/40 px-3 py-2 text-xs text-cream"
          >
            {serverError}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reg-display">
              Display name
            </label>
            <input
              id="reg-display"
              type="text"
              {...register('displayName')}
              className={inputCls}
              placeholder="Samira Patel"
            />
            {errors.displayName && (
              <p className="text-xs text-dnd mt-1">{errors.displayName.message}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reg-user">
              Username
            </label>
            <input
              id="reg-user"
              type="text"
              {...register('username')}
              className={inputCls}
              placeholder="samira"
            />
            {errors.username && <p className="text-xs text-dnd mt-1">{errors.username.message}</p>}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reg-email">
            Email
          </label>
          <input
            id="reg-email"
            type="email"
            autoComplete="email"
            {...register('email')}
            className={inputCls}
            placeholder="samira@example.com"
          />
          {errors.email && <p className="text-xs text-dnd mt-1">{errors.email.message}</p>}
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reg-pass">
            Password
          </label>
          <input
            id="reg-pass"
            type="password"
            autoComplete="new-password"
            {...register('password')}
            className={inputCls}
            placeholder="At least 8 characters"
          />
          <div className="mt-2 flex items-center gap-2">
            <div className="flex-1 grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((bar) => (
                <div
                  key={bar}
                  className={`h-1 rounded-full transition-colors ${
                    strength.score >= bar
                      ? strength.score >= 3
                        ? 'bg-online'
                        : strength.score === 2
                          ? 'bg-amber'
                          : 'bg-coral'
                      : 'bg-raised'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs text-secondary shrink-0">{strength.label}</span>
          </div>
          {errors.password && <p className="text-xs text-dnd mt-1">{errors.password.message}</p>}
        </div>

        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reg-confirm">
            Confirm password
          </label>
          <input
            id="reg-confirm"
            type="password"
            autoComplete="new-password"
            {...register('confirmPassword')}
            className={inputCls}
            placeholder="Repeat password"
          />
          {errors.confirmPassword && (
            <p className="text-xs text-dnd mt-1">{errors.confirmPassword.message}</p>
          )}
        </div>

        <BuiltinAvatarPicker
          compact
          selectedUrl={selectedAvatarUrl}
          onSelect={(av) => setSelectedAvatarUrl(av.url)}
        />

        <button
          type="submit"
          disabled={isSubmitting}
          className="mt-1 w-full py-2.5 min-h-[42px] rounded-full bg-amber hover:bg-amber/90 text-base font-semibold text-sm disabled:opacity-60 transition-colors cursor-pointer"
        >
          {isSubmitting ? 'Creating...' : 'Create account'}
        </button>
      </form>

      <p className="mt-6 text-center text-[13px] text-secondary">
        Already have an account?{' '}
        <Link to="/login" className="text-amber font-medium hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  const [previewToken, setPreviewToken] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({
    resolver: zodResolver(forgotSchema),
  });

  const onSubmit = async (values: ForgotValues) => {
    setErrorMsg(null);
    setMessage(null);
    try {
      const res = await api.forgotPassword(values.email);
      setMessage(res.detail);
      setPreviewToken(res.previewToken || null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Could not request password reset');
    }
  };

  return (
    <AuthShell
      title="Reset password"
      subtitle={
        isMockMode
          ? 'Enter your email to generate a reset token (demo preview shows it below).'
          : 'Enter your email and we will send password reset instructions.'
      }
    >
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {errorMsg && (
          <div
            role="alert"
            className="rounded-[6px] bg-dnd/15 border border-dnd/40 px-3 py-2 text-xs text-cream"
          >
            {errorMsg}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="forgot-email">
            Email
          </label>
          <input
            id="forgot-email"
            type="email"
            {...register('email')}
            className={inputCls}
            placeholder="you@example.com"
          />
          {errors.email && <p className="text-xs text-dnd mt-1">{errors.email.message}</p>}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-2.5 min-h-[42px] rounded-full bg-amber hover:bg-amber/90 text-base font-semibold text-sm cursor-pointer transition-colors"
        >
          {isSubmitting ? 'Sending...' : 'Send reset link'}
        </button>
      </form>

      {message && (
        <div className="mt-5 rounded-[6px] bg-raised border border-white/[0.08] p-3.5 text-xs text-secondary flex flex-col gap-2">
          <p className="text-cream font-medium">{message}</p>
          {previewToken && (
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="font-mono text-amber">{previewToken}</span>
              <Link
                to={`/reset-password?token=${encodeURIComponent(previewToken)}`}
                className="text-amber font-medium hover:underline"
              >
                Continue
              </Link>
            </div>
          )}
        </div>
      )}

      <p className="mt-6 text-center text-[13px] text-secondary">
        Remembered it?{' '}
        <Link to="/login" className="text-amber font-medium hover:underline">
          Back to sign in
        </Link>
      </p>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const pushToast = useAppStore((s) => s.pushToast);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({
    resolver: zodResolver(resetSchema),
    defaultValues: { token: params.get('token') || '' },
  });

  const onSubmit = async (values: ResetValues) => {
    setErrorMsg(null);
    try {
      await api.resetPassword(values.token, values.newPassword);
      pushToast({ title: 'Password updated', description: 'You can sign in now.', tone: 'success' });
      navigate('/login', { replace: true });
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'Reset failed');
    }
  };

  return (
    <AuthShell title="Choose a new password" subtitle="Paste your reset token and set a new password.">
      <form onSubmit={handleSubmit(onSubmit)} className="flex flex-col gap-4" noValidate>
        {errorMsg && (
          <div role="alert" className="rounded-[6px] bg-dnd/15 border border-dnd/40 p-3 text-xs text-cream">
            {errorMsg}
          </div>
        )}
        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reset-token">
            Reset token
          </label>
          <input
            id="reset-token"
            type="text"
            {...register('token')}
            className={`${inputCls} font-mono`}
          />
          {errors.token && <p className="text-xs text-dnd mt-1">{errors.token.message}</p>}
        </div>
        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reset-pw">
            New password
          </label>
          <input
            id="reset-pw"
            type="password"
            {...register('newPassword')}
            className={inputCls}
          />
          {errors.newPassword && <p className="text-xs text-dnd mt-1">{errors.newPassword.message}</p>}
        </div>
        <div>
          <label className="block text-xs font-medium text-secondary mb-1.5" htmlFor="reset-pw2">
            Confirm password
          </label>
          <input
            id="reset-pw2"
            type="password"
            {...register('confirmPassword')}
            className={inputCls}
          />
          {errors.confirmPassword && (
            <p className="text-xs text-dnd mt-1">{errors.confirmPassword.message}</p>
          )}
        </div>
        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full py-2.5 min-h-[42px] rounded-full bg-amber hover:bg-amber/90 text-base font-semibold text-sm cursor-pointer transition-colors"
        >
          {isSubmitting ? 'Updating...' : 'Update password'}
        </button>
      </form>
    </AuthShell>
  );
}
