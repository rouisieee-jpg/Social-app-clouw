import React, { useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Send,
  Share2,
  Trash2,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl } from '../lib/api';
import { CommentItem, PostItem, PublicUser } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';

export const PostCard: React.FC<{
  post: PostItem;
  currentUserId: number;
  currentUserRole: string;
  onOpenProfile: (username: string) => void;
  onUpdated: (post: PostItem) => void;
  onDeleted: (postId: number) => void;
}> = ({ post, currentUserId, currentUserRole, onOpenProfile, onUpdated, onDeleted }) => {
  const [showMenu, setShowMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editCaption, setEditCaption] = useState(post.caption);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<CommentItem | null>(null);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Contenido inapropiado');
  const [reportDetails, setReportDetails] = useState('');
  const [toast, setToast] = useState('');

  const canModify =
    post.authorId === currentUserId || currentUserRole === 'owner' || currentUserRole === 'admin';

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

  const handleSaveEdit = async () => {
    try {
      const res = await apiFetch<{ post: PostItem }>(`/api/posts/${post.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ caption: editCaption }),
      });
      onUpdated(res.post);
      setEditing(false);
      triggerToast('Publicación actualizada');
    } catch (err: any) {
      triggerToast(err.message || 'Error al editar');
    }
  };

  const handleDelete = async () => {
    try {
      await apiFetch(`/api/posts/${post.id}`, { method: 'DELETE' });
      onDeleted(post.id);
    } catch (err: any) {
      triggerToast(err.message || 'No se pudo eliminar');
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
    <article className="border-b border-[#E6E0F4] dark:border-[#242133] pb-6 mb-6">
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
            </div>
          </div>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setShowMenu(!showMenu)}
            className="p-2.5 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] text-[#68617F] dark:text-[#A29BB8]"
            aria-label="Opciones de publicación"
          >
            <MoreHorizontal size={18} />
          </button>

          {showMenu && (
            <div className="absolute right-0 mt-1 w-48 rounded-2xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] py-1.5 z-20 shadow-lg">
              {canModify && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      setEditCaption(post.caption);
                      setEditing(true);
                    }}
                    className="w-full px-4 py-2.5 text-left text-xs font-medium flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                  >
                    <Pencil size={14} />
                    <span>Editar descripción</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowMenu(false);
                      handleDelete();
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

      {/* Media */}
      <div
        onDoubleClick={handleToggleLike}
        className="rounded-3xl overflow-hidden bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133]"
      >
        {post.mediaType === 'video' ? (
          <video src={resolveMediaUrl(post.mediaUrl)} controls playsInline className="w-full max-h-[560px] object-contain bg-black" />
        ) : (
          <img
            src={resolveMediaUrl(post.mediaUrl)}
            alt={post.caption || `Publicación de ${author?.alias || 'usuario'}`}
            referrerPolicy="no-referrer"
            className="w-full max-h-[580px] object-cover"
          />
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
              rows={2}
              value={editCaption}
              onChange={(e) => setEditCaption(e.target.value)}
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-sm"
            />
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-1.5 text-xs rounded-lg text-[#68617F]"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="px-3.5 py-1.5 text-xs rounded-lg bg-[#8B7EC8] text-white font-medium"
              >
                Guardar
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
              {comments.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-start gap-2.5 ${c.parentCommentId ? 'ml-7 pl-3 border-l border-[#E6E0F4] dark:border-[#2A2738]' : ''}`}
                >
                  <UserAvatar user={c.author} size="xs" />
                  <div className="flex-1 min-w-0">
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
              ))}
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
