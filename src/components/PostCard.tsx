import React, { useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  ImagePlus,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Repeat2,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { CommentItem, PostItem, PublicUser } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';

export const PostCard: React.FC<{
  post: PostItem;
  currentUserId: number;
  currentUserRole: string;
  onOpenProfile: (username: string) => void;
  onUpdated: (post: PostItem) => void;
  onDeleted: (postId: number) => void;
  onRepostToggled?: (postId: number, reposted: boolean, repostsCount: number) => void;
}> = ({
  post,
  currentUserId,
  currentUserRole,
  onOpenProfile,
  onUpdated,
  onDeleted,
  onRepostToggled,
}) => {
  const [showMenu, setShowMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [editMediaUrl, setEditMediaUrl] = useState(post.mediaUrl);
  const [editMediaType, setEditMediaType] = useState<'image' | 'video'>(post.mediaType);
  const [uploadingEditMedia, setUploadingEditMedia] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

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

  const handleEditMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEditMedia(true);
    try {
      const res = await uploadMediaFile(file);
      setEditMediaUrl(res.url);
      setEditMediaType(res.mediaType === 'video' ? 'video' : 'image');
    } catch (err: any) {
      triggerToast(err.message || 'Error al subir archivo');
    } finally {
      setUploadingEditMedia(false);
    }
  };

  const handleSaveEdit = async () => {
    setSavingEdit(true);
    try {
      const res = await apiFetch<{ post: PostItem }>(`/api/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          caption: editCaption,
          mediaUrl: editMediaUrl,
          mediaType: editMediaType,
        }),
      });
      onUpdated({
        ...res.post,
        repostedBy: post.repostedBy,
        repostedAt: post.repostedAt,
        feedEntryId: post.feedEntryId,
      });
      setEditing(false);
      triggerToast('Publicación actualizada');
    } catch (err: any) {
      triggerToast(err.message || 'Error al editar');
    } finally {
      setSavingEdit(false);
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
            <div className="flex items-center gap-1.5 text-xs text-[#68617F] dark:text-[#A29BB8]">
              <span className="truncate">@{author?.username}</span>
              <span aria-hidden="true">·</span>
              <span>{formatRelativeTime(post.createdAt)}</span>
              {isEdited && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Editado</span>
                </>
              )}
            </div>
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
                      setEditCaption(post.caption);
                      setEditMediaUrl(post.mediaUrl);
                      setEditMediaType(post.mediaType);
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

      {/* Media (or Media Editor preview when editing) */}
      <div
        onDoubleClick={!editing ? handleToggleLike : undefined}
        className="relative rounded-3xl overflow-hidden bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133]"
      >
        {(editing ? editMediaType : post.mediaType) === 'video' ? (
          <video
            src={resolveMediaUrl(editing ? editMediaUrl : post.mediaUrl)}
            controls
            playsInline
            className="w-full max-h-[560px] object-contain bg-black"
          />
        ) : (
          <img
            src={resolveMediaUrl(editing ? editMediaUrl : post.mediaUrl)}
            alt={post.caption || `Publicación de ${author?.alias || 'usuario'}`}
            referrerPolicy="no-referrer"
            className="w-full max-h-[580px] object-cover"
          />
        )}

        {editing && (
          <label className="absolute bottom-3 right-3 cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-black/70 hover:bg-black/85 text-white text-xs font-semibold backdrop-blur-sm">
            <ImagePlus size={14} />
            <span>{uploadingEditMedia ? 'Subiendo...' : 'Cambiar foto o video'}</span>
            <input type="file" accept="image/*,video/*" onChange={handleEditMediaUpload} className="hidden" />
          </label>
        )}
      </div>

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
            <MessageCircle size={20} />
            <span className="text-xs font-semibold tabular-nums">{post.commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={handleToggleRepost}
            className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl transition-colors min-h-[40px] ${
              post.isReposted
                ? 'text-[#6F5EB5] dark:text-[#BDB0F2] bg-[#EFEBF9] dark:bg-[#231F33]'
                : 'text-[#191625] dark:text-[#F4F2FA] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]'
            }`}
            title={post.isReposted ? 'Quitar repost' : 'Repostear'}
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

      {/* Caption or Edit */}
      <div className="px-1 mt-1.5">
        {editing ? (
          <div className="space-y-2 mt-2">
            <textarea
              rows={3}
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              placeholder="Escribe una descripción..."
              className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3.5 py-2 text-xs rounded-xl text-[#68617F] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={savingEdit || uploadingEditMedia}
                onClick={handleSaveEdit}
                className="px-4 py-2 text-xs rounded-xl bg-[#8B7EC8] text-white font-semibold disabled:opacity-50"
              >
                {savingEdit ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </div>
        ) : (
          post.caption && (
            <p className="text-sm leading-relaxed">
              <button
                type="button"
                onClick={() => author && onOpenProfile(author.username)}
                className="font-semibold mr-2 hover:underline"
              >
                @{author?.username}
              </button>
              <span className="text-[#191625] dark:text-[#EDEAF8] whitespace-pre-line">{post.caption}</span>
            </p>
          )
        )}
      </div>

      {/* Inline Comments Drawer */}
      {showComments && (
        <div className="mt-4 pt-3 border-t border-[#E6E0F4] dark:border-[#242133] px-1 space-y-3">
          {loadingComments ? (
            <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Cargando comentarios...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Sé la primera persona en comentar.</p>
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
                      <button
                        type="button"
                        onClick={() => setReplyTo(c)}
                        className="text-[11px] font-medium text-[#8B7EC8] mt-1"
                      >
                        Responder
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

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
        </div>
      )}

      {toast && (
        <div className="mt-2 px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#1D1B28] text-xs font-medium text-[#4A3F7A] dark:text-[#D5CDF5] inline-block">
          {toast}
        </div>
      )}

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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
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
