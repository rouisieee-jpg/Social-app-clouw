import React, { useState } from 'react';
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  Lock,
  MapPin,
  MessageCircle,
  MessageSquareOff,
  MoreHorizontal,
  Pencil,
  Repeat2,
  Send,
  Share2,
  Star,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl } from '../lib/api';
import { CommentItem, PostItem, PostMediaItem, PublicUser } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';
import { CreatePostModal } from './CreatePostModal';
import { MusicBadgePlayer } from './MusicFragmentPicker';

export const PostCard: React.FC<{
  post: PostItem;
  currentUserId: number;
  currentUserRole: string;
  onOpenProfile: (username: string) => void;
  onOpenHashtag?: (tag: string) => void;
  onUpdated: (post: PostItem) => void;
  onDeleted: (postId: number) => void;
  onRepostToggled?: (postId: number, reposted: boolean, repostsCount: number) => void;
}> = ({
  post,
  currentUserId,
  currentUserRole,
  onOpenProfile,
  onOpenHashtag,
  onUpdated,
  onDeleted,
  onRepostToggled,
}) => {
  const [showMenu, setShowMenu] = useState(false);
  const [editing, setEditing] = useState(false);

  const [mediaIdx, setMediaIdx] = useState(0);
  const [showTags, setShowTags] = useState(false);
  const [showAltText, setShowAltText] = useState(false);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [commentMenuId, setCommentMenuId] = useState<number | null>(null);

  const [confirmDeletePost, setConfirmDeletePost] = useState(false);
  const [confirmDeleteComment, setConfirmDeleteComment] = useState<CommentItem | null>(null);
  const [confirmUnrepost, setConfirmUnrepost] = useState(false);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Contenido inapropiado');
  const [reportDetails, setReportDetails] = useState('');
  const [toast, setToast] = useState('');

  const isAdmin = currentUserRole === 'owner' || currentUserRole === 'admin';
  const canModify = post.authorId === currentUserId || isAdmin;
  const isRepostCard = Boolean(post.repostedBy);
  const isEdited =
    post.updatedAt &&
    post.createdAt &&
    new Date(post.updatedAt).getTime() - new Date(post.createdAt).getTime() > 5000;

  const mediaList: PostMediaItem[] =
    post.mediaItems && post.mediaItems.length > 0
      ? post.mediaItems
      : [{ url: post.mediaUrl, mediaType: post.mediaType, altText: '' }];
  const safeMediaIdx = Math.min(mediaIdx, Math.max(0, mediaList.length - 1));
  const currentMedia = mediaList[safeMediaIdx] || mediaList[0];
  const currentPhotoTags = (post.photoTags || []).filter((t) => t.mediaIndex === safeMediaIdx);

  const allowComments = post.allowComments !== false;
  const allowReposts = post.allowReposts !== false;

  const triggerToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2400);
  };

  const handleToggleLike = async () => {
    const prevLiked = post.isLiked;
    const prevCount = post.likesCount;
    onUpdated({
      ...post,
      isLiked: !prevLiked,
      likesCount: prevLiked ? Math.max(0, prevCount - 1) : prevCount + 1,
    });
    try {
      const res = await apiFetch<{ liked: boolean; likesCount: number }>(`/api/posts/${post.id}/like`, {
        method: 'POST',
      });
      onUpdated({ ...post, isLiked: res.liked, likesCount: res.likesCount });
    } catch {
      onUpdated({ ...post, isLiked: prevLiked, likesCount: prevCount });
    }
  };

  const handleToggleRepost = async () => {
    if (!allowReposts && !post.isReposted) {
      triggerToast('El autor desactivó los reposts en esta publicación');
      return;
    }
    const prevReposted = Boolean(post.isReposted);
    const prevCount = post.repostsCount ?? 0;
    const optimisticReposted = !prevReposted;
    const optimisticCount = prevReposted ? Math.max(0, prevCount - 1) : prevCount + 1;

    onUpdated({
      ...post,
      isReposted: optimisticReposted,
      repostsCount: optimisticCount,
    });

    try {
      const res = await apiFetch<{ reposted: boolean; repostsCount: number }>(
        `/api/posts/${post.id}/repost`,
        { method: 'POST' }
      );
      onUpdated({
        ...post,
        isReposted: res.reposted,
        repostsCount: res.repostsCount,
      });
      onRepostToggled?.(post.id, res.reposted, res.repostsCount);
      triggerToast(res.reposted ? 'Reposteado en tu perfil' : 'Repost eliminado');
    } catch (err: any) {
      onUpdated({ ...post, isReposted: prevReposted, repostsCount: prevCount });
      triggerToast(err.message || 'No se pudo repostear');
    }
  };

  const handleRemoveOwnRepost = async () => {
    setDeletingBusy(true);
    try {
      const res = await apiFetch<{ reposted: boolean; repostsCount: number }>(
        `/api/posts/${post.id}/repost`,
        { method: 'DELETE' }
      );
      setConfirmUnrepost(false);
      onUpdated({ ...post, isReposted: false, repostsCount: res.repostsCount });
      onRepostToggled?.(post.id, false, res.repostsCount);
      triggerToast('Repost eliminado');
    } catch (err: any) {
      triggerToast(err.message || 'No se pudo eliminar el repost');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleToggleSave = async () => {
    const prev = post.isSaved;
    onUpdated({ ...post, isSaved: !prev });
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/posts/${post.id}/save`, { method: 'POST' });
      onUpdated({ ...post, isSaved: res.saved });
      triggerToast(res.saved ? 'Guardado en tu perfil' : 'Quitado de guardados');
    } catch {
      onUpdated({ ...post, isSaved: prev });
    }
  };

  const handleShare = async () => {
    const shareText = `${post.author?.alias || 'CLOUW'} en CLOUW: ${post.caption || 'Mira esta publicación'}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'CLOUW', text: shareText, url: window.location.href });
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} — ${window.location.href}`);
        triggerToast('Enlace copiado al portapapeles');
      }
    } catch {
      // User dismissed share sheet
    }
  };

  const loadComments = async () => {
    if (!showComments) {
      setShowComments(true);
      setLoadingComments(true);
      try {
        const res = await apiFetch<{ comments: CommentItem[] }>(`/api/posts/${post.id}/comments`);
        setComments(res.comments);
      } catch {
        // Ignore
      } finally {
        setLoadingComments(false);
      }
    } else {
      setShowComments(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    try {
      const res = await apiFetch<{ comment: CommentItem }>(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: commentText.trim(),
          parentCommentId: replyTo?.id || null,
        }),
      });
      setComments((prev) => [...prev, res.comment]);
      onUpdated({ ...post, commentsCount: post.commentsCount + 1 });
      setCommentText('');
      setReplyTo(null);
    } catch (err: any) {
      triggerToast(err.message || 'No se pudo comentar');
    }
  };

  const handleDeleteComment = async () => {
    if (!confirmDeleteComment) return;
    setDeletingBusy(true);
    try {
      await apiFetch(`/api/comments/${confirmDeleteComment.id}`, { method: 'DELETE' });
      setComments((prev) => prev.filter((c) => c.id !== confirmDeleteComment.id));
      onUpdated({ ...post, commentsCount: Math.max(0, post.commentsCount - 1) });
      setConfirmDeleteComment(null);
      triggerToast('Comentario eliminado');
    } catch (err: any) {
      triggerToast(err.message || 'No se pudo eliminar el comentario');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleDelete = async () => {
    setDeletingBusy(true);
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      setConfirmDeletePost(false);
      onDeleted(post.id);
    } catch (err: any) {
      triggerToast(err.message || 'No se pudo eliminar');
    } finally {
      setDeletingBusy(false);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: post.id,
          reason: reportReason,
          details: reportDetails,
        }),
      });
      setShowReportModal(false);
      setReportDetails('');
      triggerToast('Reporte enviado al equipo de moderación');
    } catch (err: any) {
      triggerToast(err.message || 'Error al reportar');
    }
  };

  const renderRichCaption = (text: string) => {
    const parts = text.split(/(#[a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]+|@[a-zA-Z0-9_]+)/g);
    return parts.map((part, idx) => {
      if (part.startsWith('#') && part.length > 1) {
        const tag = part.slice(1).toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onOpenHashtag?.(tag)}
            className="text-[#6F5EB5] dark:text-[#BDB0F2] font-semibold hover:underline"
          >
            {part}
          </button>
        );
      }
      if (part.startsWith('@') && part.length > 1) {
        const uname = part.slice(1).toLowerCase();
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onOpenProfile(uname)}
            className="text-[#5B8FD9] dark:text-[#93C5FD] font-semibold hover:underline"
          >
            {part}
          </button>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
  };

  const author: PublicUser | null = post.author;

  return (
    <article
      className={`mb-6 transition-colors ${
        isRepostCard
          ? 'rounded-3xl bg-[#F9F7FE] dark:bg-[#13111B] border border-[#DFD6FA] dark:border-[#2C2740] p-3.5 sm:p-4'
          : 'border-b border-[#E6E0F4] dark:border-[#242133] pb-6'
      }`}
    >
      {/* Visual Repost Banner */}
      {post.repostedBy && (
        <div className="flex items-center justify-between gap-2 mb-3 pb-2 border-b border-[#E6E0F4]/70 dark:border-[#2A253D] text-xs">
          <button
            type="button"
            onClick={() => post.repostedBy && onOpenProfile(post.repostedBy.username)}
            className="inline-flex items-center gap-1.5 font-semibold text-[#6F5EB5] dark:text-[#BDB0F2] hover:underline min-w-0"
          >
            <Repeat2 size={14} className="shrink-0" />
            <span className="truncate">
              Reposteado por {post.repostedBy.id === currentUserId ? 'ti' : `@${post.repostedBy.username}`}
            </span>
            {post.repostedAt && (
              <span className="font-normal text-[#68617F] dark:text-[#A29BB8] shrink-0">
                · {formatRelativeTime(post.repostedAt)}
              </span>
            )}
          </button>

          {post.repostedBy.id === currentUserId && (
            <button
              type="button"
              onClick={() => setConfirmUnrepost(true)}
              className="text-[11px] font-medium text-[#C84361] hover:underline shrink-0"
            >
              Quitar repost
            </button>
          )}
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between px-1 mb-3">
        <button
          type="button"
          onClick={() => author && onOpenProfile(author.username)}
          className="flex items-center gap-3 text-left min-w-0"
        >
          <UserAvatar user={author} size="md" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-sm truncate">{author?.alias || author?.username}</span>
              <VerificationBadge
                badge={author?.verificationBadge}
                isVerified={author?.isVerified}
                isBot={author?.isBot}
                isOfficial={author?.isOfficial}
                category={author?.verificationCategory}
              />
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#68617F] dark:text-[#A29BB8] flex-wrap">
              <span className="truncate">@{author?.username}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(post.createdAt)}</span>
              {isEdited && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Editado</span>
                </>
              )}
              {post.visibility === 'close_friends' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-[#10B981] font-medium">
                    <Star size={11} fill="currentColor" />
                    Mejores Amigos
                  </span>
                </>
              )}
              {post.visibility === 'followers' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-[#8B7EC8] font-medium">
                    <Users size={11} />
                    Seguidores
                  </span>
                </>
              )}
            </div>
            {post.location && (
              <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] flex items-center gap-1 mt-0.5">
                <MapPin size={11} className="text-[#8B7EC8] shrink-0" />
                <span className="truncate">{post.location}</span>
              </p>
            )}
          </div>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMenu(!showMenu)}
            className="p-2.5 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] text-[#68617F] dark:text-[#A29BB8] min-h-[40px] min-w-[40px] flex items-center justify-center"
            aria-label="Opciones de publicación"
          >
            <MoreHorizontal size={18} />
          </button>

          {showMenu && (
            <div className="absolute right-0 mt-1 w-52 rounded-2xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] py-1.5 z-20 shadow-lg">
              {post.isReposted && (
                <button
                  type="button"
                  onClick={() => {
                    setShowMenu(false);
                    setConfirmUnrepost(true);
                  }}
                  className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                >
                  <Repeat2 size={14} />
                  <span>Eliminar mi repost</span>
                </button>
              )}
              {canModify && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setEditing(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                  >
                    <Pencil size={14} />
                    <span>Editar publicación</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setConfirmDeletePost(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#C84361] flex items-center gap-2 hover:bg-[#FFF1F4] dark:hover:bg-[#2C161E]"
                  >
                    <Trash2 size={14} />
                    <span>Eliminar publicación</span>
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setShowReportModal(true);
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
              >
                <Flag size={14} />
                <span>Reportar publicación</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Multi-Media Carousel with Photo Tags & Alt Text */}
      <div
        onClick={() => {
          if (currentPhotoTags.length > 0) setShowTags((s) => !s);
        }}
        onDoubleClick={handleToggleLike}
        className="relative rounded-3xl overflow-hidden bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] select-none"
      >
        {currentMedia?.mediaType === 'video' ? (
          <video
            src={resolveMediaUrl(currentMedia.url)}
            controls
            playsInline
            onClick={(e) => e.stopPropagation()}
            className="w-full max-h-[560px] object-contain bg-black"
          />
        ) : (
          <img
            src={resolveMediaUrl(currentMedia?.url)}
            alt={currentMedia?.altText || post.caption || `Publicación de ${author?.alias || 'usuario'}`}
            referrerPolicy="no-referrer"
            className="w-full max-h-[580px] object-cover"
          />
        )}

        {/* Carousel Counter & Arrows */}
        {mediaList.length > 1 && (
          <>
            <span className="absolute top-3 right-3 px-2.5 py-1 rounded-full bg-black/60 text-white text-[11px] font-semibold tabular-nums backdrop-blur-sm">
              {safeMediaIdx + 1} / {mediaList.length}
            </span>
            {safeMediaIdx > 0 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMediaIdx((i) => Math.max(0, i - 1));
                  setShowAltText(false);
                }}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm"
                aria-label="Imagen anterior"
              >
                <ChevronLeft size={18} />
              </button>
            )}
            {safeMediaIdx < mediaList.length - 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMediaIdx((i) => Math.min(mediaList.length - 1, i + 1));
                  setShowAltText(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm"
                aria-label="Siguiente imagen"
              >
                <ChevronRight size={18} />
              </button>
            )}
          </>
        )}

        {/* Interactive Tagged People Overlay */}
        {showTags &&
          currentPhotoTags.map((tag) => (
            <button
              key={`${tag.mediaIndex}-${tag.username}`}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenProfile(tag.username);
              }}
              style={{ left: `${tag.x}%`, top: `${tag.y}%` }}
              className="absolute -translate-x-1/2 -translate-y-1/2 px-2.5 py-1 rounded-xl bg-black/80 hover:bg-[#8B7EC8] text-white text-[11px] font-semibold shadow-lg backdrop-blur-sm transition-colors"
            >
              @{tag.username}
            </button>
          ))}

        {/* Bottom-left Photo Tags Toggle Button */}
        {currentPhotoTags.length > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowTags((s) => !s);
            }}
            className="absolute bottom-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/65 text-white text-[11px] font-medium backdrop-blur-sm"
            aria-label="Ver etiquetas de personas"
          >
            <UserCheck size={12} />
            <span>{currentPhotoTags.length}</span>
          </button>
        )}

        {/* Bottom-right ALT Text Badge */}
        {currentMedia?.altText && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowAltText((v) => !v);
            }}
            className="absolute bottom-3 right-3 px-2 py-0.5 rounded-lg bg-black/65 text-white text-[10px] font-bold backdrop-blur-sm"
          >
            ALT
          </button>
        )}

        {showAltText && currentMedia?.altText && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-3 bottom-11 rounded-2xl bg-black/85 text-white text-xs p-3 backdrop-blur-md"
          >
            <p className="font-semibold text-[10px] uppercase tracking-wider text-white/70 mb-0.5">
              Texto alternativo
            </p>
            <p>{currentMedia.altText}</p>
          </div>
        )}
      </div>

      {/* Carousel Dots */}
      {mediaList.length > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-2.5">
          {mediaList.map((_, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setMediaIdx(i);
                setShowAltText(false);
              }}
              className={`h-1.5 rounded-full transition-all ${
                i === safeMediaIdx ? 'w-4 bg-[#8B7EC8]' : 'w-1.5 bg-[#D8D1EC] dark:bg-[#2F2B42]'
              }`}
              aria-label={`Ir a elemento ${i + 1}`}
            />
          ))}
        </div>
      )}

      {/* Music Fragment Badge */}
      {post.musicTitle && (
        <div className="mt-2.5 px-1">
          <MusicBadgePlayer
            title={post.musicTitle}
            artist={post.musicArtist}
            previewUrl={post.musicPreviewUrl}
            coverUrl={post.musicCoverUrl}
            startSec={post.musicStartSec ?? 0}
            durationSec={post.musicDurationSec ?? 15}
          />
        </div>
      )}

      {/* Actions */}
      <div className="flex items-center justify-between mt-3 px-1">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleLike}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl transition-colors min-h-[40px] ${
              post.isLiked
                ? 'text-[#D95B7B] dark:text-[#F29CB3]'
                : 'text-[#191625] dark:text-[#F4F2FA] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
            }`}
          >
            <Heart size={21} fill={post.isLiked ? 'currentColor' : 'none'} />
            <span className="text-xs font-semibold tabular-nums">{post.likesCount}</span>
          </button>

          <button
            type="button"
            onClick={loadComments}
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] transition-colors min-h-[40px]"
          >
            {allowComments ? <MessageCircle size={20} /> : <MessageSquareOff size={19} className="opacity-65" />}
            <span className="text-xs font-semibold tabular-nums">{post.commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRepost}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl transition-colors min-h-[40px] ${
              post.isReposted
                ? 'text-[#6F5EB5] dark:text-[#BDB0F2] bg-[#EFEBF9] dark:bg-[#231F33]'
                : !allowReposts
                  ? 'opacity-45 cursor-not-allowed'
                  : 'text-[#191625] dark:text-[#F4F2FA] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
            }`}
            title={!allowReposts && !post.isReposted ? 'Reposts desactivados' : post.isReposted ? 'Quitar repost' : 'Repostear'}
          >
            <Repeat2 size={20} />
            <span className="text-xs font-semibold tabular-nums">{post.repostsCount ?? 0}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            className="inline-flex items-center justify-center p-2 rounded-xl hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] transition-colors min-h-[40px] min-w-[40px]"
            aria-label="Compartir"
          >
            <Share2 size={19} />
          </button>
        </div>

        <button
          type="button"
          onClick={handleToggleSave}
          className={`inline-flex items-center justify-center p-2 rounded-xl transition-colors min-h-[40px] min-w-[40px] ${
            post.isSaved ? 'text-[#8B7EC8]' : 'hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
          }`}
          aria-label="Guardar"
        >
          <Bookmark size={20} fill={post.isSaved ? 'currentColor' : 'none'} />
        </button>
      </div>

      {/* Caption with Clickable #hashtags and @mentions */}
      {post.caption && (
        <div className="px-1 mt-1.5">
          <p className="text-sm leading-relaxed">
            <button
              type="button"
              onClick={() => author && onOpenProfile(author.username)}
              className="font-semibold mr-2 hover:underline"
            >
              @{author?.username}
            </button>
            <span className="text-[#191625] dark:text-[#EDEAF8] whitespace-pre-line">
              {renderRichCaption(post.caption)}
            </span>
          </p>
        </div>
      )}

      {/* Inline Comments Drawer */}
      {showComments && (
        <div className="mt-4 pt-3 border-t border-[#E6E0F4] dark:border-[#242133] px-1 space-y-3">
          {loadingComments ? (
            <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Cargando comentarios...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">
              {allowComments ? 'Sé la primera persona en comentar.' : 'Sin comentarios.'}
            </p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {comments.map((c) => {
                const canDeleteComment = c.authorId === currentUserId || isAdmin;
                return (
                  <div
                    key={c.id}
                    className={`flex items-start gap-2.5 ${c.parentCommentId ? 'ml-7 pl-3 border-l border-[#E6E0F4] dark:border-[#2A2738]' : ''}`}
                  >
                    <UserAvatar user={c.author} size="xs" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() => c.author && onOpenProfile(c.author.username)}
                            className="text-xs font-semibold hover:underline"
                          >
                            @{c.author?.username}
                          </button>
                          <VerificationBadge
                            badge={c.author?.verificationBadge}
                            isVerified={c.author?.isVerified}
                            isBot={c.author?.isBot}
                            isOfficial={c.author?.isOfficial}
                            size={12}
                          />
                          <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                            {formatRelativeTime(c.createdAt)}
                          </span>
                        </div>

                        {canDeleteComment && (
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setCommentMenuId(commentMenuId === c.id ? null : c.id)}
                              className="p-1 rounded-lg text-[#68617F] hover:bg-[#F7F5FC] dark:hover:bg-[#1E1C2B]"
                              aria-label="Opciones del comentario"
                            >
                              <MoreHorizontal size={14} />
                            </button>
                            {commentMenuId === c.id && (
                              <div className="absolute right-0 mt-1 w-40 rounded-xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] py-1 z-20 shadow-lg">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCommentMenuId(null);
                                    setConfirmDeleteComment(c);
                                  }}
                                  className="w-full px-3 py-2 text-left text-xs font-medium text-[#C84361] flex items-center gap-1.5 hover:bg-[#FFF1F4] dark:hover:bg-[#2C161E]"
                                >
                                  <Trash2 size={13} />
                                  <span>Eliminar comentario</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <p className="text-xs text-[#191625] dark:text-[#E5E0F5] mt-0.5">{c.content}</p>
                      {allowComments && (
                        <button
                          type="button"
                          onClick={() => setReplyTo(c)}
                          className="text-[11px] font-medium text-[#8B7EC8] mt-1"
                        >
                          Responder
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {!allowComments ? (
            <p className="text-xs text-center text-[#68617F] dark:text-[#A29BB8] py-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724]">
              Los comentarios están desactivados en esta publicación.
            </p>
          ) : (
            <>
              {replyTo && (
                <div className="flex items-center justify-between rounded-xl bg-[#F7F5FC] dark:bg-[#191724] px-3 py-1.5 text-xs">
                  <span>Respondiendo a @{replyTo.author?.username}</span>
                  <button type="button" onClick={() => setReplyTo(null)} className="text-[#8B7EC8] font-medium">
                    Cancelar
                  </button>
                </div>
              )}

              <form onSubmit={handleAddComment} className="flex items-center gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={replyTo ? `Responder a @${replyTo.author?.username}...` : 'Agrega un comentario...'}
                  className="flex-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2 text-xs outline-none focus:border-[#8B7EC8] min-h-[40px]"
                />
                <button
                  type="submit"
                  className="p-2.5 rounded-xl bg-[#8B7EC8] text-white hover:bg-[#7A6CB8] min-h-[40px] min-w-[40px] flex items-center justify-center"
                  aria-label="Enviar comentario"
                >
                  <Send size={15} />
                </button>
              </form>
            </>
          )}
        </div>
      )}

      {toast && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#1D1B28] text-xs font-medium text-[#4A3F7A] dark:text-[#D5CDF5] inline-block">
          {toast}
        </div>
      )}

      {/* Full Rich Post Editor Modal */}
      <CreatePostModal
        open={editing}
        initialPostToEdit={post}
        onClose={() => setEditing(false)}
        onCreated={(updated) => {
          onUpdated({
            ...updated,
            repostedBy: post.repostedBy,
            repostedAt: post.repostedAt,
            feedEntryId: post.feedEntryId,
          });
          setEditing(false);
          triggerToast('Publicación actualizada');
        }}
      />

      {/* Confirmations */}
      <ConfirmModal
        open={confirmDeletePost}
        title="Eliminar publicación"
        message="¿Seguro que deseas eliminar esta publicación permanentemente? Se borrarán también sus comentarios y me gusta."
        confirmLabel="Sí, eliminar"
        loading={deletingBusy}
        onCancel={() => setConfirmDeletePost(false)}
        onConfirm={handleDelete}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteComment)}
        title="Eliminar comentario"
        message="¿Deseas eliminar este comentario permanentemente?"
        confirmLabel="Sí, eliminar"
        loading={deletingBusy}
        onCancel={() => setConfirmDeleteComment(null)}
        onConfirm={handleDeleteComment}
      />

      <ConfirmModal
        open={confirmUnrepost}
        title="Quitar repost"
        message="¿Quieres quitar esta publicación de tus reposts?"
        confirmLabel="Quitar repost"
        loading={deletingBusy}
        onCancel={() => setConfirmUnrepost(false)}
        onConfirm={handleRemoveOwnRepost}
      />

      {/* Report Modal */}
      {showReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4 safe-pt safe-pb-keyboard">
          <form
            onSubmit={handleReportSubmit}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4"
          >
            <h4 className="text-base font-semibold">Reportar publicación</h4>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2.5 text-sm"
            >
              <option>Contenido inapropiado</option>
              <option>Spam o engaño</option>
              <option>Acoso o discurso de odio</option>
              <option>Suplantación de identidad</option>
              <option>Otro motivo</option>
            </select>
            <textarea
              rows={3}
              value={reportDetails}
              onChange={(e) => setReportDetails(e.target.value)}
              placeholder="Detalles adicionales (opcional)..."
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowReportModal(false)}
                className="px-4 py-2 text-xs font-medium text-[#68617F]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#D95B7B] text-white text-xs font-semibold min-h-[40px]"
              >
                Enviar reporte
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
};
