import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Ban,
  Bot,
  Camera,
  Check,
  Copy,
  Crop,
  ExternalLink,
  FileText,
  Heart,
  History,
  ImagePlus,
  Inbox,
  KeyRound,
  Layers,
  Link2,
  Mail,
  MessageCircle,
  Music,
  Palette,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  ScrollText,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Undo2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getPublicShareOrigin, resolveMediaUrl, setActingBot, uploadMediaFile } from '../lib/api';
import {
  BotInteractionBatchItem,
  HighlightItem,
  InviteCodeItem,
  InviteRequestItem,
  MailboxAdminItem,
  NoteItem,
  PostItem,
  PostMediaItem,
  ProfileLink,
  PublicUser,
  SelfUser,
  StoryItem,
  VerificationBadgeType,
} from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';
import { ImageCropModal } from './ImageCropModal';
import { MusicBadgePlayer, MusicFragmentPicker, MusicSelection } from './MusicFragmentPicker';

type AdminTab = 'invites' | 'users' | 'bots_official' | 'bot_interactions' | 'mailbox_reports' | 'rules_logs';
type BotWorkspaceTab = 'profile' | 'posts' | 'stories_highlights_notes' | 'social_audit';

const NOTE_COLORS: { id: string; label: string; bg: string; text: string }[] = [
  { id: 'lavender', label: 'Lavanda', bg: '#EAE6F8', text: '#1E1B2E' },
  { id: 'sky', label: 'Cielo', bg: '#E3F0FC', text: '#16314F' },
  { id: 'blush', label: 'Rosa', bg: '#FCE8EE', text: '#4B1829' },
  { id: 'mint', label: 'Menta', bg: '#E3F7F0', text: '#123A2D' },
  { id: 'obsidian', label: 'Noche', bg: '#1D1B2A', text: '#F4F2FA' },
];

