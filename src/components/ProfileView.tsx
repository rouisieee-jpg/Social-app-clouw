import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bookmark,
  Calendar,
  Camera,
  Check,
  Crop,
  Edit3,
  ExternalLink,
  FileEdit,
  Flag,
  Grid,
  Layers,
  Link2,
  Lock,
  MessageCircle,
  MoreHorizontal,
  Plus,
  Repeat2,
  Settings,
  ShieldAlert,
  Star,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../lib/api';
import { HighlightItem, PostItem, ProfileLink, PublicUser, SelfUser, StoryItem } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { CloseFriendsModal } from './CloseFriendsModal';
import { ConfirmModal } from './ConfirmModal';
import { ImageCropModal } from './ImageCropModal';
import { MusicBadgePlayer, MusicFragmentPicker, MusicSelection } from './MusicFragmentPicker';
import { PostCard } from './PostCard';

export const ProfileView: React.FC<{
  me: SelfUser;
  username: string;
  onUserUpdated: (user: SelfUser) => void;
  onOpenSettings: () => void;
  onStartChat: (userId: number) => void;
  onOpenProfile: (username: string) => void;
  onOpenHashtag?: (tag: string) => void;
  onEditDraft?: (draft: PostItem) => void;
}> = ({ me, username, onUserUpdated, onOpenSettings, onStartChat, onOpenProfile, onOpenHashtag, onEditDraft }) => {
  const [profile, setProfile] = useState<PublicUser | null>(null);
  const [stats, setStats] = useState({ postsCount: 0, followersCount: 0, followingCount: 0 });
  const [relation, setRelation] = useState({
    isSelf: false,
    followStatus: 'none',
    isBlocked: false,
    canViewContent: true,
  });
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [repostsList, setRepostsList] = useState<PostItem[]>([]);
  const [savedPosts, setSavedPosts] = useState<PostItem[]>([]);
  const [draftsList, setDraftsList] = useState<PostItem[]>([]);
  const [highlights, setHighlights] = useState<HighlightItem[]>([]);
  const [tab, setTab] = useState<'posts' | 'reposts' | 'saved' | 'drafts'>('posts');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Modals
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [activeHighlight, setActiveHighlight] = useState<HighlightItem | null>(null);
  const [hlStoryIdx, setHlStoryIdx] = useState(0);
  const [confirmDeleteHlId, setConfirmDeleteHlId] = useState<number | null>(null);
  const [confirmDeleteDraftId, setConfirmDeleteDraftId] = useState<number | null>(null);
  const [showCloseFriendsModal, setShowCloseFriendsModal] = useState(false);

  // Edit profile state
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [editAlias, setEditAlias] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editAvatar, setEditAvatar] = useState('');
  const [editCover, setEditCover] = useState('');
  const [editPrivate, setEditPrivate] = useState(false);
  const [editAccentColor, setEditAccentColor] = useState('#8B7EC8');
  const [editTheme, setEditTheme] = useState('default');
  const [editLinks, setEditLinks] = useState<ProfileLink[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  // Crop modal state
  const [cropState, setCropState] = useState<{
    open: boolean;
    mode: 'avatar' | 'cover';
    target: 'edit_avatar' | 'edit_cover' | 'direct_avatar' | 'direct_cover' | 'highlight_cover';
    file?: File | null;
    initialUrl?: string;
  } | null>(null);

  // Follow lists & requests
  const [listModal, setListModal] = useState<'followers' | 'following' | 'requests' | null>(null);
  const [listUsers, setListUsers] = useState<PublicUser[]>([]);
  const [followRequests, setFollowRequests] = useState<{ id: number; user: PublicUser | null }[]>([]);

  // Highlights Create/Edit Modal
  const [showHighlightModal, setShowHighlightModal] = useState(false);
  const [editingHlId, setEditingHlId] = useState<number | null>(null);
  const [hlTitle, setHlTitle] = useState('');
  const [hlCover, setHlCover] = useState('');
  const [hlSelectedStories, setHlSelectedStories] = useState<number[]>([]);
  const [hlVisibility, setHlVisibility] = useState<'public' | 'close_friends' | 'custom'>('public');
  const [hlAllowedUsers, setHlAllowedUsers] = useState<PublicUser[]>([]);
  const [hlAllowedIds, setHlAllowedIds] = useState<number[]>([]);
  const [hlUserQuery, setHlUserQuery] = useState('');
  const [hlUserResults, setHlUserResults] = useState<PublicUser[]>([]);
  const [hlMusic, setHlMusic] = useState<MusicSelection | null>(null);
  const [archiveStories, setArchiveStories] = useState<StoryItem[]>([]);

  // Profile menu & report
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Acoso o suplantación');

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const [profRes, hlRes] = await Promise.all([
        apiFetch<any>(`/api/users/${encodeURIComponent(username)}`),
        apiFetch<{ highlights: HighlightItem[] }>(`/api/users/${encodeURIComponent(username)}/highlights`),
      ]);
      setProfile(profRes.profile);
      setStats(profRes.stats);
      setRelation(profRes.relation);
      setPosts(profRes.posts || []);
      setRepostsList(profRes.reposts || []);
      setHighlights(hlRes.highlights || []);
      if (profRes.relation.isSelf) {
        const [savedRes, reqsRes, draftsRes] = await Promise.all([
          apiFetch<{ posts: PostItem[] }>('/api/posts/saved'),
          apiFetch<{ requests: { id: number; user: PublicUser | null }[] }>('/api/follows/requests'),
          apiFetch<{ drafts: PostItem[] }>('/api/posts/drafts/mine'),
        ]);
        setSavedPosts(savedRes.posts || []);
        setFollowRequests(reqsRes.requests || []);
        setDraftsList(draftsRes.drafts || []);
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo cargar el perfil.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTab('posts');
    loadProfile();
  }, [username]);

  useEffect(() => {
    if (!showHighlightModal || hlVisibility !== 'custom') return;
    const t = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(hlUserQuery.trim())}`)
        .then((res) => setHlUserResults((res.users || []).filter((u) => u.id !== me.id)))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(t);
  }, [showHighlightModal, hlVisibility, hlUserQuery, me.id]);

  const handleFollowToggle = async () => {
    if (!profile) return;
    try {
      const res = await apiFetch<{ status: string }>(`/api/users/${profile.id}/follow`, { method: 'POST' });
      setRelation((prev) => ({ ...prev, followStatus: res.status }));
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const handleOpenEdit = () => {
    if (!profile) return;
    setEditAlias(profile.alias);
    setEditBio(profile.bio);
    setEditAvatar(profile.avatarUrl);
    setEditCover(profile.coverUrl || '');
    setEditPrivate(profile.isPrivate);
    setEditAccentColor(profile.profileAccentColor || '#8B7EC8');
    setEditTheme(profile.profileTheme || 'default');
    setEditLinks(Array.isArray(profile.links) ? profile.links.map((l) => ({ ...l })) : []);
    setShowEditProfile(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const cleanLinks = editLinks
        .map((l) => ({ label: l.label.trim(), url: l.url.trim() }))
        .filter((l) => l.url.length > 0)
        .slice(0, 5);
      const res = await apiFetch<{ user: SelfUser }>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify({
          alias: editAlias,
          bio: editBio,
          avatarUrl: editAvatar,
          coverUrl: editCover,
          isPrivate: editPrivate,
          profileAccentColor: editAccentColor,
          profileTheme: editTheme,
          links: cleanLinks,
        }),
      });
      onUserUpdated(res.user);
      setShowEditProfile(false);
      loadProfile();
    } catch {
      // Ignore
    } finally {
      setSavingProfile(false);
    }
  };

  const openCropFromFile = (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'avatar' | 'cover',
    target: 'edit_avatar' | 'edit_cover' | 'direct_avatar' | 'direct_cover' | 'highlight_cover'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCropState({ open: true, mode, target, file });
  };

  const handleCroppedImageSaved = async (uploadedUrl: string) => {
    const target = cropState?.target;
    setCropState(null);
    if (!target) return;

    if (target === 'edit_avatar') {
      setEditAvatar(uploadedUrl);
    } else if (target === 'edit_cover') {
      setEditCover(uploadedUrl);
    } else if (target === 'highlight_cover') {
      setHlCover(uploadedUrl);
    } else if (target === 'direct_avatar' || target === 'direct_cover') {
      try {
        const res = await apiFetch<{ user: SelfUser }>('/api/users/me', {
          method: 'PATCH',
          body: JSON.stringify(target === 'direct_avatar' ? { avatarUrl: uploadedUrl } : { coverUrl: uploadedUrl }),
        });
        onUserUpdated(res.user);
        loadProfile();
      } catch {
        // Ignore
      }
    }
  };

  const openList = async (kind: 'followers' | 'following' | 'requests') => {
    if (!profile) return;
    setListModal(kind);
    if (kind === 'requests') return;
    try {
      const res = await apiFetch<{ users: PublicUser[] }>(`/api/users/${profile.id}/${kind}`);
      setListUsers(res.users);
    } catch {
      setListUsers([]);
    }
  };

  const handleRespondFollow = async (reqId: number, action: 'accept' | 'reject') => {
    try {
      await apiFetch(`/api/follows/${reqId}/respond`, {
        method: 'POST',
        body: JSON.stringify({ action }),
      });
      setFollowRequests((prev) => prev.filter((r) => r.id !== reqId));
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const handleRemoveFollower = async (followerId: number) => {
    try {
      await apiFetch(`/api/users/${followerId}/follower`, { method: 'DELETE' });
      setListUsers((prev) => prev.filter((u) => u.id !== followerId));
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const handleBlockToggle = async () => {
    if (!profile) return;
    try {
      if (relation.isBlocked) {
        await apiFetch(`/api/users/${profile.id}/block`, { method: 'DELETE' });
      } else {
        await apiFetch(`/api/users/${profile.id}/block`, { method: 'POST' });
      }
      setShowProfileMenu(false);
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const openHighlightEditor = async (existing?: HighlightItem) => {
    try {
      const res = await apiFetch<{ stories: StoryItem[] }>('/api/stories/archive');
      setArchiveStories(res.stories || []);
    } catch {
      setArchiveStories([]);
    }
    if (existing) {
      setEditingHlId(existing.id);
      setHlTitle(existing.title);
      setHlCover(existing.coverUrl);
      setHlSelectedStories(existing.stories.map((s) => s.id));
      setHlVisibility(existing.visibility || 'public');
      setHlAllowedIds(existing.allowedUserIds || []);
      setHlAllowedUsers([]);
      setHlMusic(
        existing.musicTitle && existing.musicPreviewUrl
          ? {
              musicTitle: existing.musicTitle,
              musicArtist: existing.musicArtist || '',
              musicPreviewUrl: existing.musicPreviewUrl,
              musicCoverUrl: existing.musicCoverUrl || '',
              musicStartSec: existing.musicStartSec ?? 0,
              musicDurationSec: existing.musicDurationSec ?? 15,
            }
          : null
      );
    } else {
      setEditingHlId(null);
      setHlTitle('');
      setHlCover('');
      setHlSelectedStories([]);
      setHlVisibility('public');
      setHlAllowedIds([]);
      setHlAllowedUsers([]);
      setHlMusic(null);
    }
    setHlUserQuery('');
    setShowHighlightModal(true);
  };

  const moveStoryOrder = (idx: number, dir: -1 | 1) => {
    const next = [...hlSelectedStories];
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= next.length) return;
    const tmp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = tmp;
    setHlSelectedStories(next);
  };

  const handleSaveHighlight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hlTitle.trim() || !hlCover) return;
    const payload = {
      title: hlTitle,
      coverUrl: hlCover,
      storyIds: hlSelectedStories,
      visibility: hlVisibility,
      allowedUserIds: hlVisibility === 'custom' ? hlAllowedIds : [],
      musicTitle: hlMusic?.musicTitle || null,
      musicArtist: hlMusic?.musicArtist || null,
      musicPreviewUrl: hlMusic?.musicPreviewUrl || null,
      musicCoverUrl: hlMusic?.musicCoverUrl || null,
      musicStartSec: hlMusic?.musicStartSec ?? 0,
      musicDurationSec: hlMusic?.musicDurationSec ?? 15,
    };
    try {
      if (editingHlId) {
        await apiFetch(`/api/highlights/${editingHlId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch('/api/highlights', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowHighlightModal(false);
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const handleDeleteHighlight = async (id: number) => {
    try {
      await apiFetch(`/api/highlights/${id}`, { method: 'DELETE' });
      setActiveHighlight(null);
      loadProfile();
    } catch {
      // Ignore
    }
  };

  const handleDeleteDraft = async (draftId: number) => {
    try {
      await apiFetch(`/api/posts/${draftId}`, { method: 'DELETE' });
      setDraftsList((prev) => prev.filter((d) => d.id !== draftId));
    } catch {
      // Ignore
    }
  };

  if (loading) {
    return <div className="py-16 text-center text-sm text-[#68617F] dark:text-[#A29BB8]">Cargando perfil...</div>;
  }

  if (error || !profile) {
    return <div className="py-16 text-center text-sm text-[#D95B7B]">{error || 'Perfil no disponible.'}</div>;
  }

  const activeList = tab === 'posts' ? posts : tab === 'reposts' ? repostsList : savedPosts;
  const cfRingColor = profile.closeFriendsRingColor || '#34D399';
  const accentColor = profile.profileAccentColor || '#8B7EC8';
  const themeCoverMap: Record<string, string> = {
    default: 'from-[#EDE7FA] via-[#E3EEFB] to-[#F9E4EB] dark:from-[#1B1829] dark:via-[#162032] dark:to-[#281A24]',
    lavender: 'from-[#E4DCFA] via-[#EDE7FA] to-[#D7CEF7] dark:from-[#211A38] dark:via-[#1B172C] dark:to-[#282042]',
    sky: 'from-[#DCECFB] via-[#EAF3FD] to-[#D2E6FA] dark:from-[#132238] dark:via-[#152840] dark:to-[#18304D]',
    rose: 'from-[#FADFE8] via-[#FCEAF0] to-[#F7D2DF] dark:from-[#341825] dark:via-[#2A1620] dark:to-[#3D1D2C]',
    midnight: 'from-[#221F33] via-[#171929] to-[#2A2038] dark:from-[#141221] dark:via-[#0F121D] dark:to-[#1E1729]',
  };
  const coverGradientClass = themeCoverMap[profile.profileTheme || 'default'] || themeCoverMap.default;

  return (
    <div className="space-y-5">
      {/* Seamless Edge-to-Edge Cover + Overlapping Avatar */}
      <div>
        <div
          className={`relative -mx-4 -mt-4 h-36 sm:h-48 overflow-hidden bg-gradient-to-r ${coverGradientClass}`}
          style={
            !profile.coverUrl && accentColor !== '#8B7EC8'
              ? { backgroundImage: `linear-gradient(125deg, ${accentColor}38, ${accentColor}1A, #F9E4EB33)` }
              : undefined
          }
        >
          {profile.coverUrl && (
            <img
              src={resolveMediaUrl(profile.coverUrl)}
              alt={`Portada de ${profile.alias}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          )}
          {/* Bottom gradient dissolve seamlessly into page surface */}
          <div className="absolute inset-0 bg-gradient-to-t from-white dark:from-[#0B0B10] via-white/25 dark:via-[#0B0B10]/25 to-black/15 pointer-events-none" />

          {relation.isSelf && (
            <div className="absolute top-3 right-3 flex items-center gap-1.5 z-10">
              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/60 hover:bg-black/75 text-white text-[11px] font-semibold">
                <Camera size={13} />
                <span>{profile.coverUrl ? 'Cambiar portada' : 'Añadir portada'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => openCropFromFile(e, 'cover', 'direct_cover')}
                  className="hidden"
                />
              </label>
              {profile.coverUrl && (
                <button
                  type="button"
                  onClick={() =>
                    setCropState({
                      open: true,
                      mode: 'cover',
                      target: 'direct_cover',
                      initialUrl: resolveMediaUrl(profile.coverUrl),
                    })
                  }
                  className="p-2 rounded-full bg-black/60 hover:bg-black/75 text-white"
                  aria-label="Reencuadrar portada"
                  title="Reencuadrar portada"
                >
                  <Crop size={13} />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Profile Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 pb-5 border-b border-[#E6E0F4] dark:border-[#242133]">
          <div className="flex items-end justify-between sm:block -mt-12 sm:-mt-14 relative z-10">
            <div className="relative inline-block rounded-full ring-4 ring-white dark:ring-[#0B0B10] bg-white dark:bg-[#0B0B10]">
              <UserAvatar user={profile} size="xl" />
              {relation.isSelf && (
                <label
                  className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#8B7EC8] text-white border-2 border-white dark:border-[#0B0B10] flex items-center justify-center cursor-pointer hover:bg-[#7A6CB8] shadow-sm"
                  title="Cambiar o encuadrar foto"
                >
                  <Camera size={13} />
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => openCropFromFile(e, 'avatar', 'direct_avatar')}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            <div className="flex sm:hidden items-center gap-2 pb-1">
              {relation.isSelf ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
                  aria-label="Ajustes"
                >
                  <Settings size={18} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowProfileMenu(!showProfileMenu)}
                  className="p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
                >
                  <MoreHorizontal size={18} />
                </button>
              )}
            </div>
          </div>

        <div className="flex-1 min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <h2 className="text-xl font-bold">{profile.alias}</h2>
                <VerificationBadge
                  badge={profile.verificationBadge}
                  isVerified={profile.isVerified}
                  isBot={profile.isBot}
                  isOfficial={profile.isOfficial}
                  category={profile.verificationCategory}
                  size={18}
                />
                {profile.isPrivate && <Lock size={14} className="text-[#68617F] dark:text-[#A29BB8]" />}
              </div>
              <div className="flex items-center gap-2 text-xs text-[#68617F] dark:text-[#A29BB8] mt-0.5 flex-wrap">
                <span>@{profile.username}</span>
                {profile.verificationCategory && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{profile.verificationCategory}</span>
                  </>
                )}
                {profile.isTestAccount && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[#D97793] font-medium">Cuenta de prueba</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar size={12} />
                  Se unió en {new Date(profile.createdAt).toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })}
                </span>
              </div>
            </div>

            {/* Desktop Action Controls */}
            <div className="hidden sm:flex items-center gap-2 relative">
              {relation.isSelf ? (
                <>
                  <button
                    type="button"
                    onClick={handleOpenEdit}
                    className="px-4 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold hover:border-[#8B7EC8] min-h-[40px]"
                  >
                    Editar perfil
                  </button>
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
                    aria-label="Ajustes"
                  >
                    <Settings size={17} />
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowProfileMenu(!showProfileMenu)}
                  className="p-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
                >
                  <MoreHorizontal size={17} />
                </button>
              )}

              {showProfileMenu && !relation.isSelf && (
                <div className="absolute right-0 top-12 w-48 rounded-2xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] py-1.5 z-20 shadow-lg">
                  <button
                    type="button"
                    onClick={handleBlockToggle}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 text-[#C84361] hover:bg-[#FFF1F4] dark:hover:bg-[#2C161E]"
                  >
                    <ShieldAlert size={14} />
                    <span>{relation.isBlocked ? 'Desbloquear usuario' : 'Bloquear usuario'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowReportModal(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                  >
                    <Flag size={14} />
                    <span>Reportar cuenta</span>
                  </button>
                </div>
              )}
            </div>
          </div>

          {profile.bio && <p className="text-sm leading-relaxed whitespace-pre-line">{profile.bio}</p>}

          {/* Profile External Links */}
          {Array.isArray(profile.links) && profile.links.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {profile.links.map((lnk, idx) => (
                <a
                  key={`${lnk.url}-${idx}`}
                  href={lnk.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px] font-medium hover:opacity-85"
                  style={{ color: accentColor, borderColor: `${accentColor}44` }}
                >
                  <ExternalLink size={11} />
                  <span className="truncate max-w-[180px]">{lnk.label || lnk.url}</span>
                </a>
              ))}
            </div>
          )}

          {/* Stats Row */}
          <div className="flex items-center gap-6 pt-1 text-sm">
            <div>
              <span className="font-bold tabular-nums">{stats.postsCount}</span>{' '}
              <span className="text-xs text-[#68617F] dark:text-[#A29BB8]">publicaciones</span>
            </div>
            <button type="button" onClick={() => openList('followers')} className="hover:underline">
              <span className="font-bold tabular-nums">{stats.followersCount}</span>{' '}
              <span className="text-xs text-[#68617F] dark:text-[#A29BB8]">seguidores</span>
            </button>
            <button type="button" onClick={() => openList('following')} className="hover:underline">
              <span className="font-bold tabular-nums">{stats.followingCount}</span>{' '}
              <span className="text-xs text-[#68617F] dark:text-[#A29BB8]">seguidos</span>
            </button>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap gap-2.5 pt-1">
            {relation.isSelf ? (
              <>
                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="sm:hidden flex-1 py-2.5 px-4 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold min-h-[42px]"
                >
                  Editar perfil
                </button>
                <button
                  type="button"
                  onClick={() => setShowCloseFriendsModal(true)}
                  className="py-2.5 px-4 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold inline-flex items-center gap-1.5 min-h-[42px] hover:border-[#8B7EC8]"
                >
                  <Star size={14} style={{ color: me.closeFriendsRingColor || '#34D399' }} fill={me.closeFriendsRingColor || '#34D399'} />
                  <span>Mejores Amigos</span>
                </button>
                {followRequests.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openList('requests')}
                    className="py-2.5 px-4 rounded-xl bg-[#FCEAF0] dark:bg-[#2B1F27] text-[#B3395B] dark:text-[#F2A6B8] text-xs font-semibold min-h-[42px]"
                  >
                    Solicitudes ({followRequests.length})
                  </button>
                )}
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleFollowToggle}
                  className={`flex-1 sm:flex-none px-6 py-2.5 rounded-xl text-xs font-semibold transition-colors min-h-[42px] ${
                    relation.followStatus === 'accepted'
                      ? 'bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]'
                      : relation.followStatus === 'pending'
                        ? 'bg-[#EFEBF9] dark:bg-[#242133] text-[#68617F]'
                        : 'text-white hover:opacity-90'
                  }`}
                  style={relation.followStatus === 'none' ? { backgroundColor: accentColor } : undefined}
                >
                  {relation.followStatus === 'accepted'
                    ? 'Siguiendo'
                    : relation.followStatus === 'pending'
                      ? 'Solicitud enviada'
                      : 'Seguir'}
                </button>
                <button
                  type="button"
                  onClick={() => onStartChat(profile.id)}
                  className="flex-1 sm:flex-none px-5 py-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold inline-flex items-center justify-center gap-1.5 min-h-[42px]"
                >
                  <MessageCircle size={15} />
                  <span>Mensaje</span>
                </button>
              </>
            )}
          </div>
        </div>
        </div>
      </div>

      {/* Highlights (Destacados) */}
      {(highlights.length > 0 || relation.isSelf) && relation.canViewContent && (
        <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-1">
          {relation.isSelf && (
            <button
              type="button"
              onClick={() => openHighlightEditor()}
              className="flex flex-col items-center gap-1.5 shrink-0"
            >
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-[#C7BCF7] dark:border-[#3A3552] bg-[#F7F5FC] dark:bg-[#14131C] flex items-center justify-center text-[#8B7EC8]">
                <Plus size={22} />
              </div>
              <span className="text-[11px] font-medium text-[#68617F] dark:text-[#A29BB8]">Nuevo</span>
            </button>
          )}
          {highlights.map((hl) => {
            const isCf = hl.visibility === 'close_friends';
            const isCustom = hl.visibility === 'custom';
            return (
              <button
                key={hl.id}
                type="button"
                onClick={() => {
                  setActiveHighlight(hl);
                  setHlStoryIdx(0);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 relative"
              >
                <div
                  className="w-16 h-16 rounded-full p-[2.5px] overflow-hidden border-2"
                  style={{
                    borderColor: isCf ? cfRingColor : isCustom ? '#8B7EC8' : undefined,
                  }}
                >
                  <img
                    src={resolveMediaUrl(hl.coverUrl)}
                    alt={hl.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full rounded-full object-cover"
                  />
                </div>
                {(isCf || isCustom) && (
                  <span
                    className="absolute top-11 right-0 w-4 h-4 rounded-full border border-white dark:border-[#0B0B10] flex items-center justify-center text-white"
                    style={{ backgroundColor: isCf ? cfRingColor : '#8B7EC8' }}
                  >
                    {isCf ? <Star size={9} fill="currentColor" /> : <Lock size={9} />}
                  </span>
                )}
                <span className="text-[11px] font-medium max-w-[70px] truncate">{hl.title}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Private Gate or Posts Grid */}
      {!relation.canViewContent ? (
        <div className="py-16 text-center space-y-2 rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133]">
          <Lock size={28} className="mx-auto text-[#8B7EC8]" />
          <h4 className="text-sm font-semibold">Esta cuenta es privada</h4>
          <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">
            Envía una solicitud de seguimiento para ver sus publicaciones y destacados.
          </p>
        </div>
      ) : (
        <>
          <div className="flex border-b border-[#E6E0F4] dark:border-[#242133] overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setTab('posts')}
              className={`flex-1 py-3 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
                tab === 'posts'
                  ? 'border-[#8B7EC8] text-[#8B7EC8]'
                  : 'border-transparent text-[#68617F] dark:text-[#A29BB8]'
              }`}
              style={tab === 'posts' ? { borderColor: accentColor, color: accentColor } : undefined}
            >
              <Grid size={15} />
              <span>Publicaciones</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('reposts')}
              className={`flex-1 py-3 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
                tab === 'reposts'
                  ? 'border-[#8B7EC8] text-[#8B7EC8]'
                  : 'border-transparent text-[#68617F] dark:text-[#A29BB8]'
              }`}
              style={tab === 'reposts' ? { borderColor: accentColor, color: accentColor } : undefined}
            >
              <Repeat2 size={15} />
              <span>Reposts ({repostsList.length})</span>
            </button>
            {relation.isSelf && (
              <>
                <button
                  type="button"
                  onClick={() => setTab('saved')}
                  className={`flex-1 py-3 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
                    tab === 'saved'
                      ? 'border-[#8B7EC8] text-[#8B7EC8]'
                      : 'border-transparent text-[#68617F] dark:text-[#A29BB8]'
                  }`}
                  style={tab === 'saved' ? { borderColor: accentColor, color: accentColor } : undefined}
                >
                  <Bookmark size={15} />
                  <span>Guardados</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('drafts')}
                  className={`flex-1 py-3 px-2 text-xs font-semibold flex items-center justify-center gap-1.5 border-b-2 transition-colors whitespace-nowrap ${
                    tab === 'drafts'
                      ? 'border-[#8B7EC8] text-[#8B7EC8]'
                      : 'border-transparent text-[#68617F] dark:text-[#A29BB8]'
                  }`}
                  style={tab === 'drafts' ? { borderColor: accentColor, color: accentColor } : undefined}
                >
                  <FileEdit size={15} />
                  <span>Borradores ({draftsList.length})</span>
                </button>
              </>
            )}
          </div>

          {tab === 'drafts' && relation.isSelf ? (
            draftsList.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#68617F] dark:text-[#A29BB8]">
                No tienes borradores guardados.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {draftsList.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3 flex items-center gap-3"
                  >
                    {d.mediaType === 'video' ? (
                      <video src={resolveMediaUrl(d.mediaUrl)} className="w-16 h-16 rounded-xl object-cover bg-black shrink-0" />
                    ) : (
                      <img src={resolveMediaUrl(d.mediaUrl)} alt="Borrador" className="w-16 h-16 rounded-xl object-cover shrink-0" />
                    )}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <p className="text-xs font-medium truncate">{d.caption || '(Borrador sin descripción)'}</p>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onEditDraft?.(d)}
                          className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-[11px] font-semibold"
                        >
                          Continuar / Publicar
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteDraftId(d.id)}
                          className="p-1.5 rounded-xl bg-[#FFF1F4] dark:bg-[#2C161E] text-[#C84361]"
                          aria-label="Eliminar borrador"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : activeList.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#68617F] dark:text-[#A29BB8]">
              {tab === 'saved'
                ? 'No tienes publicaciones guardadas.'
                : tab === 'reposts'
                  ? 'Aún no hay reposts.'
                  : 'Aún no hay publicaciones.'}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              {activeList.map((p) => {
                const mediaCount = Array.isArray(p.mediaItems) && p.mediaItems.length > 0 ? p.mediaItems.length : 1;
                return (
                  <button
                    key={p.feedEntryId || `${tab}-${p.id}`}
                    type="button"
                    onClick={() => setSelectedPost(p)}
                    className="relative aspect-square rounded-xl overflow-hidden bg-[#F7F5FC] dark:bg-[#14131C]"
                  >
                    {p.mediaType === 'video' ? (
                      <video src={resolveMediaUrl(p.mediaUrl)} className="w-full h-full object-cover" />
                    ) : (
                      <img
                        src={resolveMediaUrl(p.mediaUrl)}
                        alt={p.caption || 'Publicación'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                      />
                    )}
                    {mediaCount > 1 && (
                      <span className="absolute top-1.5 left-1.5 p-1 rounded-lg bg-black/65 text-white">
                        <Layers size={11} />
                      </span>
                    )}
                    {tab === 'reposts' && (
                      <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-lg bg-black/65 text-white inline-flex items-center gap-1 text-[10px] font-medium">
                        <Repeat2 size={11} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Post Modal */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 safe-pt safe-pb overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[88vh] overflow-y-auto">
            <div className="flex justify-end mb-2">
              <button type="button" onClick={() => setSelectedPost(null)} className="p-2">
                <X size={18} />
              </button>
            </div>
            <PostCard
              post={selectedPost}
              currentUserId={me.id}
              currentUserRole={me.role}
              onOpenProfile={(uname) => {
                setSelectedPost(null);
                onOpenProfile(uname);
              }}
              onOpenHashtag={(tag) => {
                setSelectedPost(null);
                onOpenHashtag?.(tag);
              }}
              onUpdated={(updated) => {
                setSelectedPost(updated);
                setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
                setRepostsList((prev) => prev.map((x) => (x.id === updated.id ? { ...updated, repostedBy: x.repostedBy, repostedAt: x.repostedAt, feedEntryId: x.feedEntryId } : x)));
                setSavedPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
              }}
              onDeleted={(id) => {
                setSelectedPost(null);
                setPosts((prev) => prev.filter((x) => x.id !== id));
                setRepostsList((prev) => prev.filter((x) => x.id !== id));
              }}
              onRepostToggled={(postId, reposted) => {
                if (!reposted && relation.isSelf) {
                  setRepostsList((prev) => prev.filter((x) => x.id !== postId));
                  if (tab === 'reposts') setSelectedPost(null);
                } else {
                  loadProfile();
                }
              }}
            />
          </div>
        </div>
      )}

      {/* Highlight Viewer Modal */}
      {activeHighlight && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4 safe-pt safe-pb">
          <div className="relative w-full max-w-md h-[82vh] rounded-3xl overflow-hidden bg-[#14131C] flex flex-col">
            <div className="p-4 flex items-center justify-between text-white border-b border-white/10">
              <div className="flex items-center gap-2.5 min-w-0">
                <img src={resolveMediaUrl(activeHighlight.coverUrl)} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-sm font-semibold truncate">{activeHighlight.title}</span>
                    {activeHighlight.visibility === 'close_friends' && (
                      <span
                        className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                        style={{ backgroundColor: cfRingColor }}
                      >
                        Mejores Amigos
                      </span>
                    )}
                    {activeHighlight.visibility === 'custom' && (
                      <span className="px-2 py-0.5 rounded-full bg-[#8B7EC8] text-[10px] font-bold text-white">
                        Privado
                      </span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {relation.isSelf && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const hl = activeHighlight;
                        setActiveHighlight(null);
                        openHighlightEditor(hl);
                      }}
                      className="p-2 rounded-full bg-white/10 hover:bg-white/20"
                      aria-label="Editar destacado"
                    >
                      <Edit3 size={15} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteHlId(activeHighlight.id)}
                      className="p-2 rounded-full bg-white/10 hover:bg-red-500/40"
                      aria-label="Eliminar destacado"
                    >
                      <Trash2 size={15} />
                    </button>
                  </>
                )}
                <button type="button" onClick={() => setActiveHighlight(null)} className="p-2">
                  <X size={18} />
                </button>
              </div>
            </div>

            {activeHighlight.musicTitle && (
              <div className="px-4 py-2 bg-black/50 border-b border-white/10 flex justify-center">
                <MusicBadgePlayer
                  title={activeHighlight.musicTitle}
                  artist={activeHighlight.musicArtist}
                  previewUrl={activeHighlight.musicPreviewUrl}
                  coverUrl={activeHighlight.musicCoverUrl}
                  startSec={activeHighlight.musicStartSec ?? 0}
                  durationSec={activeHighlight.musicDurationSec ?? 15}
                  darkOverlay
                />
              </div>
            )}

            <div className="flex-1 flex items-center justify-center bg-black relative min-h-0">
              {activeHighlight.stories.length === 0 ? (
                <p className="text-xs text-white/70">Este destacado no tiene historias aún.</p>
              ) : (
                <>
                  {activeHighlight.stories[hlStoryIdx]?.mediaType === 'video' ? (
                    <video
                      src={resolveMediaUrl(activeHighlight.stories[hlStoryIdx].mediaUrl)}
                      controls
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <img
                      src={resolveMediaUrl(activeHighlight.stories[hlStoryIdx]?.mediaUrl)}
                      alt=""
                      className="w-full h-full object-cover"
                    />
                  )}
                  <div className="absolute bottom-4 inset-x-4 flex items-center justify-between">
                    <button
                      type="button"
                      disabled={hlStoryIdx === 0}
                      onClick={() => setHlStoryIdx((i) => Math.max(0, i - 1))}
                      className="px-3 py-1.5 rounded-xl bg-black/50 text-white text-xs disabled:opacity-30"
                    >
                      Anterior
                    </button>
                    <span className="text-xs text-white/80 tabular-nums">
                      {hlStoryIdx + 1} / {activeHighlight.stories.length}
                    </span>
                    <button
                      type="button"
                      disabled={hlStoryIdx + 1 >= activeHighlight.stories.length}
                      onClick={() => setHlStoryIdx((i) => Math.min(activeHighlight.stories.length - 1, i + 1))}
                      className="px-3 py-1.5 rounded-xl bg-black/50 text-white text-xs disabled:opacity-30"
                    >
                      Siguiente
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create / Edit Highlight Modal */}
      {showHighlightModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 safe-pt safe-pb-keyboard">
          <form
            onSubmit={handleSaveHighlight}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">
                {editingHlId ? 'Editar destacado' : 'Nuevo destacado'}
              </h3>
              <button type="button" onClick={() => setShowHighlightModal(false)}>
                <X size={18} />
              </button>
            </div>

            <input
              type="text"
              required
              value={hlTitle}
              onChange={(e) => setHlTitle(e.target.value)}
              placeholder="Nombre del destacado"
              maxLength={40}
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
            />

            <div className="flex items-center gap-3">
              <div className="w-14 h-14 rounded-full overflow-hidden bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] flex items-center justify-center shrink-0">
                {hlCover ? <img src={resolveMediaUrl(hlCover)} alt="Portada" className="w-full h-full object-cover" /> : <Camera size={20} />}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium">
                  <span>Elegir portada</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => openCropFromFile(e, 'avatar', 'highlight_cover')}
                    className="hidden"
                  />
                </label>
                {hlCover && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropState({
                        open: true,
                        mode: 'avatar',
                        target: 'highlight_cover',
                        initialUrl: resolveMediaUrl(hlCover),
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Crop size={12} />
                    <span>Encuadrar</span>
                  </button>
                )}
              </div>
            </div>

            {/* Highlight Visibility */}
            <div className="space-y-2">
              <p className="text-xs font-semibold">¿Quién puede ver este destacado?</p>
              <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                {[
                  { id: 'public' as const, label: 'Público' },
                  { id: 'close_friends' as const, label: 'Mejores Amigos' },
                  { id: 'custom' as const, label: 'Elegir personas' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setHlVisibility(opt.id)}
                    className={`py-2 px-2 rounded-xl font-semibold border transition-colors ${
                      hlVisibility === opt.id
                        ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133] text-[#8B7EC8]'
                        : 'border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {hlVisibility === 'custom' && (
                <div className="space-y-2 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3">
                  <input
                    type="text"
                    value={hlUserQuery}
                    onChange={(e) => setHlUserQuery(e.target.value)}
                    placeholder="Buscar usuarios permitidos..."
                    className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5 text-xs outline-none"
                  />
                  {hlAllowedUsers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {hlAllowedUsers.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            setHlAllowedIds((prev) => prev.filter((id) => id !== u.id));
                            setHlAllowedUsers((prev) => prev.filter((x) => x.id !== u.id));
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#8B7EC8] text-white text-[11px]"
                        >
                          <span>@{u.username}</span>
                          <X size={10} />
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="max-h-28 overflow-y-auto space-y-1">
                    {hlUserResults.slice(0, 6).map((u) => {
                      const selected = hlAllowedIds.includes(u.id);
                      return (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            if (selected) {
                              setHlAllowedIds((prev) => prev.filter((id) => id !== u.id));
                              setHlAllowedUsers((prev) => prev.filter((x) => x.id !== u.id));
                            } else {
                              setHlAllowedIds((prev) => [...prev, u.id]);
                              setHlAllowedUsers((prev) => [...prev.filter((x) => x.id !== u.id), u]);
                            }
                          }}
                          className="w-full flex items-center justify-between px-2 py-1 rounded-lg hover:bg-white dark:hover:bg-[#14131C] text-xs"
                        >
                          <span>@{u.username}</span>
                          {selected && <Check size={13} className="text-[#8B7EC8]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Highlight Music Fragment */}
            <MusicFragmentPicker value={hlMusic} onChange={setHlMusic} compact />

            <div>
              <p className="text-xs font-semibold mb-2">Historias disponibles ({archiveStories.length})</p>
              {archiveStories.length === 0 ? (
                <p className="text-xs text-[#68617F]">Primero sube al menos una historia para incluirla.</p>
              ) : (
                <div className="grid grid-cols-4 gap-2 max-h-40 overflow-y-auto">
                  {archiveStories.map((st) => {
                    const selected = hlSelectedStories.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setHlSelectedStories((prev) =>
                            prev.includes(st.id) ? prev.filter((id) => id !== st.id) : [...prev, st.id]
                          );
                          if (!hlCover && st.mediaType === 'image') setHlCover(st.mediaUrl);
                        }}
                        className={`relative aspect-square rounded-xl overflow-hidden border-2 ${
                          selected ? 'border-[#8B7EC8]' : 'border-transparent'
                        }`}
                      >
                        <img src={resolveMediaUrl(st.mediaUrl)} alt="" className="w-full h-full object-cover" />
                        {selected && (
                          <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#8B7EC8] text-white flex items-center justify-center">
                            <Check size={12} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {hlSelectedStories.length > 1 && (
              <div>
                <p className="text-xs font-semibold mb-1.5">Orden en el destacado</p>
                <div className="space-y-1.5">
                  {hlSelectedStories.map((sid, idx) => (
                    <div
                      key={sid}
                      className="flex items-center justify-between rounded-xl bg-[#F7F5FC] dark:bg-[#191724] px-3 py-1.5 text-xs"
                    >
                      <span>Historia #{idx + 1} (ID {sid})</span>
                      <div className="flex gap-1">
                        <button type="button" onClick={() => moveStoryOrder(idx, -1)} className="p-1">
                          <ArrowUp size={13} />
                        </button>
                        <button type="button" onClick={() => moveStoryOrder(idx, 1)} className="p-1">
                          <ArrowDown size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={!hlTitle.trim() || !hlCover}
              className="w-full rounded-2xl bg-[#8B7EC8] disabled:opacity-50 text-white py-3 text-sm font-semibold min-h-[44px]"
            >
              Guardar destacado
            </button>
          </form>
        </div>
      )}

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 safe-pt safe-pb-keyboard">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Editar perfil</h3>
              <button type="button" onClick={() => setShowEditProfile(false)}>
                <X size={18} />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <UserAvatar user={{ alias: editAlias, username: profile.username, avatarUrl: editAvatar }} size="lg" />
              <div className="flex flex-wrap gap-2">
                <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium">
                  <span>Cambiar foto</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => openCropFromFile(e, 'avatar', 'edit_avatar')}
                    className="hidden"
                  />
                </label>
                {editAvatar && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropState({
                        open: true,
                        mode: 'avatar',
                        target: 'edit_avatar',
                        initialUrl: resolveMediaUrl(editAvatar),
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Crop size={12} />
                    <span>Encuadrar foto</span>
                  </button>
                )}
                <label className="cursor-pointer px-3.5 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium">
                  <span>{editCover ? 'Cambiar portada' : 'Subir portada'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => openCropFromFile(e, 'cover', 'edit_cover')}
                    className="hidden"
                  />
                </label>
                {editCover && (
                  <button
                    type="button"
                    onClick={() =>
                      setCropState({
                        open: true,
                        mode: 'cover',
                        target: 'edit_cover',
                        initialUrl: resolveMediaUrl(editCover),
                      })
                    }
                    className="px-3 py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium inline-flex items-center gap-1"
                  >
                    <Crop size={12} />
                    <span>Encuadrar portada</span>
                  </button>
                )}
              </div>
            </div>

            {editCover && (
              <div className="relative h-24 rounded-2xl overflow-hidden border border-[#E6E0F4] dark:border-[#2A2738]">
                <img src={resolveMediaUrl(editCover)} alt="Portada" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setEditCover('')}
                  className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/60 text-white"
                  aria-label="Quitar portada"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium mb-1">Alias</label>
              <input
                type="text"
                required
                value={editAlias}
                onChange={(e) => setEditAlias(e.target.value)}
                className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">Biografía</label>
              <textarea
                rows={3}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                maxLength={300}
                className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
              />
            </div>

            {/* External Profile Links */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-medium inline-flex items-center gap-1.5">
                  <Link2 size={13} className="text-[#8B7EC8]" />
                  <span>Enlaces en tu perfil ({editLinks.length}/5)</span>
                </label>
                {editLinks.length < 5 && (
                  <button
                    type="button"
                    onClick={() => setEditLinks((prev) => [...prev, { label: '', url: '' }])}
                    className="text-xs font-semibold text-[#8B7EC8] hover:underline"
                  >
                    + Añadir enlace
                  </button>
                )}
              </div>
              {editLinks.map((lnk, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={lnk.label}
                    onChange={(e) =>
                      setEditLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)))
                    }
                    placeholder="Título (ej. Portafolio)"
                    className="w-1/3 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-2 text-xs"
                  />
                  <input
                    type="url"
                    value={lnk.url}
                    onChange={(e) =>
                      setEditLinks((prev) => prev.map((x, i) => (i === idx ? { ...x, url: e.target.value } : x)))
                    }
                    placeholder="https://..."
                    className="flex-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setEditLinks((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-2 text-[#C84361]"
                    aria-label="Quitar enlace"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>

            <div className="space-y-2 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3.5 text-xs">
              <p className="font-semibold">Personalización visual del perfil</p>
              <div className="flex flex-wrap items-center gap-2">
                {['#8B7EC8', '#3B82F6', '#EC4899', '#34D399', '#F59E0B', '#6366F1'].map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => setEditAccentColor(hex)}
                    className={`w-7 h-7 rounded-full border-2 transition-transform ${
                      editAccentColor === hex ? 'border-[#191625] dark:border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={`Color ${hex}`}
                  />
                ))}
                <input
                  type="color"
                  value={editAccentColor}
                  onChange={(e) => setEditAccentColor(e.target.value)}
                  className="w-7 h-7 rounded-lg cursor-pointer border-0 bg-transparent"
                  title="Color personalizado"
                />
              </div>
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {[
                  { id: 'default', label: 'Base' },
                  { id: 'lavender', label: 'Lavanda' },
                  { id: 'sky', label: 'Cielo' },
                  { id: 'rose', label: 'Rosa' },
                  { id: 'midnight', label: 'Noche' },
                ].map((th) => (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => setEditTheme(th.id)}
                    className={`py-1.5 rounded-xl text-[11px] font-medium border ${
                      editTheme === th.id
                        ? 'border-[#8B7EC8] bg-white dark:bg-[#14131C] font-semibold'
                        : 'border-transparent bg-white/60 dark:bg-[#14131C]/60'
                    }`}
                  >
                    {th.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3.5 text-xs cursor-pointer">
              <div>
                <p className="font-semibold">Perfil privado</p>
                <p className="text-[#68617F] dark:text-[#A29BB8]">Solo seguidores aprobados ven tus publicaciones</p>
              </div>
              <input
                type="checkbox"
                checked={editPrivate}
                onChange={(e) => setEditPrivate(e.target.checked)}
                className="w-4 h-4 accent-[#8B7EC8]"
              />
            </label>

            <button
              type="submit"
              disabled={savingProfile}
              className="w-full rounded-2xl bg-[#8B7EC8] text-white py-3 text-sm font-semibold min-h-[44px]"
            >
              {savingProfile ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </form>
        </div>
      )}

      {/* Followers / Following / Requests Modal */}
      {listModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E0F4] dark:border-[#2A2738]">
              <h3 className="text-base font-semibold">
                {listModal === 'followers'
                  ? 'Seguidores'
                  : listModal === 'following'
                    ? 'Seguidos'
                    : 'Solicitudes pendientes'}
              </h3>
              <button type="button" onClick={() => setListModal(null)}>
                <X size={18} />
              </button>
            </div>

            <div className="mt-3 overflow-y-auto space-y-3">
              {listModal === 'requests' ? (
                followRequests.length === 0 ? (
                  <p className="text-xs text-center text-[#68617F] py-6">Sin solicitudes pendientes.</p>
                ) : (
                  followRequests.map((r) => (
                    <div key={r.id} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (r.user) {
                            setListModal(null);
                            onOpenProfile(r.user.username);
                          }
                        }}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <UserAvatar user={r.user} size="sm" />
                        <div>
                          <p className="text-xs font-semibold">{r.user?.alias}</p>
                          <p className="text-[11px] text-[#68617F]">@{r.user?.username}</p>
                        </div>
                      </button>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleRespondFollow(r.id, 'accept')}
                          className="p-2 rounded-xl bg-[#8B7EC8] text-white"
                          aria-label="Aceptar"
                        >
                          <UserCheck size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRespondFollow(r.id, 'reject')}
                          className="p-2 rounded-xl bg-[#FCEAF0] text-[#B3395B]"
                          aria-label="Rechazar"
                        >
                          <UserX size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )
              ) : listUsers.length === 0 ? (
                <p className="text-xs text-center text-[#68617F] py-6">Lista vacía.</p>
              ) : (
                listUsers.map((u) => (
                  <div key={u.id} className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setListModal(null);
                        onOpenProfile(u.username);
                      }}
                      className="flex items-center gap-2.5 text-left"
                    >
                      <UserAvatar user={u} size="sm" />
                      <div>
                        <div className="flex items-center gap-1">
                          <span className="text-xs font-semibold">{u.alias}</span>
                          <VerificationBadge
                            badge={u.verificationBadge}
                            isVerified={u.isVerified}
                            isBot={u.isBot}
                            isOfficial={u.isOfficial}
                            size={12}
                          />
                        </div>
                        <p className="text-[11px] text-[#68617F]">@{u.username}</p>
                      </div>
                    </button>
                    {relation.isSelf && listModal === 'followers' && (
                      <button
                        type="button"
                        onClick={() => handleRemoveFollower(u.id)}
                        className="text-[11px] text-[#C84361] font-medium px-2.5 py-1.5 rounded-lg hover:bg-[#FFF1F4]"
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Report Account Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await apiFetch('/api/reports', {
                method: 'POST',
                body: JSON.stringify({ targetType: 'user', targetId: profile.id, reason: reportReason }),
              });
              setShowReportModal(false);
            }}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4"
          >
            <h4 className="text-base font-semibold">Reportar a @{profile.username}</h4>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2.5 text-sm"
            >
              <option>Acoso o suplantación</option>
              <option>Spam o bot no autorizado</option>
              <option>Contenido inapropiado</option>
              <option>Otro motivo</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowReportModal(false)} className="px-4 py-2 text-xs">
                Cancelar
              </button>
              <button type="submit" className="px-4 py-2 rounded-xl bg-[#D95B7B] text-white text-xs font-semibold">
                Enviar reporte
              </button>
            </div>
          </form>
        </div>
      )}
      <ConfirmModal
        open={confirmDeleteHlId !== null}
        title="Eliminar destacado"
        message="¿Deseas eliminar esta colección de destacados de tu perfil?"
        confirmLabel="Sí, eliminar"
        onCancel={() => setConfirmDeleteHlId(null)}
        onConfirm={() => {
          if (confirmDeleteHlId !== null) {
            const id = confirmDeleteHlId;
            setConfirmDeleteHlId(null);
            handleDeleteHighlight(id);
          }
        }}
      />

      <ConfirmModal
        open={confirmDeleteDraftId !== null}
        title="Eliminar borrador"
        message="¿Seguro que deseas descartar este borrador?"
        confirmLabel="Eliminar borrador"
        onCancel={() => setConfirmDeleteDraftId(null)}
        onConfirm={() => {
          if (confirmDeleteDraftId !== null) {
            const id = confirmDeleteDraftId;
            setConfirmDeleteDraftId(null);
            handleDeleteDraft(id);
          }
        }}
      />

      <CloseFriendsModal
        open={showCloseFriendsModal}
        me={me}
        onClose={() => setShowCloseFriendsModal(false)}
        onUpdated={(ringColor) => {
          onUserUpdated({ ...me, closeFriendsRingColor: ringColor });
          setProfile((prev) => (prev ? { ...prev, closeFriendsRingColor: ringColor } : prev));
        }}
      />

      {cropState && (
        <ImageCropModal
          open={cropState.open}
          mode={cropState.mode}
          initialFile={cropState.file}
          initialUrl={cropState.initialUrl}
          onClose={() => setCropState(null)}
          onSaved={handleCroppedImageSaved}
        />
      )}
    </div>
  );
};
