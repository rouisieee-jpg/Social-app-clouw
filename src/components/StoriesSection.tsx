import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  Heart,
  MapPin,
  Music,
  Pause,
  Play,
  Plus,
  Send,
  Share2,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl } from '../lib/api';
import { PublicUser, SelfUser, StoryGroup, StoryItem } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';
import { formatSec } from './MusicFragmentPicker';
import { StoryEditorModal } from './StoryEditorModal';

const QUICK_REACTIONS = ['❤️', '🔥', '😂', '😮', '👏'];
const STORY_DURATION_MS = 6000;

function computeRemainingTime(expiresAt: string): string {
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Por expirar';
  const totalMins = Math.floor(diffMs / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours > 0) return `Quedan ${hours}h ${mins}m`;
  return `Quedan ${Math.max(1, mins)}m`;
}

export const StoriesSection: React.FC<{
  me: SelfUser;
  storyGroups: StoryGroup[];
  onRefresh: () => void;
  onOpenProfile: (username: string) => void;
}> = ({ me, storyGroups, onRefresh, onOpenProfile }) => {
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState(0);
  const [progress, setProgress] = useState(0);
  const [isHoldingPause, setIsHoldingPause] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);

  const [replyText, setReplyText] = useState('');
  const [replyFeedback, setReplyFeedback] = useState('');
  const [viewersList, setViewersList] = useState<{ viewedAt: string; user: PublicUser | null }[] | null>(null);
  const [likesList, setLikesList] = useState<{ createdAt: string; user: PublicUser | null }[] | null>(null);
  const [localLikesState, setLocalLikesState] = useState<Record<number, { isLiked: boolean; likesCount: number }>>({});

  // Share story drawer
  const [showShareDrawer, setShowShareDrawer] = useState(false);
  const [shareQuery, setShareQuery] = useState('');
  const [shareUsers, setShareUsers] = useState<PublicUser[]>([]);

  // Delete confirmation
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Story music playback
  const [musicPlaying, setMusicPlaying] = useState(false);
  const storyAudioRef = useRef<HTMLAudioElement | null>(null);
  const storyVideoRef = useRef<HTMLVideoElement | null>(null);

  // Touch swipe tracking
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const didMarkViewedRef = useRef(false);
  const [localViewedIds, setLocalViewedIds] = useState<Set<number>>(() => new Set());

  // Story editor modal
  const [showEditor, setShowEditor] = useState(false);

  const myGroupIndex = storyGroups.findIndex((g) => g.author.id === me.id);
  const activeGroup = viewerGroupIdx !== null ? storyGroups[viewerGroupIdx] : null;
  const activeStory: StoryItem | null = activeGroup ? activeGroup.stories[viewerStoryIdx] || null : null;

  const isPaused =
    isHoldingPause ||
    isInputFocused ||
    Boolean(viewersList) ||
    Boolean(likesList) ||
    showShareDrawer ||
    confirmDelete;

  const currentLikeState = activeStory
    ? localLikesState[activeStory.id] ?? {
        isLiked: Boolean(activeStory.isLiked),
        likesCount: activeStory.likesCount || 0,
      }
    : { isLiked: false, likesCount: 0 };

  const closeViewer = () => {
    setViewerGroupIdx(null);
    setViewersList(null);
    setLikesList(null);
    setShowShareDrawer(false);
    setConfirmDelete(false);
    storyAudioRef.current?.pause();
    setMusicPlaying(false);
    if (didMarkViewedRef.current) {
      didMarkViewedRef.current = false;
      onRefresh();
    }
  };

  const handleNext = () => {
    if (!activeGroup || viewerGroupIdx === null) return;
    setViewersList(null);
    setLikesList(null);
    setShowShareDrawer(false);
    setProgress(0);
    if (viewerStoryIdx + 1 < activeGroup.stories.length) {
      setViewerStoryIdx(viewerStoryIdx + 1);
    } else if (viewerGroupIdx + 1 < storyGroups.length) {
      setViewerGroupIdx(viewerGroupIdx + 1);
      setViewerStoryIdx(0);
    } else {
      closeViewer();
    }
  };

  const handlePrev = () => {
    if (!activeGroup || viewerGroupIdx === null) return;
    setViewersList(null);
    setLikesList(null);
    setShowShareDrawer(false);
    setProgress(0);
    if (viewerStoryIdx > 0) {
      setViewerStoryIdx(viewerStoryIdx - 1);
    } else if (viewerGroupIdx > 0) {
      const prevGroup = storyGroups[viewerGroupIdx - 1];
      setViewerGroupIdx(viewerGroupIdx - 1);
      setViewerStoryIdx(Math.max(0, prevGroup.stories.length - 1));
    }
  };

  // Mark story as viewed & reset progress + music fragment
  useEffect(() => {
    if (!activeStory) return;
    setProgress(0);
    const viewedStoryId = activeStory.id;
    apiFetch(`/api/stories/${viewedStoryId}/view`, { method: 'POST' })
      .then(() => {
        didMarkViewedRef.current = true;
        setLocalViewedIds((prev) => {
          if (prev.has(viewedStoryId)) return prev;
          const next = new Set(prev);
          next.add(viewedStoryId);
          return next;
        });
      })
      .catch(() => {});

    const audio = storyAudioRef.current;
    if (audio) {
      audio.pause();
      audio.ontimeupdate = null;
      setMusicPlaying(false);
      if (activeStory.musicPreviewUrl) {
        const startSec = Math.max(0, activeStory.musicStartSec ?? 0);
        const durSec = Math.max(3, activeStory.musicDurationSec ?? 15);
        const endSec = Math.min(30, startSec + durSec);
        audio.src = resolveMediaUrl(activeStory.musicPreviewUrl);
        audio.onloadedmetadata = () => {
          try {
            audio.currentTime = startSec;
          } catch {
            // Ignore seek before buffer
          }
        };
        audio.ontimeupdate = () => {
          if (audio.currentTime >= endSec) {
            audio.currentTime = startSec;
          }
        };
        audio
          .play()
          .then(() => {
            if (startSec > 0 && Math.abs(audio.currentTime - startSec) > 1.5) {
              try {
                audio.currentTime = startSec;
              } catch {
                // Ignore
              }
            }
            setMusicPlaying(true);
          })
          .catch(() => setMusicPlaying(false));
      }
    }
  }, [activeStory?.id]);

  // Auto-advance progress timer for image stories
  useEffect(() => {
    if (!activeStory || activeStory.mediaType === 'video' || isPaused) return;
    const intervalMs = 50;
    const step = (intervalMs / STORY_DURATION_MS) * 100;
    const timer = setInterval(() => {
      setProgress((prev) => {
        if (prev + step >= 100) {
          clearInterval(timer);
          setTimeout(handleNext, 0);
          return 100;
        }
        return prev + step;
      });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [activeStory?.id, activeStory?.mediaType, isPaused, viewerGroupIdx, viewerStoryIdx]);

  // Sync video pause/play when user holds screen
  useEffect(() => {
    const vid = storyVideoRef.current;
    if (!vid || !activeStory || activeStory.mediaType !== 'video') return;
    if (isPaused) vid.pause();
    else vid.play().catch(() => {});
  }, [isPaused, activeStory?.id]);

  // Search users for share drawer
  useEffect(() => {
    if (!showShareDrawer) return;
    const t = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(shareQuery)}`)
        .then((res) => setShareUsers(res.users.filter((u) => u.id !== me.id).slice(0, 20)))
        .catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [showShareDrawer, shareQuery]);

  const handleToggleLike = async () => {
    if (!activeStory) return;
    const prev = currentLikeState;
    const optimistic = {
      isLiked: !prev.isLiked,
      likesCount: Math.max(0, prev.likesCount + (prev.isLiked ? -1 : 1)),
    };
    setLocalLikesState((s) => ({ ...s, [activeStory.id]: optimistic }));
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/stories/${activeStory.id}/like`, {
        method: 'POST',
      });
      setLocalLikesState((s) => ({ ...s, [activeStory.id]: { isLiked: res.liked, likesCount: res.likesCount } }));
    } catch {
      setLocalLikesState((s) => ({ ...s, [activeStory.id]: prev }));
    }
  };

  const handleShowLikes = async () => {
    if (!activeStory) return;
    try {
      const res = await apiFetch<{ likes: { createdAt: string; user: PublicUser | null }[] }>(
        `/api/stories/${activeStory.id}/likes`
      );
      setLikesList(res.likes);
    } catch {
      // Ignore
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeStory || !replyText.trim()) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ content: replyText.trim() }),
      });
      setReplyText('');
      setReplyFeedback('Respuesta enviada al chat');
      setTimeout(() => setReplyFeedback(''), 2200);
    } catch (err: any) {
      setReplyFeedback(err.message || 'No se pudo enviar');
    }
  };

  const handleQuickReact = async (emoji: string) => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      });
      setReplyFeedback(`Reacción ${emoji} enviada`);
      setTimeout(() => setReplyFeedback(''), 2000);
    } catch (err: any) {
      setReplyFeedback(err.message || 'No se pudo reaccionar');
    }
  };

  const handleShareToUser = async (targetUserId: number) => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}/share`, {
        method: 'POST',
        body: JSON.stringify({ targetUserId }),
      });
      setShowShareDrawer(false);
      setReplyFeedback('Historia compartida en el chat');
      setTimeout(() => setReplyFeedback(''), 2200);
    } catch (err: any) {
      setReplyFeedback(err.message || 'No se pudo compartir');
    }
  };

  const handleShowViewers = async () => {
    if (!activeStory) return;
    try {
      const res = await apiFetch<{ viewers: { viewedAt: string; user: PublicUser | null }[] }>(
        `/api/stories/${activeStory.id}/viewers`
      );
      setViewersList(res.viewers);
    } catch {
      // Ignore
    }
  };

  const handleDeleteStory = async () => {
    if (!activeStory) return;
    try {
      await apiFetch(`/api/stories/${activeStory.id}`, { method: 'DELETE' });
      closeViewer();
      onRefresh();
    } catch {
      setConfirmDelete(false);
    }
  };

  const isOwnerOrAdmin =
    activeGroup && (activeGroup.author.id === me.id || me.role === 'owner' || me.role === 'admin');

  return (
    <>
      <audio ref={storyAudioRef} loop className="hidden" />

      <div className="flex items-center gap-4 overflow-x-auto no-scrollbar py-3 px-1">
        {/* Own Story Trigger */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                if (myGroupIndex >= 0) {
                  setViewerGroupIdx(myGroupIndex);
                  setViewerStoryIdx(0);
                } else {
                  setShowEditor(true);
                }
              }}
              className="focus:outline-none"
            >
              <UserAvatar
                user={me}
                size="lg"
                storyRing={(() => {
                  if (myGroupIndex < 0) return 'none';
                  const myGroup = storyGroups[myGroupIndex];
                  const hasUnviewedCf = myGroup.stories.some(
                    (s) => s.visibility === 'close_friends' && !s.viewed && !localViewedIds.has(s.id)
                  );
                  const hasAnyUnviewed = myGroup.stories.some((s) => !s.viewed && !localViewedIds.has(s.id));
                  if (hasUnviewedCf) return 'close_friends';
                  if (hasAnyUnviewed) return 'unviewed';
                  return 'viewed';
                })()}
                storyRingColor={me.closeFriendsRingColor || '#34D399'}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowEditor(true)}
              aria-label="Subir historia"
              className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-[#8B7EC8] text-white border-2 border-white dark:border-[#0B0B10] flex items-center justify-center hover:bg-[#7A6CB8]"
            >
              <Plus size={14} strokeWidth={2.6} />
            </button>
          </div>
          <span className="text-[11px] font-medium text-[#68617F] dark:text-[#A29BB8] max-w-[68px] truncate">
            Tu historia
          </span>
        </div>

        {/* Other Story Groups */}
        {storyGroups
          .filter((g) => g.author.id !== me.id)
          .map((group) => {
            const realIndex = storyGroups.findIndex((x) => x.author.id === group.author.id);
            const hasUnviewedCf = group.stories.some(
              (s) => s.visibility === 'close_friends' && !s.viewed && !localViewedIds.has(s.id)
            );
            const hasAnyUnviewed = group.stories.some((s) => !s.viewed && !localViewedIds.has(s.id));
            const ringType = hasUnviewedCf
              ? 'close_friends'
              : hasAnyUnviewed
                ? 'unviewed'
                : 'viewed';
            return (
              <button
                key={group.author.id}
                type="button"
                onClick={() => {
                  setViewerGroupIdx(realIndex);
                  setViewerStoryIdx(0);
                  setViewersList(null);
                  setLikesList(null);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 focus:outline-none"
              >
                <UserAvatar
                  user={group.author}
                  size="lg"
                  storyRing={ringType}
                  storyRingColor={group.author.closeFriendsRingColor || '#34D399'}
                />
                <span className="text-[11px] font-medium max-w-[70px] truncate">
                  {group.author.alias}
                </span>
              </button>
            );
          })}
      </div>

      {/* Fullscreen Instagram-Style Story Viewer */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center">
          <div className="relative w-full max-w-md h-full sm:h-[92vh] sm:rounded-3xl overflow-hidden bg-[#111018] flex flex-col select-none">
            {/* Top Safe Area Progress & Header Container */}
            <div
              className={`absolute top-0 inset-x-0 z-20 px-3 pt-3 safe-pt pb-4 bg-gradient-to-b from-black/70 via-black/35 to-transparent space-y-2.5 transition-opacity ${
                isHoldingPause ? 'opacity-40' : 'opacity-100'
              }`}
            >
              {/* Progress Bars */}
              <div className="flex gap-1.5">
                {activeGroup.stories.map((s, idx) => (
                  <div key={s.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                    <div
                      className="h-full bg-white transition-[width] duration-75 ease-linear"
                      style={{
                        width:
                          idx < viewerStoryIdx
                            ? '100%'
                            : idx === viewerStoryIdx
                              ? `${Math.min(100, progress)}%`
                              : '0%',
                      }}
                    />
                  </div>
                ))}
              </div>

              {/* Header Row */}
              <div className="flex items-center justify-between text-white">
                <button
                  type="button"
                  onClick={() => {
                    const uname = activeGroup.author.username;
                    closeViewer();
                    onOpenProfile(uname);
                  }}
                  className="flex items-center gap-2.5 text-left min-w-0"
                >
                  <UserAvatar user={activeGroup.author} size="sm" />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-semibold truncate">{activeGroup.author.alias}</span>
                      <VerificationBadge
                        badge={activeGroup.author.verificationBadge}
                        isVerified={activeGroup.author.isVerified}
                        isBot={activeGroup.author.isBot}
                        isOfficial={activeGroup.author.isOfficial}
                        size={12}
                      />
                      {activeStory.visibility === 'close_friends' && (
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold text-[#0B0B10]"
                          style={{ backgroundColor: activeGroup.author.closeFriendsRingColor || '#34D399' }}
                        >
                          <Star size={9} fill="currentColor" />
                          Mejores Amigos
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-white/75">
                      {formatRelativeTime(activeStory.createdAt)} · {computeRemainingTime(activeStory.expiresAt)}
                    </p>
                  </div>
                </button>

              <div className="flex items-center gap-1 shrink-0">
                {activeStory.musicPreviewUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!storyAudioRef.current) return;
                      if (musicPlaying) {
                        storyAudioRef.current.pause();
                        setMusicPlaying(false);
                      } else {
                        storyAudioRef.current.play().catch(() => {});
                        setMusicPlaying(true);
                      }
                    }}
                    className="p-2 rounded-full bg-black/40 hover:bg-black/65 text-white"
                    aria-label={musicPlaying ? 'Pausar música' : 'Reproducir música'}
                  >
                    {musicPlaying ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                )}
                {isOwnerOrAdmin && (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="p-2 rounded-full bg-black/40 hover:bg-black/65 text-white"
                    aria-label="Eliminar historia"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={closeViewer}
                  className="p-2 rounded-full bg-black/40 hover:bg-black/65 text-white"
                  aria-label="Cerrar historia"
                >
                  <X size={18} />
                </button>
              </div>
              </div>
            </div>

            {/* Interactive Media Stage: Press & hold to pause, swipe or tap left/right */}
            <div
              className="relative flex-1 flex items-center justify-center bg-black touch-pan-y"
              onPointerDown={() => setIsHoldingPause(true)}
              onPointerUp={() => setIsHoldingPause(false)}
              onPointerCancel={() => setIsHoldingPause(false)}
              onPointerLeave={() => setIsHoldingPause(false)}
              onTouchStart={(e) => {
                const t = e.touches[0];
                touchStartRef.current = { x: t.clientX, y: t.clientY, time: Date.now() };
              }}
              onTouchEnd={(e) => {
                setIsHoldingPause(false);
                const start = touchStartRef.current;
                if (!start) return;
                const t = e.changedTouches[0];
                const dx = t.clientX - start.x;
                const dy = t.clientY - start.y;
                if (dy > 90 && Math.abs(dy) > Math.abs(dx)) {
                  closeViewer();
                } else if (dx > 45 && Math.abs(dx) > Math.abs(dy)) {
                  handlePrev();
                } else if (dx < -45 && Math.abs(dx) > Math.abs(dy)) {
                  handleNext();
                }
                touchStartRef.current = null;
              }}
            >
              {activeStory.mediaType === 'video' ? (
                <video
                  ref={storyVideoRef}
                  src={resolveMediaUrl(activeStory.mediaUrl)}
                  autoPlay
                  playsInline
                  onTimeUpdate={(e) => {
                    const v = e.currentTarget;
                    if (v.duration > 0) setProgress((v.currentTime / v.duration) * 100);
                  }}
                  onEnded={handleNext}
                  className="w-full h-full object-contain"
                />
              ) : (
                <img
                  src={resolveMediaUrl(activeStory.mediaUrl)}
                  alt={activeStory.caption || 'Historia'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover pointer-events-none"
                />
              )}

              {/* Tap Navigation Zones */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrev();
                }}
                className="absolute inset-y-16 left-0 w-[26%] flex items-center justify-start pl-2 text-white/70 hover:text-white"
                aria-label="Historia anterior"
              >
                <span className="hidden sm:flex p-1.5 rounded-full bg-black/30">
                  <ChevronLeft size={20} />
                </span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNext();
                }}
                className="absolute inset-y-16 right-0 w-[26%] flex items-center justify-end pr-2 text-white/70 hover:text-white"
                aria-label="Siguiente historia"
              >
                <span className="hidden sm:flex p-1.5 rounded-full bg-black/30">
                  <ChevronRight size={20} />
                </span>
              </button>

              {/* Story Metadata Chips (Music, Location, Mentions, Hashtags) */}
              {(activeStory.musicTitle ||
                activeStory.location ||
                (activeStory.mentions && activeStory.mentions.length > 0) ||
                activeStory.hashtags) && (
                <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-wrap items-center justify-center gap-1.5">
                  {activeStory.musicTitle && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 text-[11px] text-white font-medium">
                      <Music size={12} className="text-[#C6B9F4]" />
                      {activeStory.musicTitle} · {activeStory.musicArtist} · {formatSec(activeStory.musicStartSec ?? 0)}–{formatSec((activeStory.musicStartSec ?? 0) + (activeStory.musicDurationSec ?? 15))}
                    </span>
                  )}
                  {activeStory.location && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/70 text-[11px] text-white">
                      <MapPin size={11} className="text-[#F2B8C6]" />
                      {activeStory.location}
                    </span>
                  )}
                  {activeStory.mentions?.map((uname) => (
                    <button
                      key={uname}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeViewer();
                        onOpenProfile(uname);
                      }}
                      className="px-2.5 py-1 rounded-full bg-black/60 text-[11px] font-semibold text-[#A8C8F0] hover:bg-black/80"
                    >
                      @{uname}
                    </button>
                  ))}
                  {activeStory.hashtags && (
                    <span className="px-2.5 py-1 rounded-full bg-black/60 text-[11px] text-white/90">
                      {activeStory.hashtags}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Bottom Footer Interactions */}
            <div className="px-3.5 pt-3.5 pb-4 safe-pb-keyboard bg-gradient-to-t from-black/95 via-black/75 to-black/30 text-white space-y-2.5 z-20">
              {activeStory.caption && <p className="text-sm text-center">{activeStory.caption}</p>}

              {/* Quick Emoji Reactions (only for other people's stories) */}
              {activeGroup.author.id !== me.id && (
                <div className="flex items-center justify-center gap-2">
                  {QUICK_REACTIONS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => handleQuickReact(emoji)}
                      className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/25 hover:scale-110 transition-transform text-lg flex items-center justify-center"
                      aria-label={`Reaccionar ${emoji}`}
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
              )}

              {/* Actions Row */}
              <div className="flex items-center gap-2">
                {activeGroup.author.id === me.id ? (
                  <div className="flex-1 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleShowViewers}
                        className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 px-3 py-2 rounded-full"
                      >
                        <Eye size={14} />
                        <span className="tabular-nums">{activeStory.viewsCount || 0} vistas</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleShowLikes}
                        className="inline-flex items-center gap-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 px-3 py-2 rounded-full"
                      >
                        <Heart size={14} className="text-[#F2B8C6] fill-[#F2B8C6]" />
                        <span className="tabular-nums">{currentLikeState.likesCount}</span>
                      </button>
                    </div>
                    {activeStory.visibility !== 'close_friends' && (
                      <button
                        type="button"
                        onClick={() => setShowShareDrawer(true)}
                        className="p-2.5 rounded-full bg-white/15 hover:bg-white/25"
                        aria-label="Compartir historia"
                      >
                        <Share2 size={15} />
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    <form onSubmit={handleReply} className="flex-1 flex items-center gap-2">
                      <input
                        type="text"
                        value={replyText}
                        onFocus={() => setIsInputFocused(true)}
                        onBlur={() => setIsInputFocused(false)}
                        onChange={(e) => setReplyText(e.target.value)}
                        placeholder={`Responder a ${activeGroup.author.alias}...`}
                        className="flex-1 rounded-full bg-white/15 border border-white/25 px-4 py-2 text-xs text-white placeholder:text-white/65 outline-none min-h-[40px]"
                      />
                      {replyText.trim() && (
                        <button
                          type="submit"
                          className="p-2.5 rounded-full bg-[#8B7EC8] text-white min-h-[40px] min-w-[40px] flex items-center justify-center"
                          aria-label="Enviar respuesta"
                        >
                          <Send size={15} />
                        </button>
                      )}
                    </form>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={handleToggleLike}
                        className="p-2.5 rounded-full bg-white/10 hover:bg-white/20 flex items-center gap-1"
                        aria-label="Me gusta en historia"
                      >
                        <Heart
                          size={18}
                          className={currentLikeState.isLiked ? 'text-[#F2B8C6] fill-[#F2B8C6]' : 'text-white'}
                        />
                        {currentLikeState.likesCount > 0 && (
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              handleShowLikes();
                            }}
                            className="text-[11px] tabular-nums underline-offset-2 hover:underline"
                          >
                            {currentLikeState.likesCount}
                          </span>
                        )}
                      </button>

                      {activeStory.visibility !== 'close_friends' && (
                        <button
                          type="button"
                          onClick={() => setShowShareDrawer(true)}
                          className="p-2.5 rounded-full bg-white/10 hover:bg-white/20"
                          aria-label="Compartir historia"
                        >
                          <Share2 size={16} />
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>

              {replyFeedback && <p className="text-xs text-center text-[#A8C8F0]">{replyFeedback}</p>}
            </div>

            {/* Viewers Drawer (Owner only) */}
            {viewersList && (
              <div className="absolute inset-x-0 bottom-0 max-h-[58%] rounded-t-3xl bg-white dark:bg-[#14131C] text-[#191625] dark:text-[#F4F2FA] p-5 safe-pb overflow-y-auto z-30 shadow-2xl">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold">Visto por ({viewersList.length})</h4>
                  <button type="button" onClick={() => setViewersList(null)} className="text-xs font-semibold text-[#8B7EC8]">
                    Cerrar
                  </button>
                </div>
                {viewersList.length === 0 ? (
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Nadie ha visto esta historia aún.</p>
                ) : (
                  <div className="space-y-3">
                    {viewersList.map((v, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          if (v.user) {
                            closeViewer();
                            onOpenProfile(v.user.username);
                          }
                        }}
                        className="w-full flex items-center justify-between text-left"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserAvatar user={v.user} size="sm" />
                          <div>
                            <p className="text-xs font-semibold">{v.user?.alias}</p>
                            <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">@{v.user?.username}</p>
                          </div>
                        </div>
                        <span className="text-[11px] text-[#68617F]">{formatRelativeTime(v.viewedAt)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Likes List Drawer */}
            {likesList && (
              <div className="absolute inset-x-0 bottom-0 max-h-[58%] rounded-t-3xl bg-white dark:bg-[#14131C] text-[#191625] dark:text-[#F4F2FA] p-5 overflow-y-auto z-30 shadow-2xl">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold">Me gusta ({likesList.length})</h4>
                  <button type="button" onClick={() => setLikesList(null)} className="text-xs font-semibold text-[#8B7EC8]">
                    Cerrar
                  </button>
                </div>
                {likesList.length === 0 ? (
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Aún no hay me gusta en esta historia.</p>
                ) : (
                  <div className="space-y-3">
                    {likesList.map((l, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => {
                          if (l.user) {
                            closeViewer();
                            onOpenProfile(l.user.username);
                          }
                        }}
                        className="w-full flex items-center justify-between text-left"
                      >
                        <div className="flex items-center gap-2.5">
                          <UserAvatar user={l.user} size="sm" />
                          <div>
                            <p className="text-xs font-semibold">{l.user?.alias}</p>
                            <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">@{l.user?.username}</p>
                          </div>
                        </div>
                        <Heart size={14} className="text-[#F2B8C6] fill-[#F2B8C6]" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Share Story Drawer */}
            {showShareDrawer && (
              <div className="absolute inset-x-0 bottom-0 max-h-[60%] rounded-t-3xl bg-white dark:bg-[#14131C] text-[#191625] dark:text-[#F4F2FA] p-5 flex flex-col gap-3 z-30 shadow-2xl">
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-semibold">Compartir historia por chat</h4>
                  <button type="button" onClick={() => setShowShareDrawer(false)} className="text-xs font-semibold text-[#8B7EC8]">
                    Cerrar
                  </button>
                </div>
                <input
                  type="text"
                  value={shareQuery}
                  onChange={(e) => setShareQuery(e.target.value)}
                  placeholder="Buscar persona..."
                  className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs outline-none"
                />
                <div className="overflow-y-auto space-y-2">
                  {shareUsers.map((u) => (
                    <div key={u.id} className="flex items-center justify-between py-1">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar user={u} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{u.alias}</p>
                          <p className="text-[11px] text-[#68617F] truncate">@{u.username}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleShareToUser(u.id)}
                        className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold shrink-0"
                      >
                        Enviar
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Visual Story Editor */}
      <StoryEditorModal
        open={showEditor}
        me={me}
        onClose={() => setShowEditor(false)}
        onPublished={onRefresh}
      />

      {/* Delete Confirmation */}
      <ConfirmModal
        open={confirmDelete}
        title="Eliminar historia"
        message="¿Seguro que quieres eliminar esta historia? Dejará de estar visible para todos."
        confirmLabel="Eliminar historia"
        onCancel={() => setConfirmDelete(false)}
        onConfirm={handleDeleteStory}
      />
    </>
  );
};