export const AdminPanelView: React.FC<{
  me: SelfUser;
  onClose: () => void;
  onOpenProfile?: (username: string) => void;
}> = ({ me, onClose, onOpenProfile }) => {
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
  // Unified Bot Workspace State
  const [botWorkspaceTarget, setBotWorkspaceTarget] = useState<PublicUser | null>(null);
  const [botWorkspaceTab, setBotWorkspaceTab] = useState<BotWorkspaceTab>('profile');
  const [loadingBotWorkspace, setLoadingBotWorkspace] = useState(false);

  const [botProfileForm, setBotProfileForm] = useState<{
    username: string;
    alias: string;
    bio: string;
    avatarUrl: string;
    coverUrl: string;
    links: ProfileLink[];
    category: string;
    purpose: string;
    behavior: string;
    autoReplyEnabled: boolean;
    autoReplyTemplate: string;
    isActive: boolean;
    isVerified: boolean;
    verificationBadge: VerificationBadgeType;
    verificationCategory: string;
    profileAccentColor: string;
    profileTheme: string;
  } | null>(null);
  const [newBotLinkLabel, setNewBotLinkLabel] = useState('');
  const [newBotLinkUrl, setNewBotLinkUrl] = useState('');

  const [cropModal, setCropModal] = useState<{
    open: boolean;
    mode: 'avatar' | 'cover';
    target: 'bot_avatar' | 'bot_cover' | 'highlight_cover';
    file: File | null;
    url: string;
  }>({ open: false, mode: 'avatar', target: 'bot_avatar', file: null, url: '' });

  const [botPosts, setBotPosts] = useState<PostItem[]>([]);
  const [botStories, setBotStories] = useState<StoryItem[]>([]);
  const [botHighlights, setBotHighlights] = useState<HighlightItem[]>([]);
  const [botNotes, setBotNotes] = useState<NoteItem[]>([]);
  const [botFollowers, setBotFollowers] = useState<(PublicUser & { isBotInteraction?: boolean })[]>([]);
  const [botFollowing, setBotFollowing] = useState<(PublicUser & { isBotInteraction?: boolean })[]>([]);
  const [botLikedPostIds, setBotLikedPostIds] = useState<number[]>([]);
  const [botRepostedPostIds, setBotRepostedPostIds] = useState<number[]>([]);
  const [botPostComments, setBotPostComments] = useState<any[]>([]);
  const [botLogs, setBotLogs] = useState<any[]>([]);
  const [recentCommunityPosts, setRecentCommunityPosts] = useState<PostItem[]>([]);
  const [loadingRecentPosts, setLoadingRecentPosts] = useState(false);
  const [globalBotInteractions, setGlobalBotInteractions] = useState<{ botLikes: any[]; botFollows: any[]; logs: any[] } | null>(null);
  const [botCommentDrafts, setBotCommentDrafts] = useState<Record<string, string>>({});

  // Bot New Post Form
  const [botPostMediaItems, setBotPostMediaItems] = useState<PostMediaItem[]>([]);
  const [botPostCaption, setBotPostCaption] = useState('');
  const [botPostLocation, setBotPostLocation] = useState('');
  const [botPostVisibility, setBotPostVisibility] = useState<'everyone' | 'followers' | 'close_friends'>('everyone');
  const [botPostAllowComments, setBotPostAllowComments] = useState(true);
  const [botPostAllowReposts, setBotPostAllowReposts] = useState(true);
  const [botPostStatus, setBotPostStatus] = useState<'published' | 'draft'>('published');
  const [botPostMusic, setBotPostMusic] = useState<MusicSelection | null>(null);

  // Bot Edit Existing Post Form
  const [editingBotPost, setEditingBotPost] = useState<{
    id: number;
    caption: string;
    location: string;
    mediaItems: PostMediaItem[];
    visibility: 'everyone' | 'followers' | 'close_friends';
    allowComments: boolean;
    allowReposts: boolean;
    status: 'published' | 'draft' | 'archived';
    music: MusicSelection | null;
  } | null>(null);

  // Bot New Story Form
  const [botStoryMedia, setBotStoryMedia] = useState('');
  const [botStoryMediaType, setBotStoryMediaType] = useState<'image' | 'video'>('image');
  const [botStoryCaption, setBotStoryCaption] = useState('');
  const [botStoryLocation, setBotStoryLocation] = useState('');
  const [botStoryHashtags, setBotStoryHashtags] = useState('');
  const [botStoryHours, setBotStoryHours] = useState(24);
  const [botStoryVisibility, setBotStoryVisibility] = useState<'followers' | 'close_friends'>('followers');
  const [botStoryMusic, setBotStoryMusic] = useState<MusicSelection | null>(null);

  // Bot New / Edit Highlight Form
  const [editingBotHlId, setEditingBotHlId] = useState<number | null>(null);
  const [botHlTitle, setBotHlTitle] = useState('');
  const [botHlCover, setBotHlCover] = useState('');
  const [botHlStoryIds, setBotHlStoryIds] = useState<number[]>([]);
  const [botHlVisibility, setBotHlVisibility] = useState<'public' | 'close_friends' | 'custom'>('public');
  const [botHlMusic, setBotHlMusic] = useState<MusicSelection | null>(null);

  // Bot New Note Form (with Photo + Animated GIF)
  const [botNoteContent, setBotNoteContent] = useState('');
  const [botNoteBg, setBotNoteBg] = useState('lavender');
  const [botNoteFont, setBotNoteFont] = useState<'sans' | 'serif' | 'mono' | 'script'>('sans');
  const [botNoteHours, setBotNoteHours] = useState(24);
  const [botNoteMusic, setBotNoteMusic] = useState<MusicSelection | null>(null);
  const [botNoteGif, setBotNoteGif] = useState('');
  const [botNoteMediaType, setBotNoteMediaType] = useState<'image' | 'gif'>('gif');
  const [showBotNoteGifPicker, setShowBotNoteGifPicker] = useState(false);
  const [botNoteGifQuery, setBotNoteGifQuery] = useState('');
  const [botNoteGifResults, setBotNoteGifResults] = useState<{ id: string; url: string; previewUrl: string }[]>([]);

  // Bot Follow / Follower assign controls + search
  const [followUserQuery, setFollowUserQuery] = useState('');
  const [followerUserQuery, setFollowerUserQuery] = useState('');
  const [followTargetUserId, setFollowTargetUserId] = useState<number>(0);
  const [assignFollowerUserId, setAssignFollowerUserId] = useState<number>(0);

  // Interacciones BOT Tab State
  const [biSubTab, setBiSubTab] = useState<'follow' | 'like' | 'repost' | 'history'>('follow');
  const [biMode, setBiMode] = useState<'add' | 'remove'>('add');
  const [biUserQuery, setBiUserQuery] = useState('');
  const [biTargetUser, setBiTargetUser] = useState<PublicUser | null>(null);
  const [biTargetPosts, setBiTargetPosts] = useState<PostItem[]>([]);
  const [biSelectedPost, setBiSelectedPost] = useState<PostItem | null>(null);
  const [biSelectedBotIds, setBiSelectedBotIds] = useState<number[]>([]);
  const [biCount, setBiCount] = useState<number>(0);
  const [biRunning, setBiRunning] = useState(false);
  const [biHistory, setBiHistory] = useState<BotInteractionBatchItem[]>([]);
  const [biPostInspector, setBiPostInspector] = useState<{
    likedByBots: PublicUser[];
    repostedByBots: PublicUser[];
    likesCount: number;
    repostsCount: number;
    botLikesBoost?: number;
    botRepostsBoost?: number;
  } | null>(null);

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

  const openBotWorkspace = async (
    botUser: PublicUser,
    config?: any,
    initialTab: BotWorkspaceTab = 'profile'
  ) => {
    const matchedConfig = config ?? bots.find((b) => b.user.id === botUser.id)?.config;
    setBotWorkspaceTarget(botUser);
    setBotWorkspaceTab(initialTab);
    setEditingBotPost(null);
    setEditingBotHlId(null);
    setBotProfileForm({
      username: botUser.username,
      alias: botUser.alias,
      bio: botUser.bio || '',
      avatarUrl: botUser.avatarUrl || '',
      coverUrl: botUser.coverUrl || '',
      links: Array.isArray(botUser.links) ? botUser.links : [],
      category: matchedConfig?.category || botUser.verificationCategory || '',
      purpose: matchedConfig?.purpose || '',
      behavior: matchedConfig?.behavior || '',
      autoReplyEnabled: Boolean(matchedConfig?.autoReplyEnabled),
      autoReplyTemplate: matchedConfig?.autoReplyTemplate || '',
      isActive: matchedConfig?.isActive !== false,
      isVerified: Boolean(botUser.isVerified),
      verificationBadge: botUser.verificationBadge || (botUser.isOfficial ? 'official' : botUser.isBot ? 'bot' : 'none'),
      verificationCategory: botUser.verificationCategory || '',
      profileAccentColor: botUser.profileAccentColor || '#8B7EC8',
      profileTheme: botUser.profileTheme || 'default',
    });
    setLoadingBotWorkspace(true);
    try {
      const [res, interRes] = await Promise.all([
        apiFetch<{
          bot: PublicUser;
          config?: any;
          posts: PostItem[];
          stories: StoryItem[];
          highlights: HighlightItem[];
          notes: NoteItem[];
          followers: (PublicUser & { isBotInteraction?: boolean })[];
          following: (PublicUser & { isBotInteraction?: boolean })[];
          likedPostIds: number[];
          repostedPostIds?: number[];
          postComments?: any[];
          botLogs: any[];
        }>(`/api/admin/bots/${botUser.id}/content`),
        apiFetch<{ botLikes: any[]; botFollows: any[]; logs: any[] }>('/api/admin/bots/interactions').catch(() => null),
      ]);
      setBotWorkspaceTarget(res.bot);
      setBotProfileForm((prev) =>
        prev
          ? {
              ...prev,
              username: res.bot.username,
              alias: res.bot.alias,
              bio: res.bot.bio || '',
              avatarUrl: res.bot.avatarUrl || '',
              coverUrl: res.bot.coverUrl || '',
              links: Array.isArray(res.bot.links) ? res.bot.links : [],
              isVerified: Boolean(res.bot.isVerified),
              verificationBadge:
                res.bot.verificationBadge || (res.bot.isOfficial ? 'official' : res.bot.isBot ? 'bot' : 'none'),
              verificationCategory: res.bot.verificationCategory || '',
              profileAccentColor: res.bot.profileAccentColor || '#8B7EC8',
              profileTheme: res.bot.profileTheme || 'default',
              category: res.config?.category ?? prev.category,
              purpose: res.config?.purpose ?? prev.purpose,
              behavior: res.config?.behavior ?? prev.behavior,
              autoReplyEnabled: res.config ? Boolean(res.config.autoReplyEnabled) : prev.autoReplyEnabled,
              autoReplyTemplate: res.config?.autoReplyTemplate ?? prev.autoReplyTemplate,
              isActive: res.config ? res.config.isActive !== false : prev.isActive,
            }
          : prev
      );
      setBotPosts(res.posts || []);
      setBotStories(res.stories || []);
      setBotHighlights(res.highlights || []);
      setBotNotes(res.notes || []);
      setBotFollowers(res.followers || []);
      setBotFollowing(res.following || []);
      setBotLikedPostIds(res.likedPostIds || []);
      setBotRepostedPostIds(res.repostedPostIds || []);
      setBotPostComments(res.postComments || []);
      setBotLogs(res.botLogs || []);
      if (interRes) setGlobalBotInteractions(interRes);
    } catch (err: any) {
      showError(err.message || 'No se pudo cargar el workspace del bot.');
    } finally {
      setLoadingBotWorkspace(false);
    }
  };

  const loadRecentCommunityPosts = async () => {
    setLoadingRecentPosts(true);
    try {
      const res = await apiFetch<{ posts: PostItem[] }>('/api/admin/posts/recent');
      setRecentCommunityPosts(res.posts || []);
    } catch (err: any) {
      showError(err.message || 'No se pudieron cargar las publicaciones recientes.');
    } finally {
      setLoadingRecentPosts(false);
    }
  };

  const loadBotInteractionHistory = async () => {
    try {
      const res = await apiFetch<{ batches: BotInteractionBatchItem[] }>('/api/admin/bot-interactions/history');
      setBiHistory(res.batches || []);
    } catch {
      // Ignore
    }
  };

  const loadTargetUserPosts = async (userId: number) => {
    try {
      const res = await apiFetch<{ posts: PostItem[] }>(`/api/admin/users/${userId}/posts`);
      setBiTargetPosts(res.posts || []);
    } catch {
      setBiTargetPosts([]);
    }
  };

  const loadPostBotInspector = async (postId: number) => {
    try {
      const res = await apiFetch<{
        likedByBots: PublicUser[];
        repostedByBots: PublicUser[];
        likesCount: number;
        repostsCount: number;
        botLikesBoost?: number;
        botRepostsBoost?: number;
      }>(`/api/admin/posts/${postId}/bot-interactions`);
      setBiPostInspector(res);
    } catch {
      setBiPostInspector(null);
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
          { id: 'bots_official' as const, label: 'Gestión de cuentas BOT', icon: Bot },
          { id: 'bot_interactions' as const, label: 'Interacciones BOT', icon: Sparkles },
          { id: 'mailbox_reports' as const, label: 'Buzón y Reportes', icon: Inbox },
          { id: 'rules_logs' as const, label: 'Reglas y Registros', icon: ScrollText },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                if (t.id === 'bot_interactions') {
                  loadBotInteractionHistory();
                  if (recentCommunityPosts.length === 0) loadRecentCommunityPosts();
                }
              }}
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
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 safe-pt safe-pb-keyboard">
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
                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] overflow-hidden text-xs"
              >
                {user.coverUrl && (
                  <div className="h-16 w-full relative overflow-hidden">
                    <img src={resolveMediaUrl(user.coverUrl)} alt="" className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-b from-transparent to-[#F7F5FC] dark:to-[#14131C]" />
                  </div>
                )}
                <div className="p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar user={user} size="sm" />
                      <div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-semibold">{user.alias}</span>
                          <VerificationBadge
                            badge={user.verificationBadge}
                            isVerified={user.isVerified}
                            isBot={user.isBot}
                            isOfficial={user.isOfficial}
                            size={13}
                          />
                          <span className="text-[#68617F]">@{user.username}</span>
                          {user.isOfficial && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EAF3FD] dark:bg-[#1B2C42] text-[#3B82F6] text-[10px] font-semibold">
                              Oficial
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#68617F]">
                          {config?.category || user.verificationCategory || 'Cuenta gestionada'} ·{' '}
                          {config?.purpose || user.bio || 'Sin descripción'} ·{' '}
                          <span className={config?.isActive !== false ? 'text-[#2D8A65] font-medium' : 'text-[#C84361] font-medium'}>
                            {config?.isActive !== false ? 'Activa' : 'Desactivada'}
                          </span>
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => openBotWorkspace(user, config, 'profile')}
                        className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold inline-flex items-center gap-1.5"
                      >
                        <Bot size={13} />
                        <span>Administrar bot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActingBot(user);
                          onClose();
                          onOpenProfile?.(user.username);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-[#191625] dark:bg-white text-white dark:text-[#191625] font-semibold inline-flex items-center gap-1"
                      >
                        <ExternalLink size={12} />
                        <span>Entrar como bot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftBotId(user.id)}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] font-medium"
                      >
                        Borrador rápido
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/bots/${user.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ isActive: config?.isActive === false }),
                          });
                          loadAll();
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]"
                      >
                        {config?.isActive !== false ? 'Desactivar' : 'Activar'}
                      </button>
                      {user.role !== 'owner' && user.username !== 'clouw' && (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              title: `Eliminar bot @${user.username}`,
                              message: 'Se eliminará permanentemente esta cuenta y todas sus publicaciones.',
                              confirmLabel: 'Eliminar bot',
                              onConfirm: async () => {
                                await apiFetch(`/api/admin/bots/${user.id}`, { method: 'DELETE' });
                                setConfirmAction(null);
                                showNotice(`Cuenta @${user.username} eliminada.`);
                                loadAll();
                              },
                            })
                          }
                          className="p-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361]"
                          title="Eliminar bot"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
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
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 safe-pt safe-pb-keyboard">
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

          {/* COMPLETE 4-TAB BOT WORKSPACE MODAL */}
          {botWorkspaceTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 safe-pt safe-pb-keyboard">
              <div className="w-full max-w-3xl rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] shadow-2xl max-h-[92vh] flex flex-col overflow-hidden">
                {/* Workspace Header */}
                <div className="px-4 sm:px-5 py-3.5 border-b border-[#E6E0F4] dark:border-[#242133] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <UserAvatar user={botWorkspaceTarget} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-sm font-bold truncate">{botWorkspaceTarget.alias}</h4>
                        <VerificationBadge
                          badge={botWorkspaceTarget.verificationBadge}
                          isVerified={botWorkspaceTarget.isVerified}
                          isBot={botWorkspaceTarget.isBot}
                          isOfficial={botWorkspaceTarget.isOfficial}
                          size={13}
                        />
                        <span className="text-xs text-[#68617F] truncate">@{botWorkspaceTarget.username}</span>
                      </div>
                      <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                        Control total de esta cuenta sin cerrar tu sesión de administradora
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const target = botWorkspaceTarget;
                        setActingBot(target);
                        setBotWorkspaceTarget(null);
                        onClose();
                        onOpenProfile?.(target.username);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <ExternalLink size={13} />
                      <span>Entrar a vista del bot</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBotWorkspaceTarget(null)}
                      className="p-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724]"
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>

                {/* Sub-tabs */}
                <div className="px-4 sm:px-5 py-2.5 border-b border-[#E6E0F4] dark:border-[#242133] flex gap-1.5 overflow-x-auto no-scrollbar shrink-0 text-xs">
                  {[
                    { id: 'profile' as const, label: 'Perfil, Insignias y Color', icon: Pencil },
                    { id: 'posts' as const, label: `Posts (${botPosts.length})`, icon: FileText },
                    {
                      id: 'stories_highlights_notes' as const,
                      label: `Historias, Destacados y Notas (${botStories.length})`,
                      icon: Layers,
                    },
                    { id: 'social_audit' as const, label: 'Seguidores, Comentarios e Interacciones', icon: Heart },
                  ].map((st) => {
                    const Icon = st.icon;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setBotWorkspaceTab(st.id);
                          if (st.id === 'social_audit' && recentCommunityPosts.length === 0) {
                            loadRecentCommunityPosts();
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold whitespace-nowrap shrink-0 transition-colors ${
                          botWorkspaceTab === st.id
                            ? 'bg-[#8B7EC8] text-white'
                            : 'bg-[#F7F5FC] dark:bg-[#191724] text-[#68617F] dark:text-[#A29BB8]'
                        }`}
                      >
                        <Icon size={13} />
                        <span>{st.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Body */}
                <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5 text-xs">
                  {loadingBotWorkspace ? (
                    <p className="py-12 text-center text-[#68617F]">Cargando workspace de @{botWorkspaceTarget.username}...</p>
                  ) : botWorkspaceTab === 'profile' && botProfileForm ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        try {
                          await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify(botProfileForm),
                          });
                          showNotice('Perfil y configuración del bot guardados.');
                          await loadAll();
                          await openBotWorkspace(botWorkspaceTarget, botProfileForm, 'profile');
                        } catch (err: any) {
                          showError(err.message);
                        }
                      }}
                      className="space-y-4"
                    >
                      {/* Seamless Cover + Overlapping Avatar Preview */}
                      <div className="relative pb-8">
                        <div className="relative h-36 w-full overflow-hidden rounded-2xl bg-gradient-to-br from-[#8B7EC8]/30 via-[#68A0E8]/25 to-[#F2B8C6]/35">
                          {botProfileForm.coverUrl && (
                            <img
                              src={resolveMediaUrl(botProfileForm.coverUrl)}
                              alt="Portada"
                              className="w-full h-full object-cover"
                            />
                          )}
                          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-white dark:from-[#14131C] to-transparent" />
                          <div className="absolute right-2.5 top-2.5 flex items-center gap-1.5">
                            <label className="px-2.5 py-1.5 rounded-xl bg-black/60 text-white text-[11px] font-semibold cursor-pointer inline-flex items-center gap-1">
                              <Crop size={12} />
                              <span>Subir/ajustar portada</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  setCropModal({
                                    open: true,
                                    mode: 'cover',
                                    target: 'bot_cover',
                                    file: f,
                                    url: '',
                                  });
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            {botProfileForm.coverUrl && (
                              <button
                                type="button"
                                onClick={() => setBotProfileForm({ ...botProfileForm, coverUrl: '' })}
                                className="px-2.5 py-1.5 rounded-xl bg-black/60 text-[#F6B3C3] text-[11px] font-semibold"
                              >
                                Quitar
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="absolute left-4 bottom-0 flex items-end gap-3">
                          <div className="relative">
                            <UserAvatar
                              user={{
                                username: botProfileForm.username,
                                alias: botProfileForm.alias,
                                avatarUrl: botProfileForm.avatarUrl,
                              }}
                              size="lg"
                            />
                            <label className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#8B7EC8] text-white flex items-center justify-center cursor-pointer shadow-md border-2 border-white dark:border-[#14131C]">
                              <Camera size={13} />
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  setCropModal({
                                    open: true,
                                    mode: 'avatar',
                                    target: 'bot_avatar',
                                    file: f,
                                    url: '',
                                  });
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>
                          {botProfileForm.avatarUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setCropModal({
                                  open: true,
                                  mode: 'avatar',
                                  target: 'bot_avatar',
                                  file: null,
                                  url: resolveMediaUrl(botProfileForm.avatarUrl),
                                })
                              }
                              className="mb-1 px-2.5 py-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Crop size={11} />
                              <span>Reencuadrar avatar</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">@usuario del bot</label>
                          <input
                            type="text"
                            required
                            value={botProfileForm.username}
                            onChange={(e) =>
                              setBotProfileForm({
                                ...botProfileForm,
                                username: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''),
                              })
                            }
                            className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold mb-1">Nombre visible</label>
                          <input
                            type="text"
                            required
                            value={botProfileForm.alias}
                            onChange={(e) => setBotProfileForm({ ...botProfileForm, alias: e.target.value })}
                            className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold mb-1">Biografía (soporta emojis del teclado)</label>
                        <textarea
                          rows={3}
                          value={botProfileForm.bio}
                          onChange={(e) => setBotProfileForm({ ...botProfileForm, bio: e.target.value })}
                          placeholder="Descripción y biografía del bot..."
                          className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3"
                        />
                      </div>

                      {/* Profile Links */}
                      <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2">
                        <p className="text-[11px] font-semibold">Enlaces del perfil ({botProfileForm.links.length}/5)</p>
                        {botProfileForm.links.map((lk, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-2 bg-white dark:bg-[#14131C] px-3 py-1.5 rounded-xl">
                            <div className="min-w-0 truncate">
                              <span className="font-semibold">{lk.label}: </span>
                              <span className="text-[#8B7EC8]">{lk.url}</span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setBotProfileForm({
                                  ...botProfileForm,
                                  links: botProfileForm.links.filter((_, i) => i !== idx),
                                })
                              }
                              className="text-[#C84361] shrink-0"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        ))}
                        {botProfileForm.links.length < 5 && (
                          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                            <input
                              type="text"
                              value={newBotLinkLabel}
                              onChange={(e) => setNewBotLinkLabel(e.target.value)}
                              placeholder="Etiqueta (ej. Portafolio)"
                              className="sm:col-span-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5"
                            />
                            <input
                              type="url"
                              value={newBotLinkUrl}
                              onChange={(e) => setNewBotLinkUrl(e.target.value)}
                              placeholder="https://..."
                              className="sm:col-span-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!newBotLinkUrl.trim()) return;
                                setBotProfileForm({
                                  ...botProfileForm,
                                  links: [
                                    ...botProfileForm.links,
                                    { label: newBotLinkLabel.trim() || 'Enlace', url: newBotLinkUrl.trim() },
                                  ],
                                });
                                setNewBotLinkLabel('');
                                setNewBotLinkUrl('');
                              }}
                              className="rounded-xl bg-[#8B7EC8] text-white font-semibold py-1.5 px-3"
                            >
                              Agregar
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Verification Badges & Profile Color/Theme */}
                      <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-3">
                        <p className="text-[11px] font-bold flex items-center gap-1.5">
                          <BadgeCheck size={13} className="text-[#8B7EC8]" />
                          <span>Insignias, verificación y personalización visual</span>
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <div>
                            <label className="block text-[11px] font-semibold mb-1">Insignia visible</label>
                            <select
                              value={botProfileForm.verificationBadge}
                              onChange={(e) => {
                                const val = e.target.value as VerificationBadgeType;
                                setBotProfileForm({
                                  ...botProfileForm,
                                  verificationBadge: val,
                                  isVerified: val !== 'none',
                                });
                              }}
                              className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            >
                              <option value="none">Sin insignia</option>
                              <option value="bot">Insignia Bot</option>
                              <option value="official">Insignia Oficial</option>
                              <option value="verified">Insignia Verificada</option>
                              <option value="founder">Insignia Fundadora</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold mb-1">Etiqueta de verificación</label>
                            <input
                              type="text"
                              value={botProfileForm.verificationCategory}
                              onChange={(e) =>
                                setBotProfileForm({ ...botProfileForm, verificationCategory: e.target.value })
                              }
                              placeholder="Ej. Noticias CLOUW, Oficial"
                              className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            />
                          </div>
                        </div>
                        <div className="space-y-1.5">
                          <p className="text-[11px] font-semibold flex items-center gap-1.5">
                            <Palette size={12} className="text-[#8B7EC8]" />
                            <span>Color de acento y tema del perfil</span>
                          </p>
                          <div className="flex flex-wrap items-center gap-2">
                            {['#8B7EC8', '#3B82F6', '#EC4899', '#34D399', '#F59E0B', '#6366F1'].map((hex) => (
                              <button
                                key={hex}
                                type="button"
                                onClick={() => setBotProfileForm({ ...botProfileForm, profileAccentColor: hex })}
                                className={`w-6 h-6 rounded-full border-2 ${
                                  botProfileForm.profileAccentColor === hex
                                    ? 'border-[#191625] dark:border-white scale-110'
                                    : 'border-transparent'
                                }`}
                                style={{ backgroundColor: hex }}
                                aria-label={`Color ${hex}`}
                              />
                            ))}
                            <input
                              type="color"
                              value={botProfileForm.profileAccentColor}
                              onChange={(e) =>
                                setBotProfileForm({ ...botProfileForm, profileAccentColor: e.target.value })
                              }
                              className="w-7 h-7 rounded border-0 bg-transparent cursor-pointer"
                            />
                            <select
                              value={botProfileForm.profileTheme}
                              onChange={(e) => setBotProfileForm({ ...botProfileForm, profileTheme: e.target.value })}
                              className="ml-auto rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5"
                            >
                              <option value="default">Tema: Base</option>
                              <option value="lavender">Tema: Lavanda</option>
                              <option value="sky">Tema: Cielo</option>
                              <option value="rose">Tema: Rosa</option>
                              <option value="midnight">Tema: Noche</option>
                            </select>
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={botProfileForm.category}
                          onChange={(e) => setBotProfileForm({ ...botProfileForm, category: e.target.value })}
                          placeholder="Categoría"
                          className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                        />
                        <input
                          type="text"
                          value={botProfileForm.purpose}
                          onChange={(e) => setBotProfileForm({ ...botProfileForm, purpose: e.target.value })}
                          placeholder="Función"
                          className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                        />
                      </div>

                      <input
                        type="text"
                        value={botProfileForm.behavior}
                        onChange={(e) => setBotProfileForm({ ...botProfileForm, behavior: e.target.value })}
                        placeholder="Comportamiento"
                        className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                      />

                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={botProfileForm.isActive}
                            onChange={(e) => setBotProfileForm({ ...botProfileForm, isActive: e.target.checked })}
                          />
                          <span>Cuenta activa</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={botProfileForm.isVerified}
                            onChange={(e) => setBotProfileForm({ ...botProfileForm, isVerified: e.target.checked })}
                          />
                          <span>Verificada</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={botProfileForm.autoReplyEnabled}
                            onChange={(e) => setBotProfileForm({ ...botProfileForm, autoReplyEnabled: e.target.checked })}
                          />
                          <span>Activar respuesta automática en mensajes directos</span>
                        </label>
                      </div>

                      <textarea
                        rows={2}
                        value={botProfileForm.autoReplyTemplate}
                        onChange={(e) => setBotProfileForm({ ...botProfileForm, autoReplyTemplate: e.target.value })}
                        placeholder="Mensaje de respuesta automática..."
                        className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                      />

                      <button type="submit" className="w-full py-2.5 rounded-xl bg-[#8B7EC8] text-white font-semibold">
                        Guardar perfil y configuración del bot
                      </button>
                    </form>
                  ) : botWorkspaceTab === 'posts' ? (
                    <div className="space-y-5">
                      {/* Create Multi-Media Post / Draft as Bot */}
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (botPostMediaItems.length === 0) return;
                          try {
                            await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/posts`, {
                              method: 'POST',
                              body: JSON.stringify({
                                mediaItems: botPostMediaItems,
                                caption: botPostCaption,
                                location: botPostLocation,
                                visibility: botPostVisibility,
                                allowComments: botPostAllowComments,
                                allowReposts: botPostAllowReposts,
                                status: botPostStatus,
                                ...(botPostMusic || {}),
                              }),
                            });
                            setBotPostMediaItems([]);
                            setBotPostCaption('');
                            setBotPostLocation('');
                            setBotPostMusic(null);
                            showNotice('Publicación del bot guardada.');
                            await loadAll();
                            await openBotWorkspace(botWorkspaceTarget, undefined, 'posts');
                          } catch (err: any) {
                            showError(err.message);
                          }
                        }}
                        className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold">Crear publicación o borrador para @{botWorkspaceTarget.username}</p>
                          <label className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white cursor-pointer inline-flex items-center gap-1.5 font-semibold">
                            <ImagePlus size={13} />
                            <span>Agregar fotos/videos ({botPostMediaItems.length}/10)</span>
                            <input
                              type="file"
                              accept="image/*,video/*"
                              multiple
                              className="hidden"
                              onChange={async (e) => {
                                const files = Array.from(e.target.files || []).slice(0, 10 - botPostMediaItems.length);
                                for (const f of files) {
                                  const res = await uploadMediaFile(f);
                                  setBotPostMediaItems((prev) => [
                                    ...prev,
                                    { url: res.url, mediaType: res.mediaType === 'video' ? 'video' : 'image', altText: '' },
                                  ]);
                                }
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </div>

                        {botPostMediaItems.length > 0 && (
                          <div className="space-y-2">
                            {botPostMediaItems.map((m, idx) => (
                              <div key={idx} className="flex items-center gap-2.5 bg-white dark:bg-[#14131C] p-2 rounded-xl border border-[#E6E0F4] dark:border-[#2A2738]">
                                {m.mediaType === 'video' ? (
                                  <video src={resolveMediaUrl(m.url)} className="w-12 h-12 rounded-lg object-cover bg-black shrink-0" />
                                ) : (
                                  <img src={resolveMediaUrl(m.url)} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0" />
                                )}
                                <input
                                  type="text"
                                  value={m.altText || ''}
                                  onChange={(e) =>
                                    setBotPostMediaItems((prev) =>
                                      prev.map((item, i) => (i === idx ? { ...item, altText: e.target.value } : item))
                                    )
                                  }
                                  placeholder="Texto alternativo (opcional)"
                                  className="flex-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] px-2.5 py-1.5 text-[11px]"
                                />
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() =>
                                      setBotPostMediaItems((prev) => {
                                        const arr = [...prev];
                                        [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                                        return arr;
                                      })
                                    }
                                    className="p-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] disabled:opacity-40"
                                  >
                                    <ArrowUp size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === botPostMediaItems.length - 1}
                                    onClick={() =>
                                      setBotPostMediaItems((prev) => {
                                        const arr = [...prev];
                                        [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                                        return arr;
                                      })
                                    }
                                    className="p-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] disabled:opacity-40"
                                  >
                                    <ArrowDown size={12} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBotPostMediaItems((prev) => prev.filter((_, i) => i !== idx))}
                                    className="p-1 rounded-lg bg-[#FFF1F4] text-[#C84361]"
                                  >
                                    <X size={12} />
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        <textarea
                          rows={3}
                          value={botPostCaption}
                          onChange={(e) => setBotPostCaption(e.target.value)}
                          placeholder="Descripción (soporta #hashtags, @menciones y emojis)..."
                          className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                        />

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={botPostLocation}
                            onChange={(e) => setBotPostLocation(e.target.value)}
                            placeholder="Ubicación (opcional)"
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                          <select
                            value={botPostVisibility}
                            onChange={(e) => setBotPostVisibility(e.target.value as any)}
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value="everyone">Visible: Todos</option>
                            <option value="followers">Visible: Seguidores</option>
                            <option value="close_friends">Visible: Mejores Amigos</option>
                          </select>
                          <select
                            value={botPostStatus}
                            onChange={(e) => setBotPostStatus(e.target.value as 'published' | 'draft')}
                            className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value="published">Publicar en feed</option>
                            <option value="draft">Guardar como borrador</option>
                          </select>
                        </div>

                        <div className="flex flex-wrap gap-4">
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={botPostAllowComments}
                              onChange={(e) => setBotPostAllowComments(e.target.checked)}
                            />
                            <span>Permitir comentarios</span>
                          </label>
                          <label className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={botPostAllowReposts}
                              onChange={(e) => setBotPostAllowReposts(e.target.checked)}
                            />
                            <span>Permitir reposts</span>
                          </label>
                        </div>

                        <MusicFragmentPicker value={botPostMusic} onChange={setBotPostMusic} compact />

                        <button
                          type="submit"
                          disabled={botPostMediaItems.length === 0}
                          className="w-full py-2.5 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                        >
                          {botPostStatus === 'published' ? 'Publicar como bot' : 'Guardar borrador'}
                        </button>
                      </form>

                      {/* Existing Bot Posts & Drafts */}
                      <div className="space-y-3">
                        <h5 className="font-semibold">Publicaciones y borradores existentes ({botPosts.length})</h5>
                        {botPosts.length === 0 ? (
                          <p className="text-center py-6 text-[#68617F]">Este bot aún no tiene publicaciones.</p>
                        ) : (
                          botPosts.map((p) => {
                            const isEditing = editingBotPost?.id === p.id;
                            return (
                              <div
                                key={p.id}
                                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2.5"
                              >
                                {isEditing && editingBotPost ? (
                                  <div className="space-y-3">
                                    <div className="flex items-center justify-between">
                                      <p className="font-semibold">Editando publicación #{p.id}</p>
                                      <label className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer text-[11px]">
                                        <span>+ Agregar medio</span>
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
                                                ? {
                                                    ...prev,
                                                    mediaItems: [
                                                      ...prev.mediaItems,
                                                      { url: res.url, mediaType: res.mediaType === 'video' ? 'video' : 'image', altText: '' },
                                                    ],
                                                  }
                                                : null
                                            );
                                            e.target.value = '';
                                          }}
                                        />
                                      </label>
                                    </div>
                                    <div className="flex gap-2 overflow-x-auto pb-1">
                                      {editingBotPost.mediaItems.map((m, idx) => (
                                        <div key={idx} className="relative shrink-0">
                                          {m.mediaType === 'video' ? (
                                            <video src={resolveMediaUrl(m.url)} className="w-16 h-16 rounded-xl object-cover bg-black" />
                                          ) : (
                                            <img src={resolveMediaUrl(m.url)} alt="" className="w-16 h-16 rounded-xl object-cover" />
                                          )}
                                          {editingBotPost.mediaItems.length > 1 && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setEditingBotPost((prev) =>
                                                  prev
                                                    ? { ...prev, mediaItems: prev.mediaItems.filter((_, i) => i !== idx) }
                                                    : null
                                                )
                                              }
                                              className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-[#C84361] text-white flex items-center justify-center"
                                            >
                                              <X size={10} />
                                            </button>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                    <textarea
                                      rows={3}
                                      value={editingBotPost.caption}
                                      onChange={(e) => setEditingBotPost({ ...editingBotPost, caption: e.target.value })}
                                      className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                                    />
                                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                      <input
                                        type="text"
                                        value={editingBotPost.location}
                                        onChange={(e) => setEditingBotPost({ ...editingBotPost, location: e.target.value })}
                                        placeholder="Ubicación"
                                        className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5"
                                      />
                                      <select
                                        value={editingBotPost.visibility}
                                        onChange={(e) => setEditingBotPost({ ...editingBotPost, visibility: e.target.value as any })}
                                        className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5"
                                      >
                                        <option value="everyone">Todos</option>
                                        <option value="followers">Seguidores</option>
                                        <option value="close_friends">Mejores Amigos</option>
                                      </select>
                                      <select
                                        value={editingBotPost.status}
                                        onChange={(e) => setEditingBotPost({ ...editingBotPost, status: e.target.value as any })}
                                        className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5"
                                      >
                                        <option value="published">Publicado</option>
                                        <option value="draft">Borrador</option>
                                        <option value="archived">Archivado</option>
                                      </select>
                                    </div>
                                    <div className="flex flex-wrap gap-4">
                                      <label className="flex items-center gap-1.5">
                                        <input
                                          type="checkbox"
                                          checked={editingBotPost.allowComments}
                                          onChange={(e) =>
                                            setEditingBotPost({ ...editingBotPost, allowComments: e.target.checked })
                                          }
                                        />
                                        <span>Comentarios activos</span>
                                      </label>
                                      <label className="flex items-center gap-1.5">
                                        <input
                                          type="checkbox"
                                          checked={editingBotPost.allowReposts}
                                          onChange={(e) =>
                                            setEditingBotPost({ ...editingBotPost, allowReposts: e.target.checked })
                                          }
                                        />
                                        <span>Reposts activos</span>
                                      </label>
                                    </div>
                                    <MusicFragmentPicker
                                      value={editingBotPost.music}
                                      onChange={(next) => setEditingBotPost({ ...editingBotPost, music: next })}
                                      compact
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
                                          try {
                                            await apiFetch(`/api/admin/posts/${p.id}`, {
                                              method: 'PATCH',
                                              body: JSON.stringify({
                                                caption: editingBotPost.caption,
                                                location: editingBotPost.location,
                                                mediaItems: editingBotPost.mediaItems,
                                                visibility: editingBotPost.visibility,
                                                allowComments: editingBotPost.allowComments,
                                                allowReposts: editingBotPost.allowReposts,
                                                status: editingBotPost.status,
                                                ...(editingBotPost.music
                                                  ? editingBotPost.music
                                                  : {
                                                      musicTitle: null,
                                                      musicArtist: null,
                                                      musicPreviewUrl: null,
                                                      musicCoverUrl: null,
                                                    }),
                                              }),
                                            });
                                            setEditingBotPost(null);
                                            showNotice('Publicación del bot actualizada.');
                                            await loadAll();
                                            await openBotWorkspace(botWorkspaceTarget, undefined, 'posts');
                                          } catch (err: any) {
                                            showError(err.message);
                                          }
                                        }}
                                        className="px-4 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                                      >
                                        Guardar cambios
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="flex items-start justify-between gap-3">
                                    <div className="flex items-start gap-3 min-w-0 flex-1">
                                      {p.mediaType === 'video' ? (
                                        <video src={resolveMediaUrl(p.mediaUrl)} className="w-16 h-16 rounded-xl object-cover bg-black shrink-0" />
                                      ) : (
                                        <img src={resolveMediaUrl(p.mediaUrl)} alt="" className="w-16 h-16 rounded-xl object-cover shrink-0" />
                                      )}
                                      <div className="min-w-0 space-y-1 flex-1">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <span className="px-2 py-0.5 rounded-md bg-[#8B7EC8]/15 text-[#8B7EC8] text-[10px] font-semibold">
                                            {p.status === 'draft' ? 'Borrador' : p.status === 'archived' ? 'Archivado' : 'Publicado'}
                                          </span>
                                          {p.visibility === 'close_friends' && (
                                            <span className="px-2 py-0.5 rounded-md bg-[#E3F7F0] text-[#126E4D] text-[10px] font-semibold">
                                              Mejores Amigos
                                            </span>
                                          )}
                                          {Array.isArray(p.mediaItems) && p.mediaItems.length > 1 && (
                                            <span className="text-[10px] text-[#68617F]">{p.mediaItems.length} archivos</span>
                                          )}
                                        </div>
                                        <p className="text-xs break-words">{p.caption || '(Sin texto)'}</p>
                                        {p.musicTitle && (
                                          <div className="pt-0.5">
                                            <MusicBadgePlayer
                                              title={p.musicTitle}
                                              artist={p.musicArtist}
                                              previewUrl={p.musicPreviewUrl}
                                              coverUrl={p.musicCoverUrl}
                                              startSec={p.musicStartSec}
                                              durationSec={p.musicDurationSec}
                                            />
                                          </div>
                                        )}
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
                                            location: p.location || '',
                                            mediaItems:
                                              Array.isArray(p.mediaItems) && p.mediaItems.length > 0
                                                ? p.mediaItems
                                                : [{ url: p.mediaUrl, mediaType: p.mediaType, altText: '' }],
                                            visibility: p.visibility || 'everyone',
                                            allowComments: p.allowComments !== false,
                                            allowReposts: p.allowReposts !== false,
                                            status: (p.status as any) || 'published',
                                            music: p.musicTitle
                                              ? {
                                                  musicTitle: p.musicTitle,
                                                  musicArtist: p.musicArtist || '',
                                                  musicPreviewUrl: p.musicPreviewUrl || '',
                                                  musicCoverUrl: p.musicCoverUrl || '',
                                                  musicStartSec: p.musicStartSec || 0,
                                                  musicDurationSec: p.musicDurationSec || 15,
                                                }
                                              : null,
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
                                            await loadAll();
                                            await openBotWorkspace(botWorkspaceTarget, undefined, 'posts');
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
                                              await loadAll();
                                              await openBotWorkspace(botWorkspaceTarget, undefined, 'posts');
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
                          })
                        )}
                      </div>
                    </div>
                  ) : botWorkspaceTab === 'stories_highlights_notes' ? (
                    <div className="space-y-6">
                      {/* 1. STORIES */}
                      <section className="space-y-3">
                        <h5 className="font-bold flex items-center gap-1.5">
                          <Camera size={14} className="text-[#8B7EC8]" />
                          <span>Historias de @{botWorkspaceTarget.username} ({botStories.length})</span>
                        </h5>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!botStoryMedia) return;
                            try {
                              await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/stories`, {
                                method: 'POST',
                                body: JSON.stringify({
                                  mediaUrl: botStoryMedia,
                                  mediaType: botStoryMediaType,
                                  caption: botStoryCaption,
                                  location: botStoryLocation,
                                  hashtags: botStoryHashtags,
                                  hours: botStoryHours,
                                  visibility: botStoryVisibility,
                                  ...(botStoryMusic || {}),
                                }),
                              });
                              setBotStoryMedia('');
                              setBotStoryCaption('');
                              setBotStoryLocation('');
                              setBotStoryHashtags('');
                              setBotStoryMusic(null);
                              showNotice('Historia del bot publicada.');
                              await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                            } catch (err: any) {
                              showError(err.message);
                            }
                          }}
                          className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer inline-flex items-center gap-1.5">
                              <ImagePlus size={14} className="text-[#8B7EC8]" />
                              <span>{botStoryMedia ? 'Archivo listo' : 'Subir foto o video'}</span>
                              <input
                                type="file"
                                accept="image/*,video/*"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const res = await uploadMediaFile(f);
                                  setBotStoryMedia(res.url);
                                  setBotStoryMediaType(res.mediaType === 'video' ? 'video' : 'image');
                                }}
                              />
                            </label>
                            <select
                              value={botStoryHours}
                              onChange={(e) => setBotStoryHours(Number(e.target.value))}
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            >
                              <option value={6}>6 horas</option>
                              <option value={12}>12 horas</option>
                              <option value={24}>24 horas</option>
                              <option value={48}>48 horas</option>
                            </select>
                            <select
                              value={botStoryVisibility}
                              onChange={(e) => setBotStoryVisibility(e.target.value as any)}
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            >
                              <option value="followers">Todos los seguidores</option>
                              <option value="close_friends">Solo Mejores Amigos</option>
                            </select>
                          </div>
                          <input
                            type="text"
                            value={botStoryCaption}
                            onChange={(e) => setBotStoryCaption(e.target.value)}
                            placeholder="Texto en la historia (opcional)"
                            className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={botStoryLocation}
                              onChange={(e) => setBotStoryLocation(e.target.value)}
                              placeholder="Ubicación"
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            />
                            <input
                              type="text"
                              value={botStoryHashtags}
                              onChange={(e) => setBotStoryHashtags(e.target.value)}
                              placeholder="#etiquetas"
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            />
                          </div>
                          <MusicFragmentPicker value={botStoryMusic} onChange={setBotStoryMusic} compact />
                          <button
                            type="submit"
                            disabled={!botStoryMedia}
                            className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                          >
                            Publicar historia del bot
                          </button>
                        </form>

                        {botStories.length > 0 && (
                          <div className="space-y-2">
                            {botStories.map((st) => (
                              <div
                                key={st.id}
                                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  {st.mediaType === 'video' ? (
                                    <video src={resolveMediaUrl(st.mediaUrl)} className="w-11 h-14 rounded-xl object-cover bg-black shrink-0" />
                                  ) : (
                                    <img src={resolveMediaUrl(st.mediaUrl)} alt="" className="w-11 h-14 rounded-xl object-cover shrink-0" />
                                  )}
                                  <div className="min-w-0 space-y-0.5">
                                    <p className="font-medium truncate">
                                      {st.caption || 'Historia visual'}{' '}
                                      {st.visibility === 'close_friends' && (
                                        <span className="text-[10px] text-[#126E4D] font-semibold">· Mejores Amigos</span>
                                      )}
                                    </p>
                                    {st.musicTitle && (
                                      <MusicBadgePlayer
                                        title={st.musicTitle}
                                        artist={st.musicArtist}
                                        previewUrl={st.musicPreviewUrl}
                                        coverUrl={st.musicCoverUrl}
                                        startSec={st.musicStartSec}
                                        durationSec={st.musicDurationSec}
                                      />
                                    )}
                                    <p className="text-[10px] text-[#68617F]">
                                      Expira: {new Date(st.expiresAt).toLocaleString('es-ES')}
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
                                        await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                                      },
                                    })
                                  }
                                  className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] shrink-0"
                                >
                                  Eliminar
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* 2. HIGHLIGHTS (Create & Edit) */}
                      <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#242133]">
                        <div className="flex items-center justify-between">
                          <h5 className="font-bold flex items-center gap-1.5">
                            <Star size={14} className="text-[#8B7EC8]" />
                            <span>Historias destacadas ({botHighlights.length})</span>
                          </h5>
                          {editingBotHlId && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingBotHlId(null);
                                setBotHlTitle('');
                                setBotHlCover('');
                                setBotHlStoryIds([]);
                                setBotHlVisibility('public');
                                setBotHlMusic(null);
                              }}
                              className="text-[11px] font-semibold text-[#C84361]"
                            >
                              Cancelar edición
                            </button>
                          )}
                        </div>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            if (!botHlTitle.trim() || !botHlCover) return;
                            try {
                              const payload = {
                                title: botHlTitle,
                                coverUrl: botHlCover,
                                storyIds: botHlStoryIds,
                                visibility: botHlVisibility,
                                ...(botHlMusic || {}),
                              };
                              if (editingBotHlId) {
                                await apiFetch(`/api/admin/highlights/${editingBotHlId}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify(payload),
                                });
                                showNotice('Destacado del bot actualizado.');
                              } else {
                                await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/highlights`, {
                                  method: 'POST',
                                  body: JSON.stringify(payload),
                                });
                                showNotice('Destacado del bot creado.');
                              }
                              setEditingBotHlId(null);
                              setBotHlTitle('');
                              setBotHlCover('');
                              setBotHlStoryIds([]);
                              setBotHlVisibility('public');
                              setBotHlMusic(null);
                              await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                            } catch (err: any) {
                              showError(err.message);
                            }
                          }}
                          className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input
                              type="text"
                              required
                              value={botHlTitle}
                              onChange={(e) => setBotHlTitle(e.target.value)}
                              placeholder="Nombre del destacado"
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            />
                            <select
                              value={botHlVisibility}
                              onChange={(e) => setBotHlVisibility(e.target.value as any)}
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                            >
                              <option value="public">Público</option>
                              <option value="close_friends">Mejores Amigos</option>
                              <option value="custom">Personalizado</option>
                            </select>
                          </div>

                          <div className="flex items-center gap-3">
                            {botHlCover && (
                              <img src={resolveMediaUrl(botHlCover)} alt="" className="w-12 h-12 rounded-full object-cover border border-[#8B7EC8]" />
                            )}
                            <label className="px-3 py-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer inline-flex items-center gap-1.5">
                              <Crop size={13} className="text-[#8B7EC8]" />
                              <span>{botHlCover ? 'Cambiar y recortar portada' : 'Subir y recortar portada'}</span>
                              <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={(e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  setCropModal({
                                    open: true,
                                    mode: 'avatar',
                                    target: 'highlight_cover',
                                    file: f,
                                    url: '',
                                  });
                                  e.target.value = '';
                                }}
                              />
                            </label>
                          </div>

                          {botStories.length > 0 && (
                            <div className="space-y-1">
                              <p className="text-[11px] font-semibold">Incluir historias ({botHlStoryIds.length})</p>
                              <div className="flex gap-2 overflow-x-auto pb-1">
                                {botStories.map((st) => {
                                  const picked = botHlStoryIds.includes(st.id);
                                  return (
                                    <button
                                      key={st.id}
                                      type="button"
                                      onClick={() =>
                                        setBotHlStoryIds((prev) =>
                                          picked ? prev.filter((x) => x !== st.id) : [...prev, st.id]
                                        )
                                      }
                                      className={`relative w-12 h-16 rounded-xl overflow-hidden shrink-0 border-2 ${
                                        picked ? 'border-[#8B7EC8]' : 'border-transparent opacity-70'
                                      }`}
                                    >
                                      <img src={resolveMediaUrl(st.mediaUrl)} alt="" className="w-full h-full object-cover" />
                                      {picked && (
                                        <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#8B7EC8] text-white flex items-center justify-center">
                                          <Check size={10} />
                                        </span>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <MusicFragmentPicker value={botHlMusic} onChange={setBotHlMusic} compact />

                          <button
                            type="submit"
                            disabled={!botHlTitle.trim() || !botHlCover}
                            className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                          >
                            {editingBotHlId ? 'Guardar cambios del destacado' : 'Crear destacado'}
                          </button>
                        </form>

                        {botHighlights.length > 0 && (
                          <div className="space-y-2">
                            {botHighlights.map((hl) => (
                              <div
                                key={hl.id}
                                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5 flex items-center justify-between gap-3"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <img src={resolveMediaUrl(hl.coverUrl)} alt="" className="w-11 h-11 rounded-full object-cover shrink-0" />
                                  <div className="min-w-0">
                                    <p className="font-semibold truncate">{hl.title}</p>
                                    <p className="text-[10px] text-[#68617F]">
                                      {hl.stories?.length || 0} historias · {hl.visibility || 'public'}
                                    </p>
                                    {hl.musicTitle && (
                                      <MusicBadgePlayer
                                        title={hl.musicTitle}
                                        artist={hl.musicArtist}
                                        previewUrl={hl.musicPreviewUrl}
                                        coverUrl={hl.musicCoverUrl}
                                        startSec={hl.musicStartSec}
                                        durationSec={hl.musicDurationSec}
                                      />
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingBotHlId(hl.id);
                                      setBotHlTitle(hl.title);
                                      setBotHlCover(hl.coverUrl);
                                      setBotHlStoryIds((hl.stories || []).map((s) => s.id));
                                      setBotHlVisibility((hl.visibility as any) || 'public');
                                      setBotHlMusic(
                                        hl.musicTitle && hl.musicPreviewUrl
                                          ? {
                                              musicTitle: hl.musicTitle,
                                              musicArtist: hl.musicArtist || '',
                                              musicPreviewUrl: hl.musicPreviewUrl,
                                              musicCoverUrl: hl.musicCoverUrl || '',
                                              musicStartSec: hl.musicStartSec ?? 0,
                                              musicDurationSec: hl.musicDurationSec ?? 15,
                                            }
                                          : null
                                      );
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] inline-flex items-center gap-1"
                                  >
                                    <Pencil size={12} />
                                    <span>Editar</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiFetch(`/api/admin/highlights/${hl.id}`, { method: 'DELETE' });
                                      showNotice('Destacado eliminado.');
                                      await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                                    }}
                                    className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361]"
                                  >
                                    Eliminar
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </section>

                      {/* 3. NOTES (Photos + Animated GIFs + Music) */}
                      <section className="space-y-3 pt-4 border-t border-[#E6E0F4] dark:border-[#242133]">
                        <h5 className="font-bold flex items-center gap-1.5">
                          <Music size={14} className="text-[#8B7EC8]" />
                          <span>Nota activa del bot ({botNotes.length})</span>
                        </h5>
                        <form
                          onSubmit={async (e) => {
                            e.preventDefault();
                            const preset = NOTE_COLORS.find((c) => c.id === botNoteBg) || NOTE_COLORS[0];
                            try {
                              await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/notes`, {
                                method: 'POST',
                                body: JSON.stringify({
                                  content: botNoteContent,
                                  bgColor: botNoteBg,
                                  textColor: preset.text,
                                  fontStyle: botNoteFont,
                                  gifUrl: botNoteGif || null,
                                  mediaType: botNoteGif ? botNoteMediaType : null,
                                  hours: botNoteHours,
                                  ...(botNoteMusic || {}),
                                }),
                              });
                              setBotNoteContent('');
                              setBotNoteGif('');
                              setBotNoteMediaType('gif');
                              setShowBotNoteGifPicker(false);
                              setBotNoteMusic(null);
                              showNotice('Nota del bot publicada.');
                              await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                            } catch (err: any) {
                              showError(err.message);
                            }
                          }}
                          className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5"
                        >
                          <textarea
                            rows={2}
                            maxLength={140}
                            value={botNoteContent}
                            onChange={(e) => setBotNoteContent(e.target.value)}
                            placeholder="Texto breve de la nota (hasta 140 caracteres, soporta emojis)..."
                            className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5"
                          />
                          {botNoteGif && (
                            <div className="flex items-center gap-3 bg-white dark:bg-[#14131C] p-2 rounded-xl border border-[#E6E0F4] dark:border-[#2A2738]">
                              <img src={resolveMediaUrl(botNoteGif)} alt="Nota" className="w-12 h-12 rounded-lg object-cover" />
                              <span className="text-[11px] font-medium flex-1">
                                {botNoteMediaType === 'gif' ? 'GIF animado adjunto' : 'Foto adjunta'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setBotNoteGif('')}
                                className="text-[11px] text-[#C84361] font-semibold"
                              >
                                Quitar
                              </button>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] cursor-pointer inline-flex items-center gap-1.5 text-[11px] font-medium">
                              <ImagePlus size={13} className="text-[#8B7EC8]" />
                              <span>Subir foto o GIF</span>
                              <input
                                type="file"
                                accept="image/*,image/gif"
                                className="hidden"
                                onChange={async (e) => {
                                  const f = e.target.files?.[0];
                                  if (!f) return;
                                  const up = await uploadMediaFile(f);
                                  setBotNoteGif(up.url);
                                  setBotNoteMediaType(up.mediaType === 'gif' ? 'gif' : 'image');
                                  e.target.value = '';
                                }}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={async () => {
                                const next = !showBotNoteGifPicker;
                                setShowBotNoteGifPicker(next);
                                if (next) {
                                  const res = await apiFetch<{ gifs: any[] }>(
                                    `/api/gifs/search?q=${encodeURIComponent(botNoteGifQuery || 'clouds')}`
                                  );
                                  setBotNoteGifResults(res.gifs || []);
                                }
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px] font-bold"
                            >
                              Buscar GIF animado
                            </button>
                          </div>
                          {showBotNoteGifPicker && (
                            <div className="rounded-xl bg-white dark:bg-[#14131C] p-2.5 border border-[#E6E0F4] dark:border-[#2A2738] space-y-2">
                              <div className="flex gap-1.5">
                                <input
                                  type="text"
                                  value={botNoteGifQuery}
                                  onChange={(e) => setBotNoteGifQuery(e.target.value)}
                                  placeholder="Buscar GIF..."
                                  className="flex-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] px-2.5 py-1 text-xs"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await apiFetch<{ gifs: any[] }>(
                                      `/api/gifs/search?q=${encodeURIComponent(botNoteGifQuery || 'clouds')}`
                                    );
                                    setBotNoteGifResults(res.gifs || []);
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-[#8B7EC8] text-white text-xs font-semibold"
                                >
                                  Buscar
                                </button>
                              </div>
                              <div className="grid grid-cols-4 gap-1.5 max-h-32 overflow-y-auto">
                                {botNoteGifResults.map((g) => (
                                  <button
                                    key={g.id}
                                    type="button"
                                    onClick={() => {
                                      setBotNoteGif(g.url);
                                      setBotNoteMediaType('gif');
                                      setShowBotNoteGifPicker(false);
                                    }}
                                    className="aspect-square rounded-lg overflow-hidden"
                                  >
                                    <img src={g.previewUrl} alt="GIF" className="w-full h-full object-cover" />
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2">
                            {NOTE_COLORS.map((c) => (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => setBotNoteBg(c.id)}
                                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${
                                  botNoteBg === c.id ? 'border-[#8B7EC8] ring-2 ring-[#8B7EC8]/30' : 'border-transparent'
                                }`}
                                style={{ backgroundColor: c.bg, color: c.text }}
                              >
                                {c.label}
                              </button>
                            ))}
                            <select
                              value={botNoteFont}
                              onChange={(e) => setBotNoteFont(e.target.value as any)}
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5"
                            >
                              <option value="sans">Sans</option>
                              <option value="serif">Serif</option>
                              <option value="mono">Mono</option>
                              <option value="script">Script</option>
                            </select>
                            <select
                              value={botNoteHours}
                              onChange={(e) => setBotNoteHours(Number(e.target.value))}
                              className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5"
                            >
                              <option value={1}>1h</option>
                              <option value={6}>6h</option>
                              <option value={12}>12h</option>
                              <option value={24}>24h</option>
                            </select>
                          </div>
                          <MusicFragmentPicker value={botNoteMusic} onChange={setBotNoteMusic} compact />
                          <button type="submit" className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold">
                            Publicar nota del bot
                          </button>
                        </form>

                        {botNotes.map((n) => (
                          <div
                            key={n.id}
                            className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {n.gifUrl && (
                                <img src={resolveMediaUrl(n.gifUrl)} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" />
                              )}
                              <div className="min-w-0 space-y-1">
                                <p className="font-medium">{n.content || (n.mediaType === 'gif' ? 'GIF animado' : 'Foto en nota')}</p>
                                {n.musicTitle && (
                                  <MusicBadgePlayer
                                    title={n.musicTitle}
                                    artist={n.musicArtist}
                                    previewUrl={n.musicPreviewUrl}
                                    coverUrl={n.musicCoverUrl}
                                    startSec={n.musicStartSec}
                                    durationSec={n.musicDurationSec}
                                  />
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/notes/${n.id}`, { method: 'DELETE' });
                                showNotice('Nota del bot eliminada.');
                                await openBotWorkspace(botWorkspaceTarget, undefined, 'stories_highlights_notes');
                              }}
                              className="px-2.5 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] shrink-0"
                            >
                              Eliminar
                            </button>
                          </div>
                        ))}
                      </section>
                    </div>
                  ) : (
                    /* TAB 4: FOLLOWERS, COMMENTS, INTERACTIONS & AUDIT */
                    <div className="space-y-6">
                      {/* Follow & Follower Management with User Search */}
                      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5">
                          <p className="font-bold flex items-center gap-1.5">
                            <UserPlus size={14} className="text-[#8B7EC8]" />
                            <span>Hacer que @{botWorkspaceTarget.username} siga a alguien</span>
                          </p>
                          <div className="relative">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#68617F]" />
                            <input
                              type="text"
                              value={followUserQuery}
                              onChange={(e) => setFollowUserQuery(e.target.value)}
                              placeholder="Buscar cuenta CLOUW..."
                              className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] pl-8 pr-3 py-1.5 text-xs"
                            />
                          </div>
                          <select
                            value={followTargetUserId}
                            onChange={(e) => setFollowTargetUserId(Number(e.target.value))}
                            className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value={0}>Seleccionar cuenta...</option>
                            {usersList
                              .filter(
                                (u) =>
                                  u.id !== botWorkspaceTarget.id &&
                                  (!followUserQuery.trim() ||
                                    u.username.toLowerCase().includes(followUserQuery.toLowerCase()) ||
                                    u.alias.toLowerCase().includes(followUserQuery.toLowerCase()))
                              )
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  @{u.username} ({u.alias}) {u.isBot ? '· Bot' : ''}
                                </option>
                              ))}
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={!followTargetUserId}
                              onClick={async () => {
                                await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/follow-manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({ targetUserId: followTargetUserId, action: 'follow' }),
                                });
                                showNotice('Seguimiento automatizado agregado.');
                                await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                              }}
                              className="flex-1 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                            >
                              Seguir
                            </button>
                            <button
                              type="button"
                              disabled={!followTargetUserId}
                              onClick={async () => {
                                await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/follow-manage`, {
                                  method: 'POST',
                                  body: JSON.stringify({ targetUserId: followTargetUserId, action: 'unfollow' }),
                                });
                                showNotice('Seguimiento retirado.');
                                await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                              }}
                              className="flex-1 py-2 rounded-xl bg-[#FFF1F4] text-[#C84361] font-semibold disabled:opacity-50"
                            >
                              Dejar de seguir
                            </button>
                          </div>
                        </div>

                        <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-2.5">
                          <p className="font-bold flex items-center gap-1.5">
                            <Users size={14} className="text-[#8B7EC8]" />
                            <span>Asignar seguidor a @{botWorkspaceTarget.username}</span>
                          </p>
                          <div className="relative">
                            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#68617F]" />
                            <input
                              type="text"
                              value={followerUserQuery}
                              onChange={(e) => setFollowerUserQuery(e.target.value)}
                              placeholder="Buscar seguidor o bot..."
                              className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] pl-8 pr-3 py-1.5 text-xs"
                            />
                          </div>
                          <select
                            value={assignFollowerUserId}
                            onChange={(e) => setAssignFollowerUserId(Number(e.target.value))}
                            className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2"
                          >
                            <option value={0}>Seleccionar bot o cuenta...</option>
                            {usersList
                              .filter(
                                (u) =>
                                  u.id !== botWorkspaceTarget.id &&
                                  (!followerUserQuery.trim() ||
                                    u.username.toLowerCase().includes(followerUserQuery.toLowerCase()) ||
                                    u.alias.toLowerCase().includes(followerUserQuery.toLowerCase()))
                              )
                              .map((u) => (
                                <option key={u.id} value={u.id}>
                                  @{u.username} ({u.alias}) {u.isBot ? '· Bot' : ''}
                                </option>
                              ))}
                          </select>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              disabled={!assignFollowerUserId}
                              onClick={async () => {
                                await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/assign-follower`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    followerBotId: assignFollowerUserId,
                                    targetUserId: botWorkspaceTarget.id,
                                  }),
                                });
                                showNotice('Seguidor automatizado asignado.');
                                await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                              }}
                              className="flex-1 py-2 rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
                            >
                              Asignar seguidor
                            </button>
                            <button
                              type="button"
                              disabled={!assignFollowerUserId}
                              onClick={async () => {
                                await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/assign-follower`, {
                                  method: 'POST',
                                  body: JSON.stringify({
                                    followerBotId: assignFollowerUserId,
                                    targetUserId: botWorkspaceTarget.id,
                                    action: 'remove',
                                  }),
                                });
                                showNotice('Seguidor retirado.');
                                await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                              }}
                              className="flex-1 py-2 rounded-xl bg-[#FFF1F4] text-[#C84361] font-semibold disabled:opacity-50"
                            >
                              Quitar
                            </button>
                          </div>
                        </div>
                      </section>

                      {/* Current Followers & Following */}
                      <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2">
                          <p className="font-semibold">Seguidores ({botFollowers.length})</p>
                          {botFollowers.length === 0 ? (
                            <p className="text-[11px] text-[#68617F]">Sin seguidores aún.</p>
                          ) : (
                            <div className="space-y-1.5 max-h-44 overflow-y-auto">
                              {botFollowers.map((u) => (
                                <div key={u.id} className="flex items-center justify-between gap-2 bg-white dark:bg-[#14131C] p-2 rounded-xl">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <UserAvatar user={u} size="xs" />
                                    <div className="min-w-0">
                                      <p className="font-medium truncate">@{u.username}</p>
                                      {u.isBotInteraction && (
                                        <span className="text-[10px] text-[#8B7EC8] font-semibold">Automatizado</span>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/assign-follower`, {
                                        method: 'POST',
                                        body: JSON.stringify({
                                          followerBotId: u.id,
                                          targetUserId: botWorkspaceTarget.id,
                                          action: 'remove',
                                        }),
                                      });
                                      await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                                    }}
                                    className="p-1.5 rounded-lg text-[#C84361] hover:bg-[#FFF1F4]"
                                    title="Quitar seguidor"
                                  >
                                    <UserMinus size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2">
                          <p className="font-semibold">Siguiendo ({botFollowing.length})</p>
                          {botFollowing.length === 0 ? (
                            <p className="text-[11px] text-[#68617F]">No sigue a ninguna cuenta aún.</p>
                          ) : (
                            <div className="space-y-1.5 max-h-44 overflow-y-auto">
                              {botFollowing.map((u) => (
                                <div key={u.id} className="flex items-center justify-between gap-2 bg-white dark:bg-[#14131C] p-2 rounded-xl">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <UserAvatar user={u} size="xs" />
                                    <div className="min-w-0">
                                      <p className="font-medium truncate">@{u.username}</p>
                                      {u.isBotInteraction && (
                                        <span className="text-[10px] text-[#8B7EC8] font-semibold">Automatizado</span>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/follow-manage`, {
                                        method: 'POST',
                                        body: JSON.stringify({ targetUserId: u.id, action: 'unfollow' }),
                                      });
                                      await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                                    }}
                                    className="p-1.5 rounded-lg text-[#C84361] hover:bg-[#FFF1F4]"
                                    title="Dejar de seguir"
                                  >
                                    <UserMinus size={13} />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </section>

                      {/* Reply to Comments on Bot Posts */}
                      <section className="space-y-2.5 pt-3 border-t border-[#E6E0F4] dark:border-[#242133]">
                        <h5 className="font-bold flex items-center gap-1.5">
                          <MessageCircle size={14} className="text-[#8B7EC8]" />
                          <span>Responder comentarios en publicaciones de @{botWorkspaceTarget.username} ({botPostComments.length})</span>
                        </h5>
                        {botPostComments.length === 0 ? (
                          <p className="text-[11px] text-[#68617F]">Aún no hay comentarios en sus publicaciones.</p>
                        ) : (
                          <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                            {botPostComments.map((cm) => {
                              const draftKey = `reply_${cm.id}`;
                              return (
                                <div
                                  key={cm.id}
                                  className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5 space-y-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="font-semibold text-[11px]">
                                        @{cm.author?.username || 'usuario'} · Post #{cm.postId}
                                      </p>
                                      <p className="text-xs break-words">{cm.content}</p>
                                    </div>
                                  </div>
                                  <div className="flex gap-1.5">
                                    <input
                                      type="text"
                                      value={botCommentDrafts[draftKey] || ''}
                                      onChange={(e) =>
                                        setBotCommentDrafts((prev) => ({ ...prev, [draftKey]: e.target.value }))
                                      }
                                      placeholder={`Responder como @${botWorkspaceTarget.username}...`}
                                      className="flex-1 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5 text-xs"
                                    />
                                    <button
                                      type="button"
                                      disabled={!botCommentDrafts[draftKey]?.trim()}
                                      onClick={async () => {
                                        const text = (botCommentDrafts[draftKey] || '').trim();
                                        if (!text) return;
                                        await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/comments`, {
                                          method: 'POST',
                                          body: JSON.stringify({
                                            postId: cm.postId,
                                            parentCommentId: cm.id,
                                            content: text,
                                          }),
                                        });
                                        setBotCommentDrafts((prev) => ({ ...prev, [draftKey]: '' }));
                                        showNotice('Respuesta publicada como bot.');
                                        await openBotWorkspace(botWorkspaceTarget, undefined, 'social_audit');
                                      }}
                                      className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold disabled:opacity-50"
                                    >
                                      Responder
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>

                      {/* Bot Likes, Reposts & Comments on Community Posts */}
                      <section className="space-y-2.5 pt-3 border-t border-[#E6E0F4] dark:border-[#242133]">
                        <div className="flex items-center justify-between">
                          <h5 className="font-bold flex items-center gap-1.5">
                            <Heart size={14} className="text-[#C84361]" />
                            <span>Likes, Reposts y Comentarios de @{botWorkspaceTarget.username}</span>
                          </h5>
                          <button
                            type="button"
                            onClick={loadRecentCommunityPosts}
                            className="px-2.5 py-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px]"
                          >
                            {loadingRecentPosts ? 'Cargando...' : 'Actualizar lista'}
                          </button>
                        </div>
                        <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                          {recentCommunityPosts.map((rp) => {
                            const liked = botLikedPostIds.includes(rp.id);
                            const reposted = botRepostedPostIds.includes(rp.id);
                            const cKey = `post_${rp.id}`;
                            return (
                              <div
                                key={rp.id}
                                className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5 space-y-2"
                              >
                                <div className="flex items-center justify-between gap-3">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <img src={resolveMediaUrl(rp.mediaUrl)} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                                    <div className="min-w-0">
                                      <p className="font-semibold truncate">
                                        @{rp.author?.username || 'usuario'} · {rp.likesCount} likes · {rp.repostsCount} reposts
                                      </p>
                                      <p className="text-[11px] text-[#68617F] truncate">{rp.caption || '(Sin texto)'}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const res = await apiFetch<{ liked: boolean; likesCount: number }>(
                                          `/api/admin/bots/${botWorkspaceTarget.id}/likes`,
                                          { method: 'POST', body: JSON.stringify({ postId: rp.id }) }
                                        );
                                        setBotLikedPostIds((prev) =>
                                          res.liked ? [...new Set([...prev, rp.id])] : prev.filter((id) => id !== rp.id)
                                        );
                                        setRecentCommunityPosts((prev) =>
                                          prev.map((item) =>
                                            item.id === rp.id ? { ...item, likesCount: res.likesCount } : item
                                          )
                                        );
                                        showNotice(res.liked ? 'Like automatizado registrado.' : 'Like retirado.');
                                      }}
                                      className={`px-2.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1 ${
                                        liked
                                          ? 'bg-[#C84361] text-white'
                                          : 'bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]'
                                      }`}
                                    >
                                      <Heart size={12} fill={liked ? 'currentColor' : 'none'} />
                                      <span>{liked ? 'Con like' : 'Like'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        const res = await apiFetch<{ reposted: boolean; repostsCount: number }>(
                                          `/api/admin/bots/${botWorkspaceTarget.id}/reposts`,
                                          { method: 'POST', body: JSON.stringify({ postId: rp.id }) }
                                        );
                                        setBotRepostedPostIds((prev) =>
                                          res.reposted ? [...new Set([...prev, rp.id])] : prev.filter((id) => id !== rp.id)
                                        );
                                        setRecentCommunityPosts((prev) =>
                                          prev.map((item) =>
                                            item.id === rp.id ? { ...item, repostsCount: res.repostsCount } : item
                                          )
                                        );
                                        showNotice(res.reposted ? 'Repost automatizado registrado.' : 'Repost retirado.');
                                      }}
                                      className={`px-2.5 py-1.5 rounded-xl font-semibold inline-flex items-center gap-1 ${
                                        reposted
                                          ? 'bg-[#8B7EC8] text-white'
                                          : 'bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]'
                                      }`}
                                    >
                                      <Repeat2 size={12} />
                                      <span>{reposted ? 'Reposteado' : 'Repostear'}</span>
                                    </button>
                                  </div>
                                </div>
                                <div className="flex gap-1.5">
                                  <input
                                    type="text"
                                    value={botCommentDrafts[cKey] || ''}
                                    onChange={(e) =>
                                      setBotCommentDrafts((prev) => ({ ...prev, [cKey]: e.target.value }))
                                    }
                                    placeholder={`Comentar como @${botWorkspaceTarget.username}...`}
                                    className="flex-1 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1 text-xs"
                                  />
                                  <button
                                    type="button"
                                    disabled={!botCommentDrafts[cKey]?.trim()}
                                    onClick={async () => {
                                      const text = (botCommentDrafts[cKey] || '').trim();
                                      if (!text) return;
                                      await apiFetch(`/api/admin/bots/${botWorkspaceTarget.id}/comments`, {
                                        method: 'POST',
                                        body: JSON.stringify({ postId: rp.id, content: text }),
                                      });
                                      setBotCommentDrafts((prev) => ({ ...prev, [cKey]: '' }));
                                      showNotice('Comentario publicado como bot.');
                                    }}
                                    className="px-2.5 py-1 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold disabled:opacity-50"
                                  >
                                    Comentar
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>

                      {/* Bot Audit Logs & Global Automated Transparency */}
                      <section className="space-y-2 pt-3 border-t border-[#E6E0F4] dark:border-[#242133]">
                        <h5 className="font-bold flex items-center gap-1.5">
                          <History size={14} className="text-[#8B7EC8]" />
                          <span>Auditoría y transparencia de interacciones automatizadas</span>
                        </h5>
                        <div className="space-y-1.5 max-h-48 overflow-y-auto">
                          {(botLogs.length > 0 ? botLogs : globalBotInteractions?.logs || []).map((lg) => (
                            <div
                              key={lg.id}
                              className="flex items-center justify-between gap-2 py-2 px-3 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] text-[11px]"
                            >
                              <div className="min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-[#8B7EC8]/15 text-[#8B7EC8] font-semibold mr-1.5">
                                  Automatizado
                                </span>
                                <span className="font-semibold">{lg.action}</span>
                                {lg.details && <span className="text-[#68617F]"> · {lg.details}</span>}
                              </div>
                              <span className="text-[#68617F] shrink-0">
                                {new Date(lg.createdAt).toLocaleTimeString('es-ES')}
                              </span>
                            </div>
                          ))}
                          {botLogs.length === 0 && (!globalBotInteractions?.logs || globalBotInteractions.logs.length === 0) && (
                            <p className="text-[11px] text-[#68617F]">Sin registros automatizados recientes.</p>
                          )}
                        </div>
                      </section>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Image Cropper Modal for Bot Avatar / Cover / Highlight Cover */}
          <ImageCropModal
            open={cropModal.open}
            mode={cropModal.mode}
            initialFile={cropModal.file}
            initialUrl={cropModal.url}
            onClose={() => setCropModal({ open: false, mode: 'avatar', target: 'bot_avatar', file: null, url: '' })}
            onSaved={(uploadedUrl) => {
              if (cropModal.target === 'bot_avatar') {
                setBotProfileForm((prev) => (prev ? { ...prev, avatarUrl: uploadedUrl } : prev));
              } else if (cropModal.target === 'bot_cover') {
                setBotProfileForm((prev) => (prev ? { ...prev, coverUrl: uploadedUrl } : prev));
              } else if (cropModal.target === 'highlight_cover') {
                setBotHlCover(uploadedUrl);
              }
              setCropModal({ open: false, mode: 'avatar', target: 'bot_avatar', file: null, url: '' });
              showNotice('Imagen recortada lista. Guarda los cambios para aplicarla.');
            }}
          />

          {/* Bot Draft Modal */}
          {draftBotId && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 safe-pt safe-pb-keyboard">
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

      {/* TAB 3B: INTERACCIONES BOT (Dedicated Seguidores, Likes, Reposts & Historial) */}
      {tab === 'bot_interactions' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold flex items-center gap-1.5">
                <Sparkles size={16} className="text-[#8B7EC8]" />
                <span>Interacciones BOT</span>
              </h3>
              <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-0.5">
                Administra seguidores, likes y reposts con cuentas bot seleccionadas o por cantidad, y revierte cualquier lote en un clic.
              </p>
            </div>
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar text-xs">
              {[
                { id: 'follow' as const, label: 'Seguidores', icon: UserPlus },
                { id: 'like' as const, label: 'Likes', icon: Heart },
                { id: 'repost' as const, label: 'Reposts', icon: Repeat2 },
                { id: 'history' as const, label: `Historial (${biHistory.length})`, icon: History },
              ].map((st) => {
                const Icon = st.icon;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setBiSubTab(st.id);
                      if (st.id === 'history') loadBotInteractionHistory();
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl font-semibold whitespace-nowrap ${
                      biSubTab === st.id
                        ? 'bg-[#8B7EC8] text-white'
                        : 'bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    <Icon size={13} />
                    <span>{st.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {biSubTab === 'history' ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#68617F]">Lotes registrados ({biHistory.length})</h4>
                <button
                  type="button"
                  onClick={loadBotInteractionHistory}
                  className="px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium"
                >
                  Actualizar historial
                </button>
              </div>
              {biHistory.length === 0 ? (
                <div className="py-10 text-center rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] text-xs text-[#68617F]">
                  No hay lotes de interacciones BOT registrados aún.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {biHistory.map((batch) => (
                    <div
                      key={batch.id}
                      className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        {batch.targetPost?.mediaUrl ? (
                          <img src={resolveMediaUrl(batch.targetPost.mediaUrl)} alt="" className="w-12 h-12 rounded-xl object-cover shrink-0" />
                        ) : (
                          <UserAvatar user={batch.targetUser} size="md" />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-lg bg-[#8B7EC8]/15 text-[#8B7EC8] font-bold">
                              {batch.actionType === 'follow'
                                ? 'Seguidores'
                                : batch.actionType === 'like'
                                  ? 'Likes'
                                  : 'Reposts'}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg font-semibold ${
                                batch.mode === 'add' ? 'bg-[#E3F7F0] text-[#126E4D]' : 'bg-[#FFF1F4] text-[#C84361]'
                              }`}
                            >
                              {batch.mode === 'add' ? `+${batch.count} agregados` : `-${batch.count} retirados`}
                            </span>
                            {batch.targetUser && <span className="font-semibold">@{batch.targetUser.username}</span>}
                            {batch.revertedAt && (
                              <span className="px-2 py-0.5 rounded-lg bg-black/10 dark:bg-white/10 text-[#68617F] font-semibold">
                                Revertido
                              </span>
                            )}
                          </div>
                          {batch.targetPost?.caption && (
                            <p className="text-[11px] text-[#68617F] truncate">{batch.targetPost.caption}</p>
                          )}
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {(batch.bots || []).slice(0, 6).map((b) => (
                              <span
                                key={b.id}
                                className="px-2 py-0.5 rounded-full bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[10px]"
                              >
                                @{b.username}
                              </span>
                            ))}
                            {(batch.bots || []).length > 6 && (
                              <span className="text-[10px] text-[#68617F]">+{(batch.bots || []).length - 6} más</span>
                            )}
                            {(batch.boostDelta || 0) > 0 && (
                              <span className="px-2 py-0.5 rounded-full bg-[#EFEBF9] text-[#8B7EC8] font-semibold text-[10px]">
                                +{batch.boostDelta?.toLocaleString('es-ES')} impulso automático
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-[#68617F]">
                          {new Date(batch.createdAt).toLocaleString('es-ES')}
                        </span>
                        {!batch.revertedAt && (
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                title: 'Revertir lote de interacciones',
                                message: `Se revertirán las ${batch.count} interacciones realizadas en este lote.`,
                                confirmLabel: 'Revertir ahora',
                                onConfirm: async () => {
                                  await apiFetch(`/api/admin/bot-interactions/batches/${batch.id}/revert`, {
                                    method: 'POST',
                                  });
                                  setConfirmAction(null);
                                  showNotice('Lote de interacciones revertido correctamente.');
                                  await loadBotInteractionHistory();
                                  await loadAll();
                                  if (biSelectedPost) await loadPostBotInspector(biSelectedPost.id);
                                },
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-[#FFF1F4] text-[#C84361] font-semibold inline-flex items-center gap-1"
                          >
                            <Undo2 size={12} />
                            <span>Revertir</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
              {/* Left Column: Target Account & Optional Post Picker */}
              <div className="space-y-4">
                <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="font-bold">1. Cuenta objetivo</h4>
                    {biTargetUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setBiTargetUser(null);
                          setBiTargetPosts([]);
                          setBiSelectedPost(null);
                          setBiPostInspector(null);
                        }}
                        className="text-[11px] text-[#8B7EC8] font-semibold"
                      >
                        Cambiar cuenta
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#68617F]" />
                    <input
                      type="text"
                      value={biUserQuery}
                      onChange={(e) => setBiUserQuery(e.target.value)}
                      placeholder="Buscar cualquier cuenta de CLOUW..."
                      className="w-full rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] pl-9 pr-3 py-2 text-xs"
                    />
                  </div>

                  {biTargetUser ? (
                    <div className="flex items-center justify-between p-2.5 rounded-xl bg-white dark:bg-[#191724] border border-[#8B7EC8]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar user={biTargetUser} size="sm" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{biTargetUser.alias}</p>
                          <p className="text-[11px] text-[#68617F] truncate">@{biTargetUser.username}</p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-lg bg-[#8B7EC8]/15 text-[#8B7EC8] font-semibold text-[10px]">
                        Seleccionada
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-52 overflow-y-auto">
                      {usersList
                        .filter(
                          (u) =>
                            !biUserQuery.trim() ||
                            u.username.toLowerCase().includes(biUserQuery.toLowerCase()) ||
                            u.alias.toLowerCase().includes(biUserQuery.toLowerCase())
                        )
                        .slice(0, 20)
                        .map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              setBiTargetUser(u);
                              setBiSelectedPost(null);
                              setBiPostInspector(null);
                              if (biSubTab === 'like' || biSubTab === 'repost') {
                                loadTargetUserPosts(u.id);
                              }
                            }}
                            className="w-full flex items-center justify-between p-2 rounded-xl bg-white dark:bg-[#191724] hover:border-[#8B7EC8] border border-transparent text-left"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <UserAvatar user={u} size="xs" />
                              <div className="min-w-0">
                                <span className="font-semibold">{u.alias}</span>{' '}
                                <span className="text-[#68617F]">@{u.username}</span>
                              </div>
                            </div>
                            <span className="text-[11px] text-[#68617F]">{u.followersCount} seg.</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                {/* Post selector for Likes & Reposts */}
                {(biSubTab === 'like' || biSubTab === 'repost') && (
                  <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-3">
                    <h4 className="font-bold">
                      2. Publicación objetivo{' '}
                      {biTargetUser ? `de @${biTargetUser.username}` : '(recientes en CLOUW)'}
                    </h4>
                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {(biTargetUser ? biTargetPosts : recentCommunityPosts).map((p) => {
                        const selected = biSelectedPost?.id === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setBiSelectedPost(p);
                              if (!biTargetUser && p.author) setBiTargetUser(p.author);
                              loadPostBotInspector(p.id);
                            }}
                            className={`w-full flex items-center gap-2.5 p-2 rounded-xl border text-left ${
                              selected
                                ? 'bg-white dark:bg-[#191724] border-[#8B7EC8]'
                                : 'bg-white dark:bg-[#191724] border-transparent hover:border-[#D6CFE9]'
                            }`}
                          >
                            <img src={resolveMediaUrl(p.mediaUrl)} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold truncate">
                                @{p.author?.username || biTargetUser?.username || 'usuario'} · {p.likesCount} likes · {p.repostsCount} reposts
                              </p>
                              <p className="text-[11px] text-[#68617F] truncate">{p.caption || '(Sin texto)'}</p>
                            </div>
                          </button>
                        );
                      })}
                      {(biTargetUser ? biTargetPosts : recentCommunityPosts).length === 0 && (
                        <p className="text-[11px] text-[#68617F]">Sin publicaciones disponibles para mostrar.</p>
                      )}
                    </div>

                    {biSelectedPost && biPostInspector && (
                      <div className="rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-1.5 text-[11px]">
                        <p className="font-bold">
                          Estado actual del post #{biSelectedPost.id}: {biPostInspector.likesCount.toLocaleString('es-ES')} likes ·{' '}
                          {biPostInspector.repostsCount.toLocaleString('es-ES')} reposts
                        </p>
                        <p className="text-[#68617F]">
                          Bots con like ({biPostInspector.likedByBots.length}):{' '}
                          {biPostInspector.likedByBots.map((b) => `@${b.username}`).join(', ') || 'ninguno'}
                          {(biPostInspector.botLikesBoost || 0) > 0 && ` (+${biPostInspector.botLikesBoost?.toLocaleString('es-ES')} impulso)`}
                        </p>
                        <p className="text-[#68617F]">
                          Bots con repost ({biPostInspector.repostedByBots.length}):{' '}
                          {biPostInspector.repostedByBots.map((b) => `@${b.username}`).join(', ') || 'ninguno'}
                          {(biPostInspector.botRepostsBoost || 0) > 0 && ` (+${biPostInspector.botRepostsBoost?.toLocaleString('es-ES')} impulso)`}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Right Column: Bots Checkboxes + Count + Execute */}
              <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-4 space-y-3 flex flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold">
                    {biSubTab === 'follow' ? '2.' : '3.'} Seleccionar cuentas bot ({bots.length})
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      if (biSelectedBotIds.length === bots.length) setBiSelectedBotIds([]);
                      else setBiSelectedBotIds(bots.map((b) => b.user.id));
                    }}
                    className="text-[11px] font-semibold text-[#8B7EC8] hover:underline"
                  >
                    {biSelectedBotIds.length === bots.length ? 'Deseleccionar todos' : 'Seleccionar todos'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setBiMode('add')}
                    className={`py-2 rounded-xl font-semibold border ${
                      biMode === 'add'
                        ? 'bg-[#8B7EC8] text-white border-[#8B7EC8]'
                        : 'bg-white dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    Agregar interacciones
                  </button>
                  <button
                    type="button"
                    onClick={() => setBiMode('remove')}
                    className={`py-2 rounded-xl font-semibold border ${
                      biMode === 'remove'
                        ? 'bg-[#C84361] text-white border-[#C84361]'
                        : 'bg-white dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    Retirar interacciones
                  </button>
                </div>

                <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                  {bots.map(({ user }) => {
                    const checked = biSelectedBotIds.includes(user.id);
                    const alreadyLiked = biPostInspector?.likedByBots.some((b) => b.id === user.id);
                    const alreadyReposted = biPostInspector?.repostedByBots.some((b) => b.id === user.id);
                    return (
                      <label
                        key={user.id}
                        className={`flex items-center justify-between gap-2 p-2 rounded-xl border cursor-pointer ${
                          checked
                            ? 'bg-white dark:bg-[#191724] border-[#8B7EC8]'
                            : 'bg-white/70 dark:bg-[#191724]/70 border-[#E6E0F4] dark:border-[#2A2738]'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) =>
                              setBiSelectedBotIds((prev) =>
                                e.target.checked ? [...prev, user.id] : prev.filter((id) => id !== user.id)
                              )
                            }
                            className="accent-[#8B7EC8]"
                          />
                          <UserAvatar user={user} size="xs" />
                          <span className="font-semibold truncate">@{user.username}</span>
                        </div>
                        <div className="flex gap-1 text-[10px]">
                          {biSubTab === 'like' && alreadyLiked && (
                            <span className="px-1.5 py-0.5 rounded bg-[#FFF1F4] text-[#C84361] font-semibold">Con like</span>
                          )}
                          {biSubTab === 'repost' && alreadyReposted && (
                            <span className="px-1.5 py-0.5 rounded bg-[#EFEBF9] text-[#8B7EC8] font-semibold">Reposteado</span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                <div className="pt-2 border-t border-[#E6E0F4] dark:border-[#2A2738] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-semibold">Cantidad deseada (bots + impulso):</label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={biCount}
                      onChange={(e) => setBiCount(Math.max(0, Math.min(100000, Number(e.target.value) || 0)))}
                      className="w-28 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5 text-xs text-center font-semibold"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[50, 100, 500, 1000, 2000, 5000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBiCount(preset)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border ${
                          biCount === preset
                            ? 'bg-[#8B7EC8] text-white border-[#8B7EC8]'
                            : 'bg-white dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738] hover:border-[#8B7EC8]'
                        }`}
                      >
                        {preset.toLocaleString('es-ES')}
                      </button>
                    ))}
                  </div>
                  <p className="text-[11px] text-[#68617F]">
                    Si marcas bots específicos se usarán esos ({biSelectedBotIds.length} seleccionados). Si pones una cantidad mayor (ej. 1,000 o 2,000), primero participan tus bots reales y el resto aparece automáticamente en el contador.
                  </p>
                  <button
                    type="button"
                    disabled={
                      biRunning ||
                      (biSubTab === 'follow' && !biTargetUser) ||
                      ((biSubTab === 'like' || biSubTab === 'repost') && !biSelectedPost) ||
                      (biSelectedBotIds.length === 0 && biCount <= 0)
                    }
                    onClick={async () => {
                      setBiRunning(true);
                      try {
                        const res = await apiFetch<{
                          affectedCount: number;
                          message?: string;
                        }>('/api/admin/bot-interactions/execute', {
                          method: 'POST',
                          body: JSON.stringify({
                            mode: biMode,
                            actionType: biSubTab,
                            targetUserId: biTargetUser?.id || biSelectedPost?.authorId,
                            targetPostId: biSelectedPost?.id,
                            botIds: biSelectedBotIds,
                            count: biCount,
                          }),
                        });
                        showNotice(
                          res.affectedCount > 0
                            ? `${biMode === 'add' ? 'Agregadas' : 'Retiradas'} ${res.affectedCount.toLocaleString('es-ES')} interacciones correctamente.`
                            : res.message || 'No había cambios pendientes para esta acción.'
                        );
                        await loadBotInteractionHistory();
                        await loadAll();
                        if (biSelectedPost) await loadPostBotInspector(biSelectedPost.id);
                        if (biTargetUser && (biSubTab === 'like' || biSubTab === 'repost')) {
                          await loadTargetUserPosts(biTargetUser.id);
                        }
                      } catch (err: any) {
                        showError(err.message);
                      } finally {
                        setBiRunning(false);
                      }
                    }}
                    className={`w-full py-2.5 rounded-xl text-white font-semibold disabled:opacity-50 ${
                      biMode === 'add' ? 'bg-[#8B7EC8]' : 'bg-[#C84361]'
                    }`}
                  >
                    {biRunning
                      ? 'Procesando...'
                      : biMode === 'add'
                        ? `Aplicar ${biSubTab === 'follow' ? 'seguidores' : biSubTab === 'like' ? 'likes' : 'reposts'}`
                        : `Retirar ${biSubTab === 'follow' ? 'seguidores' : biSubTab === 'like' ? 'likes' : 'reposts'}`}
                  </button>
                </div>
              </div>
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
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 safe-pt safe-pb-keyboard">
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
