import React, { useEffect, useState } from 'react';
import {
  BadgeCheck,
  Ban,
  Bot,
  Camera,
  Check,
  Copy,
  FileText,
  ImagePlus,
  Inbox,
  KeyRound,
  Link2,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  ScrollText,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getPublicShareOrigin, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import {
  InviteCodeItem,
  InviteRequestItem,
  MailboxAdminItem,
  PostItem,
  PublicUser,
  SelfUser,
  StoryItem,
  VerificationBadgeType,
} from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';

type AdminTab = 'invites' | 'users' | 'bots_official' | 'mailbox_reports' | 'rules_logs';

export const AdminPanelView: React.FC<{
  me: SelfUser;
  onClose: () => void;
}> = ({ me, onClose }) => {
  const [tab, setTab] = useState<AdminTab>('invites');
  const [stats, setStats] = useState<any>(null);
  const [emailStatus, setEmailStatus] = useState<{ configured: boolean; provider: string }>({
    configured: false,
    provider: 'none',
  });

  // Invites
  const [codes, setCodes] = useState<InviteCodeItem[]>([]);
  const [requests, setRequests] = useState<InviteRequestItem[]>([]);
  const [allowPublicInviteRequests, setAllowPublicInviteRequests] = useState(false);
  const [codeFilter, setCodeFilter] = useState('all');
  const [genCount, setGenCount] = useState(1);
  const [genDays, setGenDays] = useState('');
  const [genEmail, setGenEmail] = useState('');
  const [emailPromptCodeId, setEmailPromptCodeId] = useState<number | null>(null);
  const [emailPromptAddr, setEmailPromptAddr] = useState('');

  // Users
  const [usersList, setUsersList] = useState<(PublicUser & { email: string; approvalStatus: string; followersCount: number })[]>([]);
  const [userFilter, setUserFilter] = useState('');

  // Official & Bots
  const [bots, setBots] = useState<{ user: PublicUser; config: any }[]>([]);
  const [drafts, setDrafts] = useState<any[]>([]);
  const [newOfficial, setNewOfficial] = useState({ username: '', alias: '', bio: '', category: 'Oficial CLOUW', avatarUrl: '' });
  const [officialPostTarget, setOfficialPostTarget] = useState<number | null>(null);
  const [officialPostMedia, setOfficialPostMedia] = useState('');
  const [officialPostCaption, setOfficialPostCaption] = useState('');
  const [newBot, setNewBot] = useState({
    username: '',
    alias: '',
    bio: '',
    category: 'Curaduría',
    purpose: '',
    behavior: '',
    autoReplyEnabled: true,
    autoReplyTemplate: '',
    isVerified: true,
    avatarUrl: '',
    coverUrl: '',
  });
  const [draftBotId, setDraftBotId] = useState<number | null>(null);
  const [draftMedia, setDraftMedia] = useState('');
  const [draftCaption, setDraftCaption] = useState('');
  const [editingBot, setEditingBot] = useState<{
    id: number;
    username: string;
    alias: string;
    bio: string;
    avatarUrl: string;
    coverUrl: string;
    category: string;
    purpose: string;
    behavior: string;
    autoReplyEnabled: boolean;
    autoReplyTemplate: string;
  } | null>(null);
  const [botFollowTarget, setBotFollowTarget] = useState<{ botId: number; targetUsername: string }>({
    botId: 0,
    targetUsername: '',
  });

  // Complete Bot Content Manager (Posts & Stories)
  const [botContentTarget, setBotContentTarget] = useState<PublicUser | null>(null);
  const [botContentTab, setBotContentTab] = useState<'posts' | 'stories'>('posts');
  const [botContentPosts, setBotContentPosts] = useState<PostItem[]>([]);
  const [botContentStories, setBotContentStories] = useState<StoryItem[]>([]);
  const [loadingBotContent, setLoadingBotContent] = useState(false);

  const [botNewPostMedia, setBotNewPostMedia] = useState('');
  const [botNewPostMediaType, setBotNewPostMediaType] = useState<'image' | 'video'>('image');
  const [botNewPostCaption, setBotNewPostCaption] = useState('');
  const [botNewPostStatus, setBotNewPostStatus] = useState<'published' | 'draft'>('published');

  const [editingBotPost, setEditingBotPost] = useState<{
    id: number;
    caption: string;
    mediaUrl: string;
    mediaType: 'image' | 'video';
    status: string;
  } | null>(null);

  const [botNewStoryMedia, setBotNewStoryMedia] = useState('');
  const [botNewStoryMediaType, setBotNewStoryMediaType] = useState<'image' | 'video'>('image');
  const [botNewStoryCaption, setBotNewStoryCaption] = useState('');
  const [botNewStoryLocation, setBotNewStoryLocation] = useState('');
  const [botNewStoryHashtags, setBotNewStoryHashtags] = useState('');
  const [botNewStoryHours, setBotNewStoryHours] = useState(24);

  // Confirmations
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  // Mailbox & Reports
  const [mailbox, setMailbox] = useState<MailboxAdminItem[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [replyTargetId, setReplyTargetId] = useState<number | null>(null);
  const [replyText, setReplyText] = useState('');

  // Rules & Logs
  const [rules, setRules] = useState('');
  const [logs, setLogs] = useState<any[]>([]);

  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const showNotice = (msg: string) => {
    setError('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 3500);
  };
  const showError = (msg: string) => {
    setNotice('');
    setError(msg);
  };

  const loadAll = async () => {
    try {
      const [ov, inv, usr, bRes, mb, rep, rls, lg] = await Promise.all([
        apiFetch<any>('/api/admin/overview'),
        apiFetch<any>('/api/admin/invites'),
        apiFetch<any>('/api/admin/users'),
        apiFetch<any>('/api/admin/bots'),
        apiFetch<any>('/api/admin/mailbox'),
        apiFetch<any>('/api/admin/reports'),
        apiFetch<any>('/api/rules'),
        apiFetch<any>('/api/admin/logs'),
      ]);
      setStats(ov.stats);
      setAllowPublicInviteRequests(Boolean(ov.allowPublicInviteRequests));
      setEmailStatus(ov.emailStatus);
      setCodes(inv.codes || []);
      setRequests(inv.requests || []);
      setUsersList(usr.users || []);
      setBots(bRes.bots || []);
      setDrafts(bRes.drafts || []);
      setMailbox(mb.messages || []);
      setReports(rep.reports || []);
      setRules(rls.rules || '');
      setLogs(lg.logs || []);
    } catch (err: any) {
      showError(err.message || 'No se pudo cargar el panel administrativo.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleGenerateCodes = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/invites/generate', {
        method: 'POST',
        body: JSON.stringify({
          count: genCount,
          expiresInDays: genDays ? Number(genDays) : null,
          assignedEmail: genEmail || null,
        }),
      });
      setGenEmail('');
      showNotice(`Se generaron ${genCount} código(s) de invitación.`);
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleReviewRequest = async (id: number, action: 'approve' | 'reject') => {
    try {
      const res = await apiFetch<any>(`/api/admin/invite-requests/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ action, sendEmail: action === 'approve' && emailStatus.configured }),
      });
      if (action === 'approve') {
        const emailNote = res.emailResult?.sent
          ? ' y enviado por correo.'
          : ' (cópialo o envíalo cuando configures SMTP/Resend).';
        showNotice(`Solicitud aprobada. Código ${res.code?.code}${emailNote}`);
      } else {
        showNotice('Solicitud rechazada.');
      }
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleSendCodeEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailPromptCodeId) return;
    try {
      await apiFetch(`/api/admin/invites/${emailPromptCodeId}/send-email`, {
        method: 'POST',
        body: JSON.stringify({ email: emailPromptAddr }),
      });
      setEmailPromptCodeId(null);
      setEmailPromptAddr('');
      showNotice('Código enviado por correo correctamente.');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleUpdateUser = async (userId: number, patch: Record<string, any>) => {
    try {
      await apiFetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      showNotice('Cuenta actualizada.');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleCreateOfficial = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/official', {
        method: 'POST',
        body: JSON.stringify(newOfficial),
      });
      setNewOfficial({ username: '', alias: '', bio: '', category: 'Oficial CLOUW', avatarUrl: '' });
      showNotice('Cuenta oficial creada y verificada.');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const handleCreateBot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/bots', {
        method: 'POST',
        body: JSON.stringify(newBot),
      });
      setNewBot({
        username: '',
        alias: '',
        bio: '',
        category: 'Curaduría',
        purpose: '',
        behavior: '',
        autoReplyEnabled: true,
        autoReplyTemplate: '',
        isVerified: true,
        avatarUrl: '',
        coverUrl: '',
      });
      showNotice('Bot creado correctamente.');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const openBotContentManager = async (botUser: PublicUser) => {
    setBotContentTarget(botUser);
    setBotContentTab('posts');
    setEditingBotPost(null);
    setLoadingBotContent(true);
    try {
      const res = await apiFetch<{ bot: PublicUser; posts: PostItem[]; stories: StoryItem[] }>(
        `/api/admin/bots/${botUser.id}/content`
      );
      setBotContentTarget(res.bot);
      setBotContentPosts(res.posts || []);
      setBotContentStories(res.stories || []);
    } catch (err: any) {
      showError(err.message || 'No se pudo cargar el contenido del bot.');
    } finally {
      setLoadingBotContent(false);
    }
  };

  const handleGenerateBotDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftBotId || !draftMedia) return;
    try {
      await apiFetch(`/api/admin/bots/${draftBotId}/generate-draft`, {
        method: 'POST',
        body: JSON.stringify({ mediaUrl: draftMedia, mediaType: 'image', caption: draftCaption }),
      });
      setDraftBotId(null);
      setDraftMedia('');
      setDraftCaption('');
      showNotice('Borrador de bot creado. Requiere aprobación antes de publicarse.');
      loadAll();
    } catch (err: any) {
      showError(err.message);
    }
  };

  const filteredCodes = codes.filter((c) => codeFilter === 'all' || c.status === codeFilter);
  const filteredUsers = usersList.filter((u) => {
    if (!userFilter.trim()) return true;
    const q = userFilter.toLowerCase();
    return u.username.toLowerCase().includes(q) || u.alias.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
  });

  const officialAccounts = usersList.filter((u) => u.isOfficial);

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E6E0F4] dark:border-[#242133]">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <ShieldCheck size={22} className="text-[#8B7EC8]" />
            <span>Panel Administrativo CLOUW</span>
          </h2>
          <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-0.5">
            Acceso exclusivo de administración · Correo SMTP/Resend:{' '}
            {emailStatus.configured ? `Configurado (${emailStatus.provider})` : 'Sin proveedor configurado (usa copiar código)'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadAll}
            className="p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
            title="Actualizar datos"
          >
            <RefreshCw size={16} />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold min-h-[40px]"
          >
            Volver a CLOUW
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Cuentas totales', value: stats.totalUsers },
            { label: 'Solicitudes invitación', value: stats.pendingInviteRequests },
            { label: 'Borradores bots', value: stats.pendingDrafts },
            { label: 'Buzón pendiente', value: stats.pendingMailbox },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5"
            >
              <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">{k.label}</p>
              <p className="text-2xl font-bold tabular-nums mt-1">{k.value}</p>
            </div>
          ))}
        </div>
      )}

      {notice && (
        <div className="rounded-2xl bg-[#F0F7FF] dark:bg-[#162235] border border-[#A8C8F0] px-4 py-3 text-xs font-medium text-[#285A9E] dark:text-[#A8C8F0]">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-2xl bg-[#FFF1F4] dark:bg-[#2C161E] border border-[#F2B8C6] px-4 py-3 text-xs font-medium text-[#9E2B48] dark:text-[#F6B3C3]">
          {error}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {[
          { id: 'invites' as const, label: 'Invitaciones', icon: KeyRound },
          { id: 'users' as const, label: 'Usuarios y Verificación', icon: Users },
          { id: 'bots_official' as const, label: 'Oficiales y Bots', icon: Bot },
          { id: 'mailbox_reports' as const, label: 'Buzón y Reportes', icon: Inbox },
          { id: 'rules_logs' as const, label: 'Reglas y Registros', icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors min-h-[40px] ${
                tab === t.id
                  ? 'bg-[#8B7EC8] text-white'
                  : 'bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]'
              }`}
            >
              <Icon size={14} />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: INVITATIONS */}
      {tab === 'invites' && (
        <div className="space-y-6">
          {/* Private Access Mode Toggle */}
          <div className="rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold">Privacidad de acceso a CLOUW</h3>
              <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-0.5">
                {allowPublicInviteRequests
                  ? 'Abierto por solicitud: cualquiera con el enlace puede pedir una invitación.'
                  : 'Modo ultra privado activo: se oculta "Solicitar invitación" y solo entra quien reciba tu código o enlace directo.'}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                try {
                  const next = !allowPublicInviteRequests;
                  await apiFetch('/api/admin/access-mode', {
                    method: 'PUT',
                    body: JSON.stringify({ allowPublicInviteRequests: next }),
                  });
                  setAllowPublicInviteRequests(next);
                  showNotice(
                    next
                      ? 'Solicitudes públicas activadas.'
                      : 'Modo ultra privado activado: solo enlaces y códigos directos.'
                  );
                } catch (err: any) {
                  showError(err.message);
                }
              }}
              className={`px-4 py-2 rounded-xl text-xs font-semibold min-h-[40px] ${
                allowPublicInviteRequests
                  ? 'bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]'
                  : 'bg-[#8B7EC8] text-white'
              }`}
            >
              {allowPublicInviteRequests ? 'Activar modo solo enlace directo' : 'Modo solo enlace activo (Cambiar)'}
            </button>
          </div>

          {/* Generate Codes */}
          <form
            onSubmit={handleGenerateCodes}
            className="rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-3"
          >
            <h3 className="text-sm font-semibold">Generar códigos únicos de invitación</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <input
                type="number"
                min={1}
                max={20}
                value={genCount}
                onChange={(e) => setGenCount(Number(e.target.value))}
                placeholder="Cantidad"
                className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
              />
              <input
                type="number"
                min={1}
                value={genDays}
                onChange={(e) => setGenDays(e.target.value)}
                placeholder="Vence en días (opcional)"
                className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
              />
              <input
                type="email"
                value={genEmail}
                onChange={(e) => setGenEmail(e.target.value)}
                placeholder="Asignar correo (si es 1)"
                className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold py-2 px-4 min-h-[40px]"
              >
                Generar código(s)
              </button>
            </div>
          </form>

          {/* Pending Requests */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold">Solicitudes de invitación ({requests.length})</h3>
            {requests.length === 0 ? (
              <p className="text-xs text-[#68617F]">No hay solicitudes registradas.</p>
            ) : (
              <div className="space-y-2">
                {requests.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 text-xs font-semibold">
                        <span>@{r.desiredUsername}</span>
                        <span className="text-[#68617F] font-normal">· {r.email}</span>
                        <span className="text-[#8B7EC8]">· {r.status}</span>
                      </div>
                      <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">{r.message}</p>
                      {r.generatedCode && (
                        <p className="text-xs font-mono font-semibold text-[#4A3F7A] dark:text-[#C7BCF7]">
                          Código asignado: {r.generatedCode}
                        </p>
                      )}
                    </div>
                    {r.status === 'pending' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleReviewRequest(r.id, 'approve')}
                          className="px-3.5 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
                        >
                          Aprobar y generar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewRequest(r.id, 'reject')}
                          className="px-3.5 py-2 rounded-xl bg-[#FFF1F4] text-[#C84361] text-xs font-semibold"
                        >
                          Rechazar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Invite Codes Table */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">Códigos generados ({filteredCodes.length})</h3>
              <select
                value={codeFilter}
                onChange={(e) => setCodeFilter(e.target.value)}
                className="rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5 text-xs"
              >
                <option value="all">Todos</option>
                <option value="available">Disponibles</option>
                <option value="used">Utilizados</option>
                <option value="expired">Vencidos</option>
                <option value="revoked">Revocados</option>
              </select>
            </div>

            <div className="space-y-2">
              {filteredCodes.map((c) => (
                <div
                  key={c.id}
                  className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm">{c.code}</span>
                      <span className="text-[#68617F]">· {c.status}</span>
                    </div>
                    <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] mt-0.5">
                      {c.usedBy
                        ? `Usado por @${c.usedBy.username}`
                        : c.assignedEmail
                          ? `Asignado a ${c.assignedEmail}`
                          : 'Sin destinatario fijo'}
                      {c.expiresAt ? ` · Vence ${new Date(c.expiresAt).toLocaleDateString('es-ES')}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(c.code);
                        showNotice(`Código ${c.code} copiado.`);
                      }}
                      className="p-2 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                      title="Copiar código"
                    >
                      <Copy size={14} />
                    </button>
                    {c.status === 'available' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            const directLink = `${getPublicShareOrigin()}/?invite=${encodeURIComponent(c.code)}`;
                            navigator.clipboard?.writeText(directLink);
                            showNotice(`Enlace directo copiado para ${c.code}.`);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] inline-flex items-center gap-1 font-medium"
                          title="Copiar enlace directo de invitación"
                        >
                          <Link2 size={13} />
                          <span>Copiar enlace</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEmailPromptCodeId(c.id);
                            setEmailPromptAddr(c.assignedEmail || '');
                          }}
                          className="p-2 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                          title="Enviar por correo"
                        >
                          <Mail size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/invites/${c.id}/revoke`, { method: 'POST' });
                            showNotice('Código revocado.');
                            loadAll();
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] font-medium"
                        >
                          Revocar
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {emailPromptCodeId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <form
                onSubmit={handleSendCodeEmail}
                className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3"
              >
                <h4 className="text-sm font-semibold">Enviar código por correo</h4>
                <input
                  type="email"
                  required
                  value={emailPromptAddr}
                  onChange={(e) => setEmailPromptAddr(e.target.value)}
                  placeholder="destinatario@correo.com"
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setEmailPromptCodeId(null)} className="px-3 py-1.5 text-xs">
                    Cancelar
                  </button>
                  <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                    Enviar ahora
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: USERS & VERIFICATIONS */}
      {tab === 'users' && (
        <div className="space-y-4">
          <input
            type="text"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            placeholder="Buscar usuario, alias o correo..."
            className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-4 py-2.5 text-sm"
          />

          <div className="space-y-2.5">
            {filteredUsers.map((u) => (
              <div
                key={u.id}
                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar user={u} size="sm" />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-semibold">{u.alias}</span>
                        <VerificationBadge
                          badge={u.verificationBadge}
                          isVerified={u.isVerified}
                          isBot={u.isBot}
                          isOfficial={u.isOfficial}
                          size={13}
                        />
                        <span className="text-[11px] text-[#68617F]">@{u.username}</span>
                      </div>
                      <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                        {u.email} · rol: {u.role} · estado: {u.accountStatus} · {u.followersCount} seguidores
                      </p>
                    </div>
                  </div>

                  {u.role !== 'owner' && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {u.approvalStatus === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.id, {
                                approvalStatus: 'approved',
                                accountStatus: 'active',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#8B7EC8] text-white font-medium inline-flex items-center gap-1"
                          >
                            <UserCheck size={12} />
                            <span>Aprobar cuenta</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateUser(u.id, {
                                approvalStatus: 'rejected',
                                accountStatus: 'rejected',
                              })
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-[#FFF1F4] text-[#C84361] font-medium"
                          >
                            Rechazar
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateUser(u.id, {
                            accountStatus: u.accountStatus === 'suspended' ? 'active' : 'suspended',
                          })
                        }
                        className={`px-2.5 py-1.5 rounded-lg font-medium inline-flex items-center gap-1 ${
                          u.accountStatus === 'suspended'
                            ? 'bg-[#EAF3FD] text-[#285A9E]'
                            : 'bg-[#FFF1F4] text-[#C84361]'
                        }`}
                      >
                        <Ban size={12} />
                        <span>{u.accountStatus === 'suspended' ? 'Reactivar' : 'Suspender'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateUser(u.id, {
                            isVerified: !u.isVerified,
                            verificationBadge: !u.isVerified ? (u.isOfficial ? 'official' : u.isBot ? 'bot' : 'verified') : 'none',
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] font-medium inline-flex items-center gap-1"
                      >
                        <BadgeCheck size={12} className="text-[#8B7EC8]" />
                        <span>{u.isVerified ? 'Retirar insignia' : 'Verificar'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleUpdateUser(u.id, { isTestAccount: !u.isTestAccount })}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] font-medium"
                      >
                        {u.isTestAccount ? 'Quitar etiqueta prueba' : 'Marcar prueba'}
                      </button>
                    </div>
                  )}
                </div>

                {u.role !== 'owner' && (
                  <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#E6E0F4] dark:border-[#242133] text-xs">
                    <select
                      value={u.verificationBadge}
                      onChange={(e) =>
                        handleUpdateUser(u.id, {
                          verificationBadge: e.target.value as VerificationBadgeType,
                          isVerified: e.target.value !== 'none',
                        })
                      }
                      className="rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2 py-1 text-[11px]"
                    >
                      <option value="none">Sin insignia</option>
                      <option value="verified">Insignia Verificada</option>
                      <option value="official">Insignia Oficial</option>
                      <option value="bot">Insignia Bot</option>
                    </select>

                    <input
                      type="text"
                      defaultValue={u.verificationCategory}
                      placeholder="Categoría (ej. Creadora, Arte)"
                      onBlur={(e) => {
                        if (e.target.value !== u.verificationCategory) {
                          handleUpdateUser(u.id, { verificationCategory: e.target.value });
                        }
                      }}
                      className="rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1 text-[11px]"
                    />

                    {me.role === 'owner' && !u.isBot && !u.isOfficial && (
                      <select
                        value={u.role}
                        onChange={(e) => handleUpdateUser(u.id, { role: e.target.value })}
                        className="rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2 py-1 text-[11px]"
                      >
                        <option value="user">Rol: Usuario</option>
                        <option value="admin">Rol: Admin</option>
                      </select>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: OFFICIAL ACCOUNTS & BOTS */}
      {tab === 'bots_official' && (
        <div className="space-y-6">
          {/* Official Accounts */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Cuentas Oficiales ({officialAccounts.length})</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {officialAccounts.map((off) => (
                <div
                  key={off.id}
                  className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5">
                    <UserAvatar user={off} size="sm" />
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="text-xs font-bold">{off.alias}</span>
                        <VerificationBadge isOfficial badge="official" size={13} />
                      </div>
                      <p className="text-[11px] text-[#68617F]">@{off.username}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setOfficialPostTarget(off.id)}
                    className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
                  >
                    Publicar
                  </button>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleCreateOfficial}
              className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-2.5"
            >
              <p className="text-xs font-semibold">Crear nueva cuenta oficial</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newOfficial.username}
                  onChange={(e) => setNewOfficial({ ...newOfficial, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                  placeholder="usuario_oficial"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={newOfficial.alias}
                  onChange={(e) => setNewOfficial({ ...newOfficial, alias: e.target.value })}
                  placeholder="Nombre visible"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  value={newOfficial.category}
                  onChange={(e) => setNewOfficial({ ...newOfficial, category: e.target.value })}
                  placeholder="Categoría"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newOfficial.bio}
                  onChange={(e) => setNewOfficial({ ...newOfficial, bio: e.target.value })}
                  placeholder="Biografía de la cuenta oficial"
                  className="flex-1 min-w-[180px] rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs cursor-pointer">
                  <span>{newOfficial.avatarUrl ? 'Avatar listo' : 'Subir avatar'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await uploadMediaFile(f);
                      setNewOfficial((prev) => ({ ...prev, avatarUrl: res.url }));
                    }}
                  />
                </label>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                  Crear oficial
                </button>
              </div>
            </form>
          </section>

          {/* Bots Management */}
          <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#242133]">
            <h3 className="text-sm font-semibold">Bots registrados ({bots.length})</h3>

            <form
              onSubmit={handleCreateBot}
              className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-2.5"
            >
              <p className="text-xs font-semibold">Crear nuevo bot (identificado internamente como automatizado)</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newBot.username}
                  onChange={(e) => setNewBot({ ...newBot, username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '') })}
                  placeholder="usuario_bot"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={newBot.alias}
                  onChange={(e) => setNewBot({ ...newBot, alias: e.target.value })}
                  placeholder="Alias del bot"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={newBot.category}
                  onChange={(e) => setNewBot({ ...newBot, category: e.target.value })}
                  placeholder="Categoría"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  required
                  value={newBot.purpose}
                  onChange={(e) => setNewBot({ ...newBot, purpose: e.target.value })}
                  placeholder="Función principal"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <input
                  type="text"
                  required
                  value={newBot.behavior}
                  onChange={(e) => setNewBot({ ...newBot, behavior: e.target.value })}
                  placeholder="Comportamiento automatizado"
                  className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
              </div>
              <input
                type="text"
                value={newBot.bio}
                onChange={(e) => setNewBot({ ...newBot, bio: e.target.value })}
                placeholder="Biografía / descripción pública del bot"
                className="w-full rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
              />
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={newBot.autoReplyTemplate}
                  onChange={(e) => setNewBot({ ...newBot, autoReplyTemplate: e.target.value })}
                  placeholder="Respuesta automática por mensaje directo (opcional)"
                  className="flex-1 min-w-[200px] rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs cursor-pointer">
                  <span>{newBot.avatarUrl ? 'Avatar listo' : 'Subir avatar'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await uploadMediaFile(f);
                      setNewBot((prev) => ({ ...prev, avatarUrl: res.url }));
                    }}
                  />
                </label>
                <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs cursor-pointer">
                  <span>{newBot.coverUrl ? 'Portada lista' : 'Subir portada'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const res = await uploadMediaFile(f);
                      setNewBot((prev) => ({ ...prev, coverUrl: res.url }));
                    }}
                  />
                </label>
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                  Crear bot
                </button>
              </div>
            </form>

            {bots.map(({ user, config }) => (
              <div
                key={user.id}
                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 space-y-2.5 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar user={user} size="sm" />
                    <div>
                      <div className="flex items-center gap-1">
                        <span className="font-semibold">{user.alias}</span>
                        <VerificationBadge isBot badge="bot" size={13} />
                        <span className="text-[#68617F]">@{user.username}</span>
                      </div>
                      <p className="text-[11px] text-[#68617F]">
                        {config?.category} · {config?.purpose} · {config?.isActive ? 'Activo' : 'Desactivado'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => openBotContentManager(user)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#8B7EC8] text-white font-medium inline-flex items-center gap-1"
                    >
                      <FileText size={12} />
                      <span>Posts e historias</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDraftBotId(user.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] font-medium"
                    >
                      Borrador rápido
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingBot({
                          id: user.id,
                          username: user.username,
                          alias: user.alias,
                          bio: user.bio || '',
                          avatarUrl: user.avatarUrl || '',
                          coverUrl: user.coverUrl || '',
                          category: config?.category || '',
                          purpose: config?.purpose || '',
                          behavior: config?.behavior || '',
                          autoReplyEnabled: Boolean(config?.autoReplyEnabled),
                          autoReplyTemplate: config?.autoReplyTemplate || '',
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                    >
                      Editar perfil bot
                    </button>
                    <button
                      type="button"
                      onClick={() => setBotFollowTarget({ botId: user.id, targetUsername: '' })}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                    >
                      Seguidores bot
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/bots/${user.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ isActive: !config?.isActive }),
                        });
                        loadAll();
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                    >
                      {config?.isActive ? 'Desactivar' : 'Activar'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmAction({
                          title: `Eliminar bot @${user.username}`,
                          message: 'Se eliminará permanentemente esta cuenta bot y todas sus publicaciones.',
                          confirmLabel: 'Eliminar bot',
                          onConfirm: async () => {
                            await apiFetch(`/api/admin/bots/${user.id}`, { method: 'DELETE' });
                            setConfirmAction(null);
                            showNotice(`Bot @${user.username} eliminado.`);
                            loadAll();
                          },
                        })
                      }
                      className="p-1.5 rounded-lg bg-[#FFF1F4] text-[#C84361]"
                      title="Eliminar bot"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              </div>
            ))}

            {/* Bot Drafts Approval Queue */}
            <div className="space-y-2 pt-2">
              <h4 className="text-xs font-semibold text-[#68617F] dark:text-[#A29BB8]">
                Borradores pendientes de aprobación ({drafts.length})
              </h4>
              {drafts.length === 0 ? (
                <p className="text-xs text-[#68617F]">No hay borradores pendientes.</p>
              ) : (
                drafts.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <img src={resolveMediaUrl(d.mediaUrl)} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold">@{d.author?.username} (borrador)</p>
                        <p className="text-[#68617F] truncate">{d.caption}</p>
                      </div>
                    </div>
                    <div className="flex gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/drafts/${d.id}/publish`, { method: 'POST' });
                          showNotice('Borrador aprobado y publicado.');
                          loadAll();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                      >
                        Aprobar y publicar
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/drafts/${d.id}`, { method: 'DELETE' });
                          loadAll();
                        }}
                        className="px-3 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] font-semibold"
                      >
                        Descartar
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          {/* Official Post Modal */}
          {officialPostTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch(`/api/admin/official/${officialPostTarget}/post`, {
                    method: 'POST',
                    body: JSON.stringify({ mediaUrl: officialPostMedia, mediaType: 'image', caption: officialPostCaption }),
                  });
                  setOfficialPostTarget(null);
                  setOfficialPostMedia('');
                  setOfficialPostCaption('');
                  showNotice('Publicación oficial publicada.');
                }}
                className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Publicar en cuenta oficial</h4>
                  <button type="button" onClick={() => setOfficialPostTarget(null)}>
                    <X size={16} />
                  </button>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const res = await uploadMediaFile(f);
                    setOfficialPostMedia(res.url);
                  }}
                  className="text-xs"
                />
                <textarea
                  rows={3}
                  value={officialPostCaption}
                  onChange={(e) => setOfficialPostCaption(e.target.value)}
                  placeholder="Comunicado o descripción..."
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={!officialPostMedia}
                  className="w-full py-2.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold disabled:opacity-50"
                >
                  Publicar comunicado
                </button>
              </form>
            </div>
          )}

          {/* Edit Bot Full Profile & Config Modal */}
          {editingBot && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 overflow-y-auto">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await apiFetch(`/api/admin/bots/${editingBot.id}`, {
                      method: 'PATCH',
                      body: JSON.stringify({
                        username: editingBot.username,
                        alias: editingBot.alias,
                        bio: editingBot.bio,
                        avatarUrl: editingBot.avatarUrl,
                        coverUrl: editingBot.coverUrl,
                        category: editingBot.category,
                        purpose: editingBot.purpose,
                        behavior: editingBot.behavior,
                        autoReplyEnabled: editingBot.autoReplyEnabled,
                        autoReplyTemplate: editingBot.autoReplyTemplate,
                      }),
                    });
                    setEditingBot(null);
                    showNotice('Datos y perfil del bot actualizados.');
                    loadAll();
                  } catch (err: any) {
                    showError(err.message);
                  }
                }}
                className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Control completo de cuenta bot</h4>
                  <button type="button" onClick={() => setEditingBot(null)}>
                    <X size={16} />
                  </button>
                </div>

                {/* Cover + Avatar preview & uploads */}
                <div className="relative rounded-2xl overflow-hidden bg-gradient-to-r from-[#8B7EC8]/30 via-[#68A0E8]/25 to-[#F2B8C6]/30 h-28">
                  {editingBot.coverUrl && (
                    <img src={resolveMediaUrl(editingBot.coverUrl)} alt="Portada" className="w-full h-full object-cover" />
                  )}
                  <label className="absolute right-2 bottom-2 px-2.5 py-1 rounded-xl bg-black/60 text-white text-[11px] font-medium cursor-pointer inline-flex items-center gap-1">
                    <Camera size={12} />
                    <span>Cambiar portada</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const res = await uploadMediaFile(f);
                        setEditingBot((prev) => (prev ? { ...prev, coverUrl: res.url } : null));
                      }}
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <UserAvatar user={{ username: editingBot.username, alias: editingBot.alias, avatarUrl: editingBot.avatarUrl }} size="md" />
                  <label className="px-3 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer font-medium inline-flex items-center gap-1.5">
                    <ImagePlus size={13} />
                    <span>Cambiar foto de perfil</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const res = await uploadMediaFile(f);
                        setEditingBot((prev) => (prev ? { ...prev, avatarUrl: res.url } : null));
                      }}
                    />
                  </label>
                  {editingBot.coverUrl && (
                    <button
                      type="button"
                      onClick={() => setEditingBot({ ...editingBot, coverUrl: '' })}
                      className="text-[#C84361] hover:underline"
                    >
                      Quitar portada
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Alias / @usuario</label>
                    <input
                      type="text"
                      required
                      value={editingBot.username}
                      onChange={(e) =>
                        setEditingBot({
                          ...editingBot,
                          username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                        })
                      }
                      placeholder="usuario_bot"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1">Nombre visible</label>
                    <input
                      type="text"
                      required
                      value={editingBot.alias}
                      onChange={(e) => setEditingBot({ ...editingBot, alias: e.target.value })}
                      placeholder="Nombre visible"
                      className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold mb-1">Descripción y biografía</label>
                  <textarea
                    rows={2}
                    value={editingBot.bio}
                    onChange={(e) => setEditingBot({ ...editingBot, bio: e.target.value })}
                    placeholder="Descripción y biografía del bot..."
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={editingBot.category}
                    onChange={(e) => setEditingBot({ ...editingBot, category: e.target.value })}
                    placeholder="Categoría"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                  />
                  <input
                    type="text"
                    value={editingBot.purpose}
                    onChange={(e) => setEditingBot({ ...editingBot, purpose: e.target.value })}
                    placeholder="Función"
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                  />
                </div>

                <input
                  type="text"
                  value={editingBot.behavior}
                  onChange={(e) => setEditingBot({ ...editingBot, behavior: e.target.value })}
                  placeholder="Comportamiento"
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                />
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={editingBot.autoReplyEnabled}
                    onChange={(e) => setEditingBot({ ...editingBot, autoReplyEnabled: e.target.checked })}
                  />
                  <span>Activar respuesta automática en mensajes directos</span>
                </label>
                <textarea
                  rows={2}
                  value={editingBot.autoReplyTemplate}
                  onChange={(e) => setEditingBot({ ...editingBot, autoReplyTemplate: e.target.value })}
                  placeholder="Mensaje de respuesta automática..."
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                />
                <button type="submit" className="w-full py-2.5 rounded-xl bg-[#8B7EC8] text-white font-semibold">
                  Guardar todos los cambios del bot
                </button>
              </form>
            </div>
          )}

          {/* Complete Bot Content Manager Modal (Create/Edit/Delete Posts & Stories) */}
          {botContentTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
              <div className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 max-h-[90vh] flex flex-col">
                <div className="flex items-center justify-between pb-2 border-b border-[#E6E0F4] dark:border-[#242133]">
                  <div className="flex items-center gap-2.5">
                    <UserAvatar user={botContentTarget} size="sm" />
                    <div>
                      <h4 className="text-sm font-bold">
                        Contenido de @{botContentTarget.username}
                      </h4>
                      <p className="text-[11px] text-[#68617F]">
                        Administra publicaciones e historias sin salir del panel
                      </p>
                    </div>
                  </div>
                  <button type="button" onClick={() => setBotContentTarget(null)}>
                    <X size={18} />
                  </button>
                </div>

                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setBotContentTab('posts')}
                    className={`px-4 py-2 rounded-xl font-semibold ${
                      botContentTab === 'posts'
                        ? 'bg-[#8B7EC8] text-white'
                        : 'bg-[#F7F5FC] dark:bg-[#191724]'
                    }`}
                  >
                    Publicaciones ({botContentPosts.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBotContentTab('stories')}
                    className={`px-4 py-2 rounded-xl font-semibold ${
                      botContentTab === 'stories'
                        ? 'bg-[#8B7EC8] text-white'
                        : 'bg-[#F7F5FC] dark:bg-[#191724]'
                    }`}
                  >
                    Historias ({botContentStories.length})
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-4 pr-1 text-xs">
                  {loadingBotContent ? (
                    <p className="py-8 text-center text-[#68617F]">Cargando contenido del bot...</p>
                  ) : botContentTab === 'posts' ? (
                    <>
                      {/* Create Post as Bot */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!botNewPostMedia) return;
                          try {
                            await apiFetch(`/api/admin/bots/${botContentTarget.id}/posts`, {
                              method: 'POST',
                              body: JSON.stringify({
                                mediaUrl: botNewPostMedia,
                                mediaType: botNewPostMediaType,
                                caption: botNewPostCaption,
                                status: botNewPostStatus,
                              }),
                            });
                            setBotNewPostMedia('');
                            setBotNewPostCaption('');
                            showNotice('Publicación del bot guardada.');
                            openBotContentManager(botContentTarget);
                            loadAll();
                          } catch (err: any) {
                            showError(err.message);
                          }
                        }}
                        className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5"
                      >
                        <p className="font-semibold">Nueva publicación para @{botContentTarget.username}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer inline-flex items-center gap-1.5">
                            <ImagePlus size={14} className="text-[#8B7EC8]" />
                            <span>{botNewPostMedia ? 'Archivo listo' : 'Subir foto o video'}</span>
                            <input
                              type="file"
                              accept="image/*,video/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const res = await uploadMediaFile(f);
                                setBotNewPostMedia(res.url);
                                setBotNewPostMediaType(res.mediaType === 'video' ? 'video' : 'image');
                              }}
                            />
                          </label>
                          <select
                            value={botNewPostStatus}
                            onChange={(e) => setBotNewPostStatus(e.target.value as 'published' | 'draft')}
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value="published">Publicar ahora en feed</option>
                            <option value="draft">Guardar como borrador</option>
                          </select>
                        </div>
                        <textarea
                          rows={2}
                          value={botNewPostCaption}
                          onChange={(e) => setBotNewPostCaption(e.target.value)}
                          placeholder="Texto o descripción de la publicación del bot..."
                          className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                        />
                        <button
                          type="submit"
                          disabled={!botNewPostMedia}
                          className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                        >
                          {botNewPostStatus === 'published' ? 'Publicar como bot' : 'Guardar borrador'}
                        </button>
                      </form>

                      {/* Existing Bot Posts */}
                      {botContentPosts.length === 0 ? (
                        <p className="text-center py-6 text-[#68617F]">Este bot aún no tiene publicaciones.</p>
                      ) : (
                        <div className="space-y-3">
                          {botContentPosts.map((p) => {
                            const isEditing = editingBotPost?.id === p.id;
                            return (
                              <div
                                key={p.id}
                                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2.5"
                              >
                                {isEditing && editingBotPost ? (
                                  <div className="space-y-2.5">
                                    <div className="flex items-center gap-3">
                                      {editingBotPost.mediaType === 'video' ? (
                                        <video src={resolveMediaUrl(editingBotPost.mediaUrl)} className="w-16 h-16 rounded-xl object-cover bg-black" />
                                      ) : (
                                        <img src={resolveMediaUrl(editingBotPost.mediaUrl)} alt="" className="w-16 h-16 rounded-xl object-cover" />
                                      )}
                                      <label className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer">
                                        <span>Cambiar imagen/video</span>
                                        <input
                                          type="file"
                                          accept="image/*,video/*"
                                          className="hidden"
                                          onChange={async (e) => {
                                            const f = e.target.files?.[0];
                                            if (!f) return;
                                            const res = await uploadMediaFile(f);
                                            setEditingBotPost((prev) =>
                                              prev
                                                ? { ...prev, mediaUrl: res.url, mediaType: res.mediaType === 'video' ? 'video' : 'image' }
                                                : null
                                            );
                                          }}
                                        />
                                      </label>
                                    </div>
                                    <textarea
                                      rows={3}
                                      value={editingBotPost.caption}
                                      onChange={(e) => setEditingBotPost({ ...editingBotPost, caption: e.target.value })}
                                      className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                                    />
                                    <div className="flex justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingBotPost(null)}
                                        className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#14131C]"
                                      >
                                        Cancelar
                                      </button>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          await apiFetch(`/api/admin/posts/${p.id}`, {
                                            method: 'PATCH',
                                            body: JSON.stringify({
                                              caption: editingBotPost.caption,
                                              mediaUrl: editingBotPost.mediaUrl,
                                              mediaType: editingBotPost.mediaType,
                                            }),
                                          });
                                          setEditingBotPost(null);
                                          showNotice('Publicación del bot actualizada.');
                                          openBotContentManager(botContentTarget);
                                          loadAll();
                                        }}
                                        className="px-4 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                                      >
                                        Guardar cambios
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0">
                                      {p.mediaType === 'video' ? (
                                        <video src={resolveMediaUrl(p.mediaUrl)} className="w-16 h-16 rounded-xl object-cover bg-black shrink-0" />
                                      ) : (
                                        <img src={resolveMediaUrl(p.mediaUrl)} alt="" className="w-16 h-16 rounded-xl object-cover shrink-0" />
                                      )}
                                      <div className="min-w-0 space-y-1">
                                        <span className="inline-block px-2 py-0.5 rounded-md bg-[#8B7EC8]/15 text-[#8B7EC8] text-[10px] font-semibold">
                                          {p.status === 'draft' ? 'Borrador' : 'Publicado'}
                                        </span>
                                        <p className="text-xs break-words">{p.caption || '(Sin texto)'}</p>
                                        <p className="text-[11px] text-[#68617F]">
                                          {p.likesCount} me gusta · {p.commentsCount} comentarios · {p.repostsCount} reposts
                                        </p>
                                      </div>
                                    </div>
                                    <div className="flex flex-col gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setEditingBotPost({
                                            id: p.id,
                                            caption: p.caption,
                                            mediaUrl: p.mediaUrl,
                                            mediaType: p.mediaType,
                                            status: p.status,
                                          })
                                        }
                                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] inline-flex items-center gap-1"
                                      >
                                        <Pencil size={12} />
                                        <span>Editar</span>
                                      </button>
                                      {p.status === 'draft' && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await apiFetch(`/api/admin/drafts/${p.id}/publish`, { method: 'POST' });
                                            showNotice('Borrador publicado.');
                                            openBotContentManager(botContentTarget);
                                            loadAll();
                                          }}
                                          className="px-2.5 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                                        >
                                          Publicar
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setConfirmAction({
                                            title: 'Eliminar publicación del bot',
                                            message: 'Esta publicación se eliminará del feed y del perfil del bot.',
                                            confirmLabel: 'Eliminar',
                                            onConfirm: async () => {
                                              await apiFetch(`/api/admin/posts/${p.id}`, { method: 'DELETE' });
                                              setConfirmAction(null);
                                              showNotice('Publicación eliminada.');
                                              openBotContentManager(botContentTarget);
                                              loadAll();
                                            },
                                          })
                                        }
                                        className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] inline-flex items-center gap-1"
                                      >
                                        <Trash2 size={12} />
                                        <span>Eliminar</span>
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {/* Create Story as Bot */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (!botNewStoryMedia) return;
                          try {
                            await apiFetch(`/api/admin/bots/${botContentTarget.id}/stories`, {
                              method: 'POST',
                              body: JSON.stringify({
                                mediaUrl: botNewStoryMedia,
                                mediaType: botNewStoryMediaType,
                                caption: botNewStoryCaption,
                                location: botNewStoryLocation,
                                hashtags: botNewStoryHashtags,
                                hours: botNewStoryHours,
                              }),
                            });
                            setBotNewStoryMedia('');
                            setBotNewStoryCaption('');
                            setBotNewStoryLocation('');
                            setBotNewStoryHashtags('');
                            showNotice('Historia del bot publicada.');
                            openBotContentManager(botContentTarget);
                          } catch (err: any) {
                            showError(err.message);
                          }
                        }}
                        className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5"
                      >
                        <p className="font-semibold">Publicar historia como @{botContentTarget.username}</p>
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer inline-flex items-center gap-1.5">
                            <ImagePlus size={14} className="text-[#8B7EC8]" />
                            <span>{botNewStoryMedia ? 'Archivo listo' : 'Subir foto o video'}</span>
                            <input
                              type="file"
                              accept="image/*,video/*"
                              className="hidden"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                const res = await uploadMediaFile(f);
                                setBotNewStoryMedia(res.url);
                                setBotNewStoryMediaType(res.mediaType === 'video' ? 'video' : 'image');
                              }}
                            />
                          </label>
                          <select
                            value={botNewStoryHours}
                            onChange={(e) => setBotNewStoryHours(Number(e.target.value))}
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value={6}>6 horas</option>
                            <option value={12}>12 horas</option>
                            <option value={24}>24 horas</option>
                            <option value={48}>48 horas</option>
                          </select>
                        </div>
                        <input
                          type="text"
                          value={botNewStoryCaption}
                          onChange={(e) => setBotNewStoryCaption(e.target.value)}
                          placeholder="Texto en la historia (opcional)"
                          className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                        />
                        <div className="grid grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={botNewStoryLocation}
                            onChange={(e) => setBotNewStoryLocation(e.target.value)}
                            placeholder="Ubicación (opcional)"
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                          <input
                            type="text"
                            value={botNewStoryHashtags}
                            onChange={(e) => setBotNewStoryHashtags(e.target.value)}
                            placeholder="#etiquetas (opcional)"
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={!botNewStoryMedia}
                          className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                        >
                          Subir historia del bot
                        </button>
                      </form>

                      {/* Existing Bot Stories */}
                      {botContentStories.length === 0 ? (
                        <p className="text-center py-6 text-[#68617F]">Este bot no tiene historias recientes.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {botContentStories.map((st) => (
                            <div
                              key={st.id}
                              className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 flex items-center justify-between gap-3"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                {st.mediaType === 'video' ? (
                                  <video src={resolveMediaUrl(st.mediaUrl)} className="w-12 h-16 rounded-xl object-cover bg-black shrink-0" />
                                ) : (
                                  <img src={resolveMediaUrl(st.mediaUrl)} alt="" className="w-12 h-16 rounded-xl object-cover shrink-0" />
                                )}
                                <div className="min-w-0">
                                  <p className="font-medium truncate">{st.caption || 'Historia visual'}</p>
                                  <p className="text-[11px] text-[#68617F]">
                                    Expira: {new Date(st.expiresAt).toLocaleString('es-ES')} · {st.likesCount || 0} me gusta
                                  </p>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  setConfirmAction({
                                    title: 'Eliminar historia del bot',
                                    message: 'Esta historia dejará de mostrarse inmediatamente.',
                                    confirmLabel: 'Eliminar',
                                    onConfirm: async () => {
                                      await apiFetch(`/api/admin/stories/${st.id}`, { method: 'DELETE' });
                                      setConfirmAction(null);
                                      showNotice('Historia eliminada.');
                                      openBotContentManager(botContentTarget);
                                    },
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] shrink-0"
                              >
                                Eliminar
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Bot Follow Management Modal */}
          {botFollowTarget.botId > 0 && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Gestionar seguimientos del bot</h4>
                  <button type="button" onClick={() => setBotFollowTarget({ botId: 0, targetUsername: '' })}>
                    <X size={16} />
                  </button>
                </div>
                <input
                  type="text"
                  value={botFollowTarget.targetUsername}
                  onChange={(e) => setBotFollowTarget({ ...botFollowTarget, targetUsername: e.target.value })}
                  placeholder="Nombre de usuario objetivo (sin @)"
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const target = usersList.find(
                        (u) => u.username.toLowerCase() === botFollowTarget.targetUsername.trim().replace(/^@/, '').toLowerCase()
                      );
                      if (!target) {
                        showError('Usuario no encontrado en la lista.');
                        return;
                      }
                      await apiFetch(`/api/admin/bots/${botFollowTarget.botId}/follow-manage`, {
                        method: 'POST',
                        body: JSON.stringify({ targetUserId: target.id, action: 'follow' }),
                      });
                      showNotice(`El bot ahora sigue a @${target.username}.`);
                      setBotFollowTarget({ botId: 0, targetUsername: '' });
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                  >
                    Seguir usuario
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const target = usersList.find(
                        (u) => u.username.toLowerCase() === botFollowTarget.targetUsername.trim().replace(/^@/, '').toLowerCase()
                      );
                      if (!target) {
                        showError('Usuario no encontrado en la lista.');
                        return;
                      }
                      await apiFetch(`/api/admin/bots/${botFollowTarget.botId}/follow-manage`, {
                        method: 'POST',
                        body: JSON.stringify({ targetUserId: target.id, action: 'unfollow' }),
                      });
                      showNotice(`El bot dejó de seguir a @${target.username}.`);
                      setBotFollowTarget({ botId: 0, targetUsername: '' });
                    }}
                    className="flex-1 py-2 rounded-xl bg-[#FFF1F4] text-[#C84361] font-semibold"
                  >
                    Dejar de seguir
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Bot Draft Modal */}
          {draftBotId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <form
                onSubmit={handleGenerateBotDraft}
                className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Generar borrador de bot</h4>
                  <button type="button" onClick={() => setDraftBotId(null)}>
                    <X size={16} />
                  </button>
                </div>
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const res = await uploadMediaFile(f);
                    setDraftMedia(res.url);
                  }}
                  className="text-xs"
                />
                <textarea
                  rows={3}
                  value={draftCaption}
                  onChange={(e) => setDraftCaption(e.target.value)}
                  placeholder="Texto del borrador automatizado..."
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 text-xs"
                />
                <button
                  type="submit"
                  disabled={!draftMedia}
                  className="w-full py-2.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold disabled:opacity-50"
                >
                  Guardar como borrador (requiere aprobación)
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: BUZÓN CLOUW & REPORTS */}
      {tab === 'mailbox_reports' && (
        <div className="space-y-6">
          <section className="space-y-3">
            <h3 className="text-sm font-semibold">Buzón CLOUW ({mailbox.length})</h3>
            {mailbox.length === 0 ? (
              <p className="text-xs text-[#68617F]">No hay envíos en el Buzón CLOUW.</p>
            ) : (
              <div className="space-y-2.5">
                {mailbox.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {m.isAnonymous
                            ? 'Remitente anónimo'
                            : m.sender
                              ? `@${m.sender.username} (${m.sender.alias})`
                              : 'Usuario'}
                        </span>
                        <span className="text-[#68617F]">· {m.category}</span>
                        <span className="text-[#8B7EC8] font-medium">· {m.status}</span>
                      </div>
                      <span className="text-[11px] text-[#68617F]">
                        {new Date(m.createdAt).toLocaleString('es-ES')}
                      </span>
                    </div>

                    <p className="text-sm leading-relaxed">{m.content}</p>
                    {m.adminReply && (
                      <p className="text-xs text-[#4A3F7A] dark:text-[#C7BCF7]">
                        <strong>Respuesta enviada:</strong> {m.adminReply}
                      </p>
                    )}

                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {(['reviewed', 'attended', 'archived'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/mailbox/${m.id}`, {
                              method: 'PATCH',
                              body: JSON.stringify({ status: st }),
                            });
                            loadAll();
                          }}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px]"
                        >
                          Marcar {st === 'reviewed' ? 'revisado' : st === 'attended' ? 'atendido' : 'archivado'}
                        </button>
                      ))}
                      {!m.isAnonymous && (
                        <button
                          type="button"
                          onClick={() => {
                            setReplyTargetId(m.id);
                            setReplyText(m.adminReply || '');
                          }}
                          className="px-2.5 py-1 rounded-lg bg-[#8B7EC8] text-white text-[11px] font-medium"
                        >
                          Responder privadamente
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#242133]">
            <h3 className="text-sm font-semibold">Reportes de comunidad ({reports.length})</h3>
            {reports.length === 0 ? (
              <p className="text-xs text-[#68617F]">No hay reportes pendientes.</p>
            ) : (
              reports.map((r) => (
                <div
                  key={r.id}
                  className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold">
                      {r.targetType} #{r.targetId} · {r.reason}
                    </p>
                    <p className="text-[#68617F]">
                      Reportado por @{r.reporter?.username || 'usuario'} · estado: {r.status}
                    </p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'resolved' }),
                        });
                        loadAll();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#8B7EC8] text-white"
                    >
                      Resolver
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/admin/reports/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'dismissed' }),
                        });
                        loadAll();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>

          {replyTargetId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  await apiFetch(`/api/admin/mailbox/${replyTargetId}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ adminReply: replyText }),
                  });
                  setReplyTargetId(null);
                  setReplyText('');
                  showNotice('Respuesta enviada.');
                  loadAll();
                }}
                className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3"
              >
                <h4 className="text-sm font-semibold">Responder privadamente en Buzón CLOUW</h4>
                <textarea
                  rows={3}
                  required
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 text-xs"
                />
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setReplyTargetId(null)} className="px-3 py-1.5 text-xs">
                    Cancelar
                  </button>
                  <button type="submit" className="px-4 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                    Enviar respuesta
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: RULES & LOGS */}
      {tab === 'rules_logs' && (
        <div className="space-y-6">
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Reglas oficiales de CLOUW</h3>
            <textarea
              rows={8}
              value={rules}
              onChange={(e) => setRules(e.target.value)}
              className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-4 text-xs leading-relaxed"
            />
            <button
              type="button"
              onClick={async () => {
                await apiFetch('/api/admin/rules', {
                  method: 'PUT',
                  body: JSON.stringify({ rules }),
                });
                showNotice('Reglas actualizadas.');
              }}
              className="px-5 py-2.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
            >
              Guardar reglas
            </button>
          </div>

          <div className="space-y-2 pt-4 border-t border-[#E6E0F4] dark:border-[#242133]">
            <h3 className="text-sm font-semibold">Registros de actividad administrativa</h3>
            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {logs.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between text-xs py-2 px-3 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C]"
                >
                  <div>
                    <span className="font-semibold">{l.action}</span>{' '}
                    <span className="text-[#68617F]">
                      · {l.targetType} {l.targetId || ''} {l.details ? `· ${l.details}` : ''}
                    </span>
                  </div>
                  <span className="text-[11px] text-[#68617F]">
                    {new Date(l.createdAt).toLocaleTimeString('es-ES')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmAction)}
        title={confirmAction?.title || 'Confirmar acción'}
        message={confirmAction?.message || ''}
        confirmLabel={confirmAction?.confirmLabel || 'Confirmar'}
        onCancel={() => setConfirmAction(null)}
        onConfirm={() => {
          confirmAction?.onConfirm();
        }}
      />
    </div>
  );
};
