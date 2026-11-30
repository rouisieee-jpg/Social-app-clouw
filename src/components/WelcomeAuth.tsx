import React, { useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { motion, AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Camera,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Mail,
  Shield,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { apiFetch, isNativeAndroid, persistSessionToken, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { auth, googleAuthProvider } from '../lib/firebase';
import { SelfUser } from '../types/clouw';
import { ClouwLogo, PWAInstallButton } from './BrandMark';

type AuthScreen = 'welcome' | 'login' | 'register' | 'request_invite' | 'forgot_password' | 'claim_owner' | 'google_complete';

export const WelcomeAuth: React.FC<{
  ownerClaimAvailable: boolean;
  allowPublicInviteRequests: boolean;
  initialInviteCode?: string;
  onAuthenticated: (user: SelfUser, token?: string) => void;
}> = ({ ownerClaimAvailable, allowPublicInviteRequests, initialInviteCode, onAuthenticated }) => {
  const [screen, setScreen] = useState<AuthScreen>(initialInviteCode ? 'register' : 'welcome');
  const [rulesText, setRulesText] = useState('');
  const [showRulesModal, setShowRulesModal] = useState(false);

  // Login state
  const [loginId, setLoginId] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [showLoginPass, setShowLoginPass] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  // Register state
  const [regUsername, setRegUsername] = useState('');
  const [regAlias, setRegAlias] = useState('');
  const [regDob, setRegDob] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regConfirmPass, setRegConfirmPass] = useState('');
  const [showRegPass, setShowRegPass] = useState(false);
  const [regAvatarUrl, setRegAvatarUrl] = useState('');
  const [regInviteCode, setRegInviteCode] = useState(initialInviteCode || '');
  const [regAcceptedRules, setRegAcceptedRules] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Google completion state
  const [googleIdToken, setGoogleIdToken] = useState('');

  // Invite request state
  const [reqEmail, setReqEmail] = useState('');
  const [reqUsername, setReqUsername] = useState('');
  const [reqMessage, setReqMessage] = useState('');

  // Password reset state
  const [resetEmail, setResetEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPass, setResetNewPass] = useState('');
  const [resetConfirmPass, setResetConfirmPass] = useState('');
  const [resetStep, setResetStep] = useState<'email' | 'code'>('email');

  // Owner claim state
  const [ownerUsername, setOwnerUsername] = useState('renata');
  const [ownerAlias, setOwnerAlias] = useState('Renata');
  const [ownerPass, setOwnerPass] = useState('');
  const [ownerDob, setOwnerDob] = useState('2000-11-02');
  const [ownerPasscode, setOwnerPasscode] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    apiFetch<{ rules: string }>('/api/rules')
      .then((res) => setRulesText(res.rules))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (initialInviteCode) {
      setRegInviteCode(initialInviteCode);
      setScreen('register');
    }
  }, [initialInviteCode]);

  const clearFeedback = () => {
    setError('');
    setSuccessMsg('');
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingAvatar(true);
    setError('');
    try {
      const res = await uploadMediaFile(file, true);
      setRegAvatarUrl(res.url);
    } catch (err: any) {
      setError(err.message || 'No se pudo subir la foto.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SelfUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginId, password: loginPass, remember: rememberMe }),
      });
      await persistSessionToken(res.token, rememberMe);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err.message || 'Error al iniciar sesión.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    clearFeedback();
    setLoading(true);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await result.user.getIdToken();
      const res = await apiFetch<any>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({ idToken }),
      });
      if (res.needsInviteRegistration) {
        setGoogleIdToken(idToken);
        setRegEmail(res.email || '');
        setRegAlias(res.suggestedAlias || '');
        setRegAvatarUrl(res.suggestedAvatar || '');
        setScreen('google_complete');
      } else {
        await persistSessionToken(res.token, true);
        onAuthenticated(res.user, res.token);
      }
    } catch (err: any) {
      const code = String(err?.code || '');
      if (
        isNativeAndroid() &&
        (code.includes('popup') || code.includes('unauthorized-domain') || code.includes('operation-not-supported'))
      ) {
        setError(
          'El inicio con ventana emergente de Google puede requerir configuración nativa adicional en APK. Usa tu correo o @usuario y contraseña para entrar.'
        );
      } else {
        setError(err.message || 'No se pudo completar el inicio con Google.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SelfUser }>('/api/auth/google', {
        method: 'POST',
        body: JSON.stringify({
          idToken: googleIdToken,
          inviteCode: regInviteCode,
          username: regUsername,
          alias: regAlias,
          dob: regDob,
          acceptedRules: regAcceptedRules,
        }),
      });
      await persistSessionToken(res.token, true);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err.message || 'No se pudo completar el registro.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SelfUser }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          username: regUsername,
          alias: regAlias,
          dob: regDob,
          email: regEmail,
          password: regPass,
          confirmPassword: regConfirmPass,
          avatarUrl: regAvatarUrl,
          inviteCode: regInviteCode,
          acceptedRules: regAcceptedRules,
        }),
      });
      await persistSessionToken(res.token, true);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err.message || 'No se pudo crear la cuenta.');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/invites/request', {
        method: 'POST',
        body: JSON.stringify({
          email: reqEmail,
          desiredUsername: reqUsername,
          message: reqMessage,
        }),
      });
      setSuccessMsg(res.message);
      setReqEmail('');
      setReqUsername('');
      setReqMessage('');
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar la solicitud.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: resetEmail }),
      });
      setSuccessMsg(res.message);
      setResetStep('code');
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar el código de recuperación.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          email: resetEmail,
          code: resetCode,
          newPassword: resetNewPass,
          confirmPassword: resetConfirmPass,
        }),
      });
      setSuccessMsg(res.message);
      setTimeout(() => {
        clearFeedback();
        setScreen('login');
      }, 1500);
    } catch (err: any) {
      setError(err.message || 'No se pudo restablecer la contraseña.');
    } finally {
      setLoading(false);
    }
  };

  const handleClaimOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: SelfUser }>('/api/auth/claim-owner', {
        method: 'POST',
        body: JSON.stringify({
          username: ownerUsername,
          alias: ownerAlias,
          password: ownerPass,
          dob: ownerDob,
          passcode: ownerPasscode || undefined,
        }),
      });
      await persistSessionToken(res.token, true);
      onAuthenticated(res.user, res.token);
    } catch (err: any) {
      setError(err.message || 'No se pudo activar la cuenta de propietaria.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col lg:flex-row bg-[#F7F5FC] dark:bg-[#0B0B10]">
      {/* Left / Background Atmospheric Sky Artwork */}
      <div className="relative lg:w-1/2 min-h-[42vh] lg:min-h-screen flex flex-col justify-between p-6 sm:p-12 overflow-hidden">
        <img
          src="/src/assets/images/clouw_welcome_sky_1796004648674.jpg"
          alt="Cielo pastel de CLOUW con nubes lavanda y azul nube"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#20193A]/30 via-[#4A3F7A]/20 to-[#F7F5FC] lg:to-[#191625]/65 dark:to-[#0B0B10]" />

        {/* Softly Animated Vector Clouds */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 120"
          className="animate-cloud-slow pointer-events-none absolute top-10 -left-10 w-72 sm:w-96 opacity-45 text-white"
          fill="currentColor"
        >
          <path d="M72 98h206c28 0 50-21 50-47 0-24-19-44-44-47C274 2 246-14 214-14c-38 0-69 27-73 63-24 4-43 24-43 49 0 0-26 0-26 0z" />
        </svg>
        <svg
          aria-hidden="true"
          viewBox="0 0 320 110"
          className="animate-cloud-reverse pointer-events-none absolute bottom-16 right-[-30px] w-64 sm:w-80 opacity-35 text-[#EFEBF9]"
          fill="currentColor"
        >
          <path d="M40 94h220c24 0 42-18 42-40 0-20-16-37-37-40-9-26-34-44-63-44-34 0-62 24-66 55-20 4-36 21-36 42 0 15 11 27 26 27z" />
        </svg>

        <div className="relative z-10 flex items-center justify-between">
          <span className="text-xs font-medium tracking-[0.22em] text-white/90 uppercase">
            Comunidad privada por invitación
          </span>
          <PWAInstallButton compact />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1] }}
          className="relative z-10 my-auto py-8 lg:py-0"
        >
          <div className="inline-block">
            <h1 className="font-script italic font-bold text-6xl sm:text-7xl lg:text-8xl tracking-tight text-white drop-shadow-sm">
              CLOUW
            </h1>
            <p className="mt-2 text-xs sm:text-sm tracking-[0.28em] font-semibold text-white/95 uppercase">
              YOUR WORLD, YOUR SPACE
            </p>
          </div>
          <p className="mt-5 max-w-md text-sm sm:text-base text-white/90 leading-relaxed hidden sm:block">
            Fotografía, historias efímeras, notas musicales y mensajería instantánea en un entorno luminoso, seguro y completamente personalizable.
          </p>
        </motion.div>

        <div className="relative z-10 hidden lg:flex items-center gap-3 text-xs text-white/80">
          <span>Lavanda</span>
          <span>·</span>
          <span>Azul Nube</span>
          <span>·</span>
          <span>Rosa Suave</span>
        </div>
      </div>

      {/* Right / Auth Interactive Workspace */}
      <div className="flex-1 flex items-center justify-center p-5 sm:p-10 lg:p-14 bg-white dark:bg-[#0B0B10]">
        <div className="w-full max-w-md">
          <AnimatePresence mode="wait">
            {screen === 'welcome' && (
              <motion.div
                key="welcome"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -12 }}
                transition={{ duration: 0.25 }}
                className="space-y-6"
              >
                <div>
                  <ClouwLogo size="lg" />
                  <p className="mt-1 text-xs font-semibold tracking-[0.22em] text-[#68617F] dark:text-[#A29BB8]">
                    YOUR WORLD, YOUR SPACE
                  </p>
                  <h2 className="mt-5 text-2xl font-semibold text-[#191625] dark:text-[#F4F2FA] text-balance">
                    Tu espacio social, sin ruido ni algoritmos invasivos.
                  </h2>
                  <p className="mt-2 text-sm text-[#68617F] dark:text-[#A29BB8] leading-relaxed">
                    Accede con tu cuenta, regístrate con un código de invitación o solicita acceso a la administración.
                  </p>
                </div>

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => { clearFeedback(); setScreen('login'); }}
                    className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white font-semibold py-3.5 px-5 text-sm transition-colors flex items-center justify-center gap-2 min-h-[48px]"
                  >
                    <Lock size={17} />
                    <span>INICIAR SESIÓN</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { clearFeedback(); setScreen('register'); }}
                    className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#1D1B28] hover:bg-[#EFEBF9] dark:hover:bg-[#262336] text-[#191625] dark:text-[#F4F2FA] border border-[#E6E0F4] dark:border-[#2A2738] font-semibold py-3.5 px-5 text-sm transition-colors flex items-center justify-center gap-2 min-h-[48px]"
                  >
                    <UserPlus size={17} className="text-[#8B7EC8]" />
                    <span>CREAR CUENTA</span>
                  </button>

                  {allowPublicInviteRequests && (
                    <button
                      type="button"
                      onClick={() => { clearFeedback(); setScreen('request_invite'); }}
                      className="w-full rounded-2xl bg-transparent hover:bg-[#FCEAF0]/50 dark:hover:bg-[#2B1F27] text-[#4A3F7A] dark:text-[#F2A6B8] border border-[#F2B8C6] dark:border-[#4D3441] font-semibold py-3.5 px-5 text-sm transition-colors flex items-center justify-center gap-2 min-h-[48px]"
                    >
                      <Sparkles size={17} />
                      <span>SOLICITAR INVITACIÓN</span>
                    </button>
                  )}
                </div>

                {!allowPublicInviteRequests && (
                  <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] text-center">
                    Comunidad privada · Acceso únicamente con invitación directa.
                  </p>
                )}

                {ownerClaimAvailable && (
                  <div className="pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                    <button
                      type="button"
                      onClick={() => { clearFeedback(); setScreen('claim_owner'); }}
                      className="w-full text-left rounded-2xl p-3.5 bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] hover:border-[#8B7EC8] transition-colors flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-semibold text-[#4A3F7A] dark:text-[#C7BCF7]">
                          Configuración inicial de Propietaria
                        </p>
                        <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">
                          Activa la cuenta administradora principal de CLOUW
                        </p>
                      </div>
                      <Shield size={18} className="text-[#8B7EC8] shrink-0" />
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 text-xs text-[#68617F] dark:text-[#A29BB8]">
                  <button
                    type="button"
                    onClick={() => setShowRulesModal(true)}
                    className="underline underline-offset-4 hover:text-[#191625] dark:hover:text-white min-h-[40px]"
                  >
                    Leer reglas de CLOUW
                  </button>
                  <span>Android & iOS Ready</span>
                </div>
              </motion.div>
            )}

            {screen === 'login' && (
              <motion.form
                key="login"
                onSubmit={handleLogin}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => { clearFeedback(); setScreen('welcome'); }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68617F] dark:text-[#A29BB8] hover:text-[#191625] dark:hover:text-white min-h-[40px]"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>

                <div>
                  <h2 className="text-2xl font-semibold">Iniciar sesión</h2>
                  <p className="text-sm text-[#68617F] dark:text-[#A29BB8] mt-1">
                    Ingresa con tu correo electrónico o nombre de usuario.
                  </p>
                </div>

                {error && <FeedbackBanner type="error" text={error} />}
                {successMsg && <FeedbackBanner type="success" text={successMsg} />}

                <div>
                  <label className="block text-xs font-medium mb-1.5">Correo o usuario</label>
                  <input
                    type="text"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="usuario o correo@ejemplo.com"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5">Contraseña</label>
                  <div className="relative">
                    <input
                      type={showLoginPass ? 'text' : 'password'}
                      required
                      value={loginPass}
                      onChange={(e) => setLoginPass(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPass(!showLoginPass)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-[#68617F] dark:text-[#A29BB8]"
                      aria-label={showLoginPass ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    >
                      {showLoginPass ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <label className="flex items-center gap-2 cursor-pointer select-none min-h-[40px]">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded border-[#DCD5F2] text-[#8B7EC8]"
                    />
                    <span>Recordar sesión</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => { clearFeedback(); setResetStep('email'); setScreen('forgot_password'); }}
                    className="text-[#5B8FD9] dark:text-[#8CB9F2] hover:underline min-h-[40px]"
                  >
                    ¿Olvidaste tu contraseña?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-60 text-white font-semibold py-3 text-sm transition-colors min-h-[48px]"
                >
                  {loading ? 'Verificando...' : 'Entrar a CLOUW'}
                </button>

                <div className="relative py-2 flex items-center justify-center">
                  <div className="border-t border-[#E6E0F4] dark:border-[#2A2738] w-full" />
                  <span className="bg-white dark:bg-[#0B0B10] px-3 text-xs text-[#68617F] dark:text-[#A29BB8]">o</span>
                  <div className="border-t border-[#E6E0F4] dark:border-[#2A2738] w-full" />
                </div>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleGoogleSignIn}
                  className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] hover:bg-[#EFEBF9] dark:hover:bg-[#1D1B28] border border-[#E6E0F4] dark:border-[#2A2738] py-3 text-sm font-medium transition-colors min-h-[48px]"
                >
                  Continuar con Google
                </button>

                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowRulesModal(true)}
                    className="text-xs text-[#68617F] dark:text-[#A29BB8] underline underline-offset-4"
                  >
                    Consultar reglas de CLOUW
                  </button>
                </div>
              </motion.form>
            )}

            {(screen === 'register' || screen === 'google_complete') && (
              <motion.form
                key="register"
                onSubmit={screen === 'google_complete' ? handleGoogleComplete : handleRegister}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2 }}
                className="space-y-3.5 max-h-[82vh] overflow-y-auto pr-1"
              >
                <button
                  type="button"
                  onClick={() => { clearFeedback(); setScreen('welcome'); }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68617F] dark:text-[#A29BB8] hover:text-[#191625] dark:hover:text-white min-h-[40px]"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>

                <div>
                  <h2 className="text-2xl font-semibold">
                    {screen === 'google_complete' ? 'Completa tu perfil CLOUW' : 'Crear cuenta'}
                  </h2>
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1">
                    Se requiere código de invitación válido y ser mayor de 13 años.
                  </p>
                </div>

                {error && <FeedbackBanner type="error" text={error} />}

                {/* Avatar Upload */}
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-[#EFEBF9] dark:bg-[#1D1B28] border border-[#DCD5F2] dark:border-[#2A2738] flex items-center justify-center shrink-0">
                    {regAvatarUrl ? (
                      <img src={resolveMediaUrl(regAvatarUrl)} alt="Foto de perfil" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    ) : (
                      <Camera size={22} className="text-[#8B7EC8]" />
                    )}
                  </div>
                  <label className="cursor-pointer inline-flex items-center gap-2 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2 text-xs font-medium hover:border-[#8B7EC8] min-h-[40px]">
                    <span>{uploadingAvatar ? 'Subiendo...' : 'Subir foto de perfil'}</span>
                    <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Nombre de usuario único</label>
                    <input
                      type="text"
                      required
                      value={regUsername}
                      onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      placeholder="ej. luna_sky"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Alias visible</label>
                    <input
                      type="text"
                      required
                      value={regAlias}
                      onChange={(e) => setRegAlias(e.target.value)}
                      placeholder="Luna"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Fecha de nacimiento</label>
                    <input
                      type="date"
                      required
                      value={regDob}
                      onChange={(e) => setRegDob(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Código de invitación</label>
                    <input
                      type="text"
                      required
                      value={regInviteCode}
                      onChange={(e) => setRegInviteCode(e.target.value.toUpperCase())}
                      placeholder="CLOUW-XXXX-XXXX"
                      className="w-full font-mono rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                    />
                  </div>
                </div>

                {screen === 'register' && (
                  <>
                    <div>
                      <label className="block text-xs font-medium mb-1">Correo electrónico</label>
                      <input
                        type="email"
                        required
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium mb-1">Contraseña (mín. 8)</label>
                        <div className="relative">
                          <input
                            type={showRegPass ? 'text' : 'password'}
                            required
                            minLength={8}
                            value={regPass}
                            onChange={(e) => setRegPass(e.target.value)}
                            className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 pr-10 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                          />
                          <button
                            type="button"
                            onClick={() => setShowRegPass(!showRegPass)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[#68617F]"
                          >
                            {showRegPass ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Confirmar contraseña</label>
                        <input
                          type={showRegPass ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={regConfirmPass}
                          onChange={(e) => setRegConfirmPass(e.target.value)}
                          className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                        />
                      </div>
                    </div>
                  </>
                )}

                <label className="flex items-start gap-2.5 text-xs cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={regAcceptedRules}
                    onChange={(e) => setRegAcceptedRules(e.target.checked)}
                    className="mt-0.5 rounded border-[#DCD5F2] text-[#8B7EC8]"
                  />
                  <span className="leading-relaxed text-[#68617F] dark:text-[#A29BB8]">
                    Acepto las{' '}
                    <button
                      type="button"
                      onClick={() => setShowRulesModal(true)}
                      className="text-[#8B7EC8] underline font-medium"
                    >
                      Reglas de CLOUW
                    </button>{' '}
                    y confirmo que tengo al menos 13 años.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-60 text-white font-semibold py-3 text-sm transition-colors min-h-[48px]"
                >
                  {loading ? 'Creando cuenta...' : 'Crear cuenta y entrar'}
                </button>
              </motion.form>
            )}

            {screen === 'request_invite' && (
              <motion.form
                key="request_invite"
                onSubmit={handleRequestInvite}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => { clearFeedback(); setScreen('welcome'); }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68617F] dark:text-[#A29BB8] min-h-[40px]"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>

                <div>
                  <h2 className="text-2xl font-semibold">Solicitar invitación</h2>
                  <p className="text-sm text-[#68617F] dark:text-[#A29BB8] mt-1">
                    Tu solicitud llegará al equipo administrador de CLOUW para revisión.
                  </p>
                </div>

                {error && <FeedbackBanner type="error" text={error} />}
                {successMsg && <FeedbackBanner type="success" text={successMsg} />}

                <div>
                  <label className="block text-xs font-medium mb-1">Correo electrónico</label>
                  <input
                    type="email"
                    required
                    value={reqEmail}
                    onChange={(e) => setReqEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Usuario deseado</label>
                  <input
                    type="text"
                    required
                    value={reqUsername}
                    onChange={(e) => setReqUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="ej. cielo_azul"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Mensaje para la administración</label>
                  <textarea
                    required
                    rows={3}
                    value={reqMessage}
                    onChange={(e) => setReqMessage(e.target.value)}
                    placeholder="Cuéntanos sobre ti y qué te gustaría compartir en CLOUW..."
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm outline-none focus:border-[#8B7EC8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-60 text-white font-semibold py-3 text-sm transition-colors min-h-[48px]"
                >
                  {loading ? 'Enviando solicitud...' : 'Enviar solicitud de invitación'}
                </button>
              </motion.form>
            )}

            {screen === 'forgot_password' && (
              <motion.div
                key="forgot"
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => { clearFeedback(); setScreen('login'); }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68617F] dark:text-[#A29BB8] min-h-[40px]"
                >
                  <ArrowLeft size={16} />
                  <span>Volver al inicio de sesión</span>
                </button>

                <div>
                  <h2 className="text-2xl font-semibold">Recuperar contraseña</h2>
                  <p className="text-sm text-[#68617F] dark:text-[#A29BB8] mt-1">
                    {resetStep === 'email'
                      ? 'Te enviaremos un código de recuperación a tu correo registrado.'
                      : 'Ingresa el código recibido y tu nueva contraseña.'}
                  </p>
                </div>

                {error && <FeedbackBanner type="error" text={error} />}
                {successMsg && <FeedbackBanner type="success" text={successMsg} />}

                {resetStep === 'email' ? (
                  <form onSubmit={handleForgotEmail} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium mb-1">Correo electrónico</label>
                      <input
                        type="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="tu@correo.com"
                        className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm outline-none focus:border-[#8B7EC8] min-h-[44px]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white font-semibold py-3 text-sm min-h-[48px]"
                    >
                      {loading ? 'Enviando...' : 'Enviar código por correo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetStep('code')}
                      className="w-full text-xs text-[#68617F] dark:text-[#A29BB8] underline min-h-[36px]"
                    >
                      Ya tengo un código de recuperación
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetPassword} className="space-y-3.5">
                    <input
                      type="email"
                      required
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="Correo electrónico"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm min-h-[44px]"
                    />
                    <input
                      type="text"
                      required
                      value={resetCode}
                      onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                      placeholder="Código de recuperación"
                      className="w-full font-mono rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm min-h-[44px]"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={resetNewPass}
                      onChange={(e) => setResetNewPass(e.target.value)}
                      placeholder="Nueva contraseña (mín. 8 caracteres)"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm min-h-[44px]"
                    />
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={resetConfirmPass}
                      onChange={(e) => setResetConfirmPass(e.target.value)}
                      placeholder="Confirmar contraseña"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm min-h-[44px]"
                    />
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white font-semibold py-3 text-sm min-h-[48px]"
                    >
                      {loading ? 'Actualizando...' : 'Guardar nueva contraseña'}
                    </button>
                  </form>
                )}
              </motion.div>
            )}

            {screen === 'claim_owner' && (
              <motion.form
                key="claim_owner"
                onSubmit={handleClaimOwner}
                initial={{ opacity: 0, x: 14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                className="space-y-4"
              >
                <button
                  type="button"
                  onClick={() => { clearFeedback(); setScreen('welcome'); }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#68617F] dark:text-[#A29BB8] min-h-[40px]"
                >
                  <ArrowLeft size={16} />
                  <span>Volver</span>
                </button>

                <div>
                  <h2 className="text-2xl font-semibold">Activar cuenta Propietaria</h2>
                  <p className="text-sm text-[#68617F] dark:text-[#A29BB8] mt-1">
                    Configura las credenciales iniciales de la propietaria de CLOUW. Este formulario se bloquea automáticamente tras completarse.
                  </p>
                </div>

                {error && <FeedbackBanner type="error" text={error} />}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium mb-1">Usuario</label>
                    <input
                      type="text"
                      required
                      value={ownerUsername}
                      onChange={(e) => setOwnerUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm min-h-[44px]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">Alias</label>
                    <input
                      type="text"
                      required
                      value={ownerAlias}
                      onChange={(e) => setOwnerAlias(e.target.value)}
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm min-h-[44px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Fecha de nacimiento</label>
                  <input
                    type="date"
                    required
                    value={ownerDob}
                    onChange={(e) => setOwnerDob(e.target.value)}
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Contraseña de acceso (mín. 8)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={ownerPass}
                    onChange={(e) => setOwnerPass(e.target.value)}
                    placeholder="Elige una contraseña segura"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm min-h-[44px]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Código maestro ADMIN_PASSCODE (si aplica)</label>
                  <input
                    type="password"
                    value={ownerPasscode}
                    onChange={(e) => setOwnerPasscode(e.target.value)}
                    placeholder="Opcional en vista previa"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm min-h-[44px]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white font-semibold py-3 text-sm min-h-[48px]"
                >
                  {loading ? 'Activando...' : 'Activar y entrar como Propietaria'}
                </button>
              </motion.form>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Rules Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-6 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E0F4] dark:border-[#2A2738]">
              <h3 className="text-lg font-semibold">Reglas de la comunidad CLOUW</h3>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="text-xs font-medium text-[#8B7EC8] px-2 py-1"
              >
                Cerrar
              </button>
            </div>
            <div className="mt-4 overflow-y-auto whitespace-pre-line text-sm text-[#68617F] dark:text-[#A29BB8] leading-relaxed">
              {rulesText || 'Cargando reglas...'}
            </div>
            <button
              type="button"
              onClick={() => setShowRulesModal(false)}
              className="mt-5 w-full rounded-2xl bg-[#8B7EC8] text-white py-2.5 text-sm font-semibold min-h-[44px]"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

const FeedbackBanner: React.FC<{ type: 'error' | 'success'; text: string }> = ({ type, text }) => (
  <div
    className={`rounded-2xl px-4 py-3 text-xs font-medium border ${
      type === 'error'
        ? 'bg-[#FFF1F4] dark:bg-[#2C161E] border-[#F2B8C6] dark:border-[#5D2A3A] text-[#9E2B48] dark:text-[#F6B3C3]'
        : 'bg-[#F0F7FF] dark:bg-[#162235] border-[#A8C8F0] dark:border-[#2E4870] text-[#285A9E] dark:text-[#A8C8F0]'
    }`}
  >
    {text}
  </div>
);
