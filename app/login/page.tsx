'use client';

import { FormEvent, Suspense, useEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  RefreshCw,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { BrandLogo } from '@/components/BrandLogo';
import { STORAGE_KEYS, getStoredItem, setStoredItem } from '@/lib/storage';

function sanitizeNextPath(raw: string | null): string {
  if (!raw) return '/';
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/login')) {
    return raw;
  }
  return '/';
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  const [step, setStep] = useState<'credentials' | 'otp'>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [maskedEmail, setMaskedEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [expiresInSec, setExpiresInSec] = useState(600);

  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isDark, setIsDark] = useState(false);

  const otpInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const resolveDark = () => {
      const stored = getStoredItem<'dark' | 'light' | null>(STORAGE_KEYS.THEME, null);
      if (stored === 'dark') return true;
      if (stored === 'light') return false;
      return (
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches
      );
    };

    const syncTheme = () => {
      const nextDark = resolveDark();
      setIsDark(nextDark);
      document.documentElement.classList.toggle('dark', nextDark);
    };

    const rafId = window.requestAnimationFrame(syncTheme);
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-color-scheme: dark)')
        : null;
    const handleSystemChange = () => {
      const stored = getStoredItem<'dark' | 'light' | null>(STORAGE_KEYS.THEME, null);
      if (!stored) syncTheme();
    };
    mq?.addEventListener?.('change', handleSystemChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      mq?.removeEventListener?.('change', handleSystemChange);
    };
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      document.documentElement.classList.toggle('dark', next);
      setStoredItem(STORAGE_KEYS.THEME, next ? 'dark' : 'light');
      return next;
    });
  };

  useEffect(() => {
    if (step !== 'otp') return;
    otpInputRef.current?.focus();
  }, [step]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  useEffect(() => {
    if (step !== 'otp' || expiresInSec <= 0) return;
    const timer = setInterval(() => {
      setExpiresInSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [step, expiresInSec]);

  const handleCredentialsSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg('Informe seu e-mail corporativo e sua senha.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Não foi possível validar suas credenciais.');
        return;
      }

      setMaskedEmail(data.maskedEmail || cleanEmail);
      setExpiresInSec(Number(data.expiresInSeconds) || 600);
      setResendCooldown(60);
      setOtpCode('');
      setInfoMsg(data.message || 'Código enviado para o seu e-mail cadastrado.');
      setStep('otp');
    } catch {
      setErrorMsg('Erro de comunicação com o servidor de autenticação.');
    } finally {
      setLoading(false);
    }
  };

  const handleOtpSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;

    const digits = otpCode.replace(/\D/g, '');
    if (digits.length !== 6) {
      setErrorMsg('Digite os 6 dígitos do código enviado para o seu e-mail.');
      otpInputRef.current?.focus();
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: digits }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Código de verificação inválido.');
        if (res.status === 429) {
          setStep('credentials');
          setOtpCode('');
        }
        return;
      }

      router.replace(nextPath);
      router.refresh();
    } catch {
      setErrorMsg('Erro de conexão ao validar o código de verificação.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendCode = async () => {
    if (resending || resendCooldown > 0) return;
    setResending(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data?.success) {
        setErrorMsg(data?.error || 'Não foi possível reenviar o código.');
        if (res.status === 401) {
          setStep('credentials');
        }
        return;
      }

      setResendCooldown(60);
      setExpiresInSec(Number(data.expiresInSeconds) || 600);
      setOtpCode('');
      setInfoMsg('Novo código de 6 dígitos enviado para o seu e-mail.');
      otpInputRef.current?.focus();
    } catch {
      setErrorMsg('Erro de comunicação ao solicitar novo código.');
    } finally {
      setResending(false);
    }
  };

  const formatCountdown = (seconds: number) => {
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="relative min-h-screen bg-[#f4f6f5] dark:bg-[#0b0e0d] text-[#111614] dark:text-[#f1f5f3] flex flex-col items-center justify-center px-4 py-10 transition-colors duration-200">
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
        title={isDark ? 'Modo claro' : 'Modo escuro'}
        className="fixed top-4 right-4 inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#d0d7d3] dark:border-[#2a332f] bg-white dark:bg-[#141a17] hover:bg-[#f5f8f6] dark:hover:bg-[#1c2420] text-[#56615b] dark:text-[#a8b5ae] hover:text-[#111614] dark:hover:text-[#f1f5f3] transition-colors cursor-pointer"
      >
        {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>

      <div className="w-full max-w-[440px]">
        <div className="flex flex-col items-center text-center mb-6">
          <BrandLogo className="h-[28px] w-auto mb-3" />
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#e8f5ee] dark:bg-[#152d21] text-[11.5px] font-medium text-[#167a45] dark:text-[#22a861]">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Acesso Restrito · Verificação em 2 Etapas</span>
          </div>
        </div>

        <div className="bg-white dark:bg-[#121715] border border-[#e3e8e5] dark:border-[#1f2623] rounded-2xl p-6 sm:p-7 shadow-sm">
          {/* Step Indicator */}
          <div className="flex items-center gap-2 mb-5">
            <div
              className={`flex-1 h-1.5 rounded-full transition-colors ${
                step === 'credentials'
                  ? 'bg-[#167a45] dark:bg-[#22a861]'
                  : 'bg-[#167a45]/40 dark:bg-[#22a861]/40'
              }`}
            />
            <div
              className={`flex-1 h-1.5 rounded-full transition-colors ${
                step === 'otp'
                  ? 'bg-[#167a45] dark:bg-[#22a861]'
                  : 'bg-[#e3e8e5] dark:bg-[#1f2623]'
              }`}
            />
          </div>

          {step === 'credentials' ? (
            <form onSubmit={handleCredentialsSubmit} className="space-y-4">
              <div>
                <h1 className="font-[family-name:var(--font-display)] text-[20px] font-semibold tracking-[-0.015em]">
                  Entrar no painel contratual
                </h1>
                <p className="mt-1 text-[13px] text-[#56615b] dark:text-[#93a098]">
                  Informe suas credenciais corporativas. Em seguida, enviaremos um código numérico para o seu e-mail cadastrado.
                </p>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-[#fff5f5] dark:bg-[#2a1617] border border-[#f5c2c4] dark:border-[#5c2629] text-[12.5px] text-[#b42318] dark:text-[#fca5a5]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="login-email"
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd]"
                >
                  E-mail corporativo
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#7c8882] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nome@empresa.com.br"
                    className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13.5px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45] focus:border-transparent"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-[12.5px] font-medium text-[#3b4540] dark:text-[#b7c4bd]"
                >
                  Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#7c8882] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full h-10 pl-9 pr-10 rounded-lg border border-[#cbd3ce] dark:border-[#2a332f] bg-white dark:bg-[#0f1412] text-[13.5px] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#848f89] focus:outline-2 focus:outline-[#167a45] focus:border-transparent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#68736d] hover:text-[#111614] dark:hover:text-[#f1f5f3] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-10 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Validando e enviando código...</span>
                  </>
                ) : (
                  <>
                    <KeyRound className="w-4 h-4" />
                    <span>Continuar e enviar código por e-mail</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleOtpSubmit} className="space-y-4">
              <div>
                <h1 className="font-[family-name:var(--font-display)] text-[20px] font-semibold tracking-[-0.015em]">
                  Confirme o código de acesso
                </h1>
                <p className="mt-1 text-[13px] text-[#56615b] dark:text-[#93a098]">
                  Enviamos um código numérico de 6 dígitos para{' '}
                  <strong className="font-mono text-[#111614] dark:text-[#f1f5f3]">
                    {maskedEmail}
                  </strong>
                  .
                </p>
              </div>

              {infoMsg && (
                <div className="flex items-start gap-2 p-3 rounded-xl bg-[#f4fbf7] dark:bg-[#122119] border border-[#b9dfc9] dark:border-[#1e4630] text-[12.5px] text-[#167a45] dark:text-[#6ee7b7]">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{infoMsg}</span>
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 p-3 rounded-xl bg-[#fff5f5] dark:bg-[#2a1617] border border-[#f5c2c4] dark:border-[#5c2629] text-[12.5px] text-[#b42318] dark:text-[#fca5a5]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <label
                    htmlFor="otp-code"
                    className="font-medium text-[#3b4540] dark:text-[#b7c4bd]"
                  >
                    Código de 6 dígitos
                  </label>
                  <span className="font-mono text-[#68736d] dark:text-[#89968f] tabular-nums-strict">
                    {expiresInSec > 0 ? `Expira em ${formatCountdown(expiresInSec)}` : 'Expirado'}
                  </span>
                </div>
                <input
                  ref={otpInputRef}
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full h-12 px-4 rounded-xl border border-[#cbd3ce] dark:border-[#2a332f] bg-[#f8faf9] dark:bg-[#0f1412] text-center font-mono text-[24px] font-semibold tracking-[0.35em] text-[#111614] dark:text-[#f1f5f3] placeholder:text-[#b4beb8] focus:outline-2 focus:outline-[#167a45] focus:border-transparent tabular-nums-strict"
                />
              </div>

              <button
                type="submit"
                disabled={loading || otpCode.length !== 6}
                className="w-full h-10 rounded-lg bg-[#167a45] hover:bg-[#13683b] dark:bg-[#1f9656] dark:hover:bg-[#22a861] text-white text-[13.5px] font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-55"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Conferindo código...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Validar código e entrar</span>
                  </>
                )}
              </button>

              <div className="pt-2 flex items-center justify-between gap-2 text-[12.5px] border-t border-[#eaeeec] dark:border-[#1f2623]">
                <button
                  type="button"
                  onClick={() => {
                    setStep('credentials');
                    setOtpCode('');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="inline-flex items-center gap-1 text-[#56615b] dark:text-[#93a098] hover:text-[#111614] dark:hover:text-[#f1f5f3] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Voltar</span>
                </button>

                <button
                  type="button"
                  disabled={resending || resendCooldown > 0}
                  onClick={() => void handleResendCode()}
                  className="inline-flex items-center gap-1.5 font-medium text-[#167a45] dark:text-[#22a861] hover:underline cursor-pointer disabled:opacity-50 disabled:no-underline"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
                  <span>
                    {resendCooldown > 0
                      ? `Reenviar em ${resendCooldown}s`
                      : resending
                        ? 'Enviando...'
                        : 'Reenviar código'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="mt-5 text-center text-[11.5px] text-[#68736d] dark:text-[#78857e] leading-relaxed">
          Ambiente confidencial de gestão de tarifas e contratos. Cadastro público desabilitado — acessos liberados apenas por convite do Administrador e registrados em trilha de auditoria.
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f4f6f5] dark:bg-[#0b0e0d] flex items-center justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#167a45]" />
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
