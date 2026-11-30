import React, { useEffect, useState } from 'react';
import {
  Bell,
  Inbox,
  Lock,
  LogOut,
  Monitor,
  Moon,
  Shield,
  Sun,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { NotificationPrefs, PublicUser, SelfUser, ThemePreference } from '../types/clouw';
import { PWAInstallButton, UserAvatar } from './BrandMark';

export const SettingsAndMailboxModal: React.FC<{
  open: boolean;
  initialTab: 'settings' | 'mailbox';
  me: SelfUser;
  onClose: () => void;
  onUserUpdated: (user: SelfUser) => void;
  onLogout: () => void;
}> = ({ open, initialTab, me, onClose, onUserUpdated, onLogout }) => {
  const [tab, setTab] = useState<'settings' | 'mailbox'>(initialTab);

  // Settings states
  const [theme, setTheme] = useState<ThemePreference>(me.themePreference);
  const [isPrivate, setIsPrivate] = useState(me.isPrivate);
  const [allowMessagesFrom, setAllowMessagesFrom] = useState<'everyone' | 'followers'>(me.allowMessagesFrom);
  const [allowNotesReplies, setAllowNotesReplies] = useState(me.allowNotesReplies);
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(me.notificationPrefs);
  const [blockedUsers, setBlockedUsers] = useState<PublicUser[]>([]);
  const [rulesText, setRulesText] = useState('');

  // Change password
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [confirmPass, setConfirmPass] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  // Buzón CLOUW states
  const [mbAnon, setMbAnon] = useState(true);
  const [mbCategory, setMbCategory] = useState('suggestion');
  const [mbContent, setMbContent] = useState('');
  const [mySubmissions, setMySubmissions] = useState<any[]>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (!open) return;
    setTheme(me.themePreference);
    setIsPrivate(me.isPrivate);
    setAllowMessagesFrom(me.allowMessagesFrom);
    setAllowNotesReplies(me.allowNotesReplies);
    setNotifPrefs(me.notificationPrefs);

    apiFetch<{ blockedUsers: PublicUser[] }>('/api/users/me/blocked')
      .then((res) => setBlockedUsers(res.blockedUsers || []))
      .catch(() => {});
    apiFetch<{ rules: string }>('/api/rules')
      .then((res) => setRulesText(res.rules))
      .catch(() => {});
    apiFetch<{ submissions: any[] }>('/api/mailbox/mine')
      .then((res) => setMySubmissions(res.submissions || []))
      .catch(() => {});
  }, [open, me]);

  if (!open) return null;

  const savePreferences = async (patch: Record<string, any>) => {
    setError('');
    setFeedback('');
    try {
      const res = await apiFetch<{ user: SelfUser }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onUserUpdated(res.user);
      setFeedback('Preferencias guardadas.');
      setTimeout(() => setFeedback(''), 2000);
    } catch (err: any) {
      setError(err.message || 'No se pudieron guardar los ajustes.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({
          currentPassword: currPass,
          newPassword: newPass,
          confirmPassword: confirmPass,
        }),
      });
      setCurrPass('');
      setNewPass('');
      setConfirmPass('');
      setFeedback('Contraseña actualizada correctamente.');
    } catch (err: any) {
      setError(err.message || 'Error al actualizar la contraseña.');
    }
  };

  const handleSubmitMailbox = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFeedback('');
    try {
      await apiFetch('/api/mailbox', {
        method: 'POST',
        body: JSON.stringify({
          isAnonymous: mbAnon,
          category: mbCategory,
          content: mbContent,
        }),
      });
      setMbContent('');
      setFeedback(
        mbAnon
          ? 'Tu envío anónimo fue entregado al Buzón CLOUW.'
          : 'Tu mensaje fue enviado al Buzón CLOUW. Podrás ver aquí si la administración responde.'
      );
      if (!mbAnon) {
        const mine = await apiFetch<{ submissions: any[] }>('/api/mailbox/mine');
        setMySubmissions(mine.submissions || []);
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo enviar al Buzón.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header & Switcher */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6E0F4] dark:border-[#2A2738]">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => { setTab('settings'); setError(''); setFeedback(''); }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'settings'
                  ? 'bg-[#8B7EC8] text-white'
                  : 'text-[#68617F] dark:text-[#A29BB8] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
              }`}
            >
              Ajustes
            </button>
            <button
              type="button"
              onClick={() => { setTab('mailbox'); setError(''); setFeedback(''); }}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                tab === 'mailbox'
                  ? 'bg-[#8B7EC8] text-white'
                  : 'text-[#68617F] dark:text-[#A29BB8] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
              }`}
            >
              <Inbox size={14} />
              <span>Buzón CLOUW</span>
            </button>
          </div>
          <button type="button" onClick={onClose} className="p-2">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-6">
          {error && (
            <div className="rounded-2xl bg-[#FFF1F4] dark:bg-[#2C161E] border border-[#F2B8C6] px-4 py-2.5 text-xs text-[#9E2B48] dark:text-[#F6B3C3]">
              {error}
            </div>
          )}
          {feedback && (
            <div className="rounded-2xl bg-[#F0F7FF] dark:bg-[#162235] border border-[#A8C8F0] px-4 py-2.5 text-xs text-[#285A9E] dark:text-[#A8C8F0]">
              {feedback}
            </div>
          )}

          {tab === 'settings' ? (
            <>
              {/* Theme Selector */}
              <section className="space-y-2.5">
                <h4 className="text-sm font-semibold">Apariencia de toda la aplicación</h4>
                <div className="grid grid-cols-3 gap-2.5">
                  {[
                    { id: 'light' as const, label: 'Blanco', icon: Sun },
                    { id: 'dark' as const, label: 'Negro', icon: Moon },
                    { id: 'auto' as const, label: 'Automático', icon: Monitor },
                  ].map((opt) => {
                    const Icon = opt.icon;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setTheme(opt.id);
                          savePreferences({ themePreference: opt.id });
                        }}
                        className={`flex flex-col items-center gap-1.5 p-3 rounded-2xl border text-xs font-semibold transition-colors ${
                          theme === opt.id
                            ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133] text-[#4A3F7A] dark:text-[#DDD6FA]'
                            : 'border-[#E6E0F4] dark:border-[#2A2738]'
                        }`}
                      >
                        <Icon size={18} />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Privacy, Messages & Notes */}
              <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Lock size={15} className="text-[#8B7EC8]" />
                  <span>Privacidad, mensajes y notas</span>
                </h4>

                <label className="flex items-center justify-between p-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] text-xs cursor-pointer">
                  <div>
                    <p className="font-semibold">Cuenta privada</p>
                    <p className="text-[#68617F] dark:text-[#A29BB8]">Aprueba manualmente quién ve tus publicaciones</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={isPrivate}
                    onChange={(e) => {
                      setIsPrivate(e.target.checked);
                      savePreferences({ isPrivate: e.target.checked });
                    }}
                    className="w-4 h-4 accent-[#8B7EC8]"
                  />
                </label>

                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] text-xs">
                  <div>
                    <p className="font-semibold">Quién puede enviarte mensajes</p>
                  </div>
                  <select
                    value={allowMessagesFrom}
                    onChange={(e) => {
                      const val = e.target.value as 'everyone' | 'followers';
                      setAllowMessagesFrom(val);
                      savePreferences({ allowMessagesFrom: val });
                    }}
                    className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5"
                  >
                    <option value="everyone">Todos</option>
                    <option value="followers">Solo seguidores</option>
                  </select>
                </div>

                <label className="flex items-center justify-between p-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] text-xs cursor-pointer">
                  <div>
                    <p className="font-semibold">Permitir respuestas en tus notas</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={allowNotesReplies}
                    onChange={(e) => {
                      setAllowNotesReplies(e.target.checked);
                      savePreferences({ allowNotesReplies: e.target.checked });
                    }}
                    className="w-4 h-4 accent-[#8B7EC8]"
                  />
                </label>
              </section>

              {/* Notification Settings */}
              <section className="space-y-2.5 pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Bell size={15} className="text-[#8B7EC8]" />
                  <span>Notificaciones</span>
                </h4>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { key: 'likes', label: 'Me gusta' },
                    { key: 'comments', label: 'Comentarios y respuestas' },
                    { key: 'follows', label: 'Seguidores y solicitudes' },
                    { key: 'messages', label: 'Mensajes directos' },
                    { key: 'stories', label: 'Respuestas a historias' },
                    { key: 'official', label: 'Anuncios oficiales' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] text-xs cursor-pointer"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean((notifPrefs as any)[item.key])}
                        onChange={(e) => {
                          const next = { ...notifPrefs, [item.key]: e.target.checked };
                          setNotifPrefs(next);
                          savePreferences({ notificationPrefs: next });
                        }}
                        className="accent-[#8B7EC8]"
                      />
                    </label>
                  ))}
                </div>
              </section>

              {/* Change Password */}
              <form onSubmit={handleChangePassword} className="space-y-2.5 pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <Shield size={15} className="text-[#8B7EC8]" />
                  <span>Seguridad y contraseña</span>
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="password"
                    value={currPass}
                    onChange={(e) => setCurrPass(e.target.value)}
                    placeholder="Contraseña actual"
                    className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Nueva (mín. 8)"
                    className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                  />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                    placeholder="Confirmar"
                    className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
                >
                  Actualizar contraseña
                </button>
              </form>

              {/* Blocked Users */}
              <section className="space-y-2 pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                <h4 className="text-sm font-semibold flex items-center gap-1.5">
                  <UserX size={15} className="text-[#D97793]" />
                  <span>Usuarios bloqueados ({blockedUsers.length})</span>
                </h4>
                {blockedUsers.length === 0 ? (
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">No has bloqueado ninguna cuenta.</p>
                ) : (
                  <div className="space-y-2">
                    {blockedUsers.map((bu) => (
                      <div key={bu.id} className="flex items-center justify-between p-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724]">
                        <div className="flex items-center gap-2">
                          <UserAvatar user={bu} size="xs" />
                          <span className="text-xs font-medium">@{bu.username}</span>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/users/${bu.id}/block`, { method: 'DELETE' });
                            setBlockedUsers((prev) => prev.filter((x) => x.id !== bu.id));
                          }}
                          className="text-xs text-[#8B7EC8] font-semibold"
                        >
                          Desbloquear
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Rules & Install & Logout */}
              <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                <details className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3.5 text-xs">
                  <summary className="font-semibold cursor-pointer">Reglas de comunidad CLOUW</summary>
                  <p className="mt-2 whitespace-pre-line text-[#68617F] dark:text-[#A29BB8] leading-relaxed">
                    {rulesText}
                  </p>
                </details>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <PWAInstallButton />
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FFF1F4] dark:bg-[#2C161E] text-[#C84361] dark:text-[#F6B3C3] text-xs font-semibold min-h-[44px]"
                  >
                    <LogOut size={15} />
                    <span>Cerrar sesión</span>
                  </button>
                </div>
              </section>
            </>
          ) : (
            /* BUZÓN CLOUW */
            <div className="space-y-5">
              <div>
                <h3 className="text-base font-semibold">Buzón privado CLOUW</h3>
                <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1 leading-relaxed">
                  Envía opiniones, sugerencias, quejas, reportes o ideas directamente al equipo administrador. Ningún envío aparece públicamente.
                </p>
              </div>

              <form onSubmit={handleSubmitMailbox} className="space-y-4">
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setMbAnon(true)}
                    className={`p-3 rounded-2xl border text-left transition-colors ${
                      mbAnon
                        ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133]'
                        : 'border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    <p className="text-xs font-semibold">Modo ANÓNIMO</p>
                    <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] mt-0.5">
                      Tu identidad se separa y no se muestra en el panel administrativo.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMbAnon(false)}
                    className={`p-3 rounded-2xl border text-left transition-colors ${
                      !mbAnon
                        ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133]'
                        : 'border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    <p className="text-xs font-semibold">Modo NO ANÓNIMO</p>
                    <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] mt-0.5">
                      Muestra tu usuario para recibir respuesta privada.
                    </p>
                  </button>
                </div>

                {mbAnon && (
                  <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] leading-relaxed">
                    Nota de transparencia: En modalidad anónima el panel administrativo no recibe tu usuario ni correo; sin embargo, se aplican controles técnicos básicos contra spam y abuso.
                  </p>
                )}

                <div>
                  <label className="block text-xs font-medium mb-1">Categoría</label>
                  <select
                    value={mbCategory}
                    onChange={(e) => setMbCategory(e.target.value)}
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
                  >
                    <option value="opinion">Opinión</option>
                    <option value="suggestion">Sugerencia</option>
                    <option value="complaint">Queja</option>
                    <option value="comment">Comentario</option>
                    <option value="report">Reporte privado</option>
                    <option value="idea">Idea</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1">Tu mensaje</label>
                  <textarea
                    required
                    minLength={8}
                    maxLength={2000}
                    rows={4}
                    value={mbContent}
                    onChange={(e) => setMbContent(e.target.value)}
                    placeholder="Escribe con confianza..."
                    className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-4 py-3 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white py-3 text-sm font-semibold min-h-[46px]"
                >
                  Enviar al Buzón CLOUW
                </button>
              </form>

              {mySubmissions.length > 0 && (
                <div className="pt-4 border-t border-[#E6E0F4] dark:border-[#2A2738] space-y-2.5">
                  <h4 className="text-xs font-semibold text-[#68617F] dark:text-[#A29BB8]">
                    Tus envíos identificados
                  </h4>
                  {mySubmissions.map((s) => (
                    <div key={s.id} className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3.5 text-xs space-y-1.5">
                      <div className="flex items-center justify-between text-[#68617F]">
                        <span>{s.category} · {s.status}</span>
                        <span>{new Date(s.createdAt).toLocaleDateString('es-ES')}</span>
                      </div>
                      <p>{s.content}</p>
                      {s.adminReply && (
                        <div className="mt-2 pt-2 border-t border-[#E6E0F4] dark:border-[#2A2738] text-[#4A3F7A] dark:text-[#C7BCF7]">
                          <strong>Respuesta de administración:</strong> {s.adminReply}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
