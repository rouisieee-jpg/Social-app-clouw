import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, ImagePlus, Plus, Send, Trash2, X } from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { PublicUser, SelfUser, StoryGroup, StoryItem } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';

export const StoriesSection: React.FC<{
  me: SelfUser;
  storyGroups: StoryGroup[];
  onRefresh: () => void;
  onOpenProfile: (username: string) => void;
}> = ({ me, storyGroups, onRefresh, onOpenProfile }) => {
  const [viewerGroupIdx, setViewerGroupIdx] = useState<number | null>(null);
  const [viewerStoryIdx, setViewerStoryIdx] = useState(0);
  const [replyText, setReplyText] = useState('');
  const [replyFeedback, setReplyFeedback] = useState('');
  const [viewersList, setViewersList] = useState<{ viewedAt: string; user: PublicUser | null }[] | null>(null);

  // Create story modal
  const [showCreate, setShowCreate] = useState(false);
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');
  const [hours, setHours] = useState(24);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const myGroupIndex = storyGroups.findIndex((g) => g.author.id === me.id);
  const activeGroup = viewerGroupIdx !== null ? storyGroups[viewerGroupIdx] : null;
  const activeStory: StoryItem | null = activeGroup ? activeGroup.stories[viewerStoryIdx] || null : null;

  useEffect(() => {
    if (!activeStory) return;
    apiFetch(`/api/stories/${activeStory.id}/view`, { method: 'POST' }).catch(() => {});
  }, [activeStory?.id]);

  const handleNext = () => {
    if (!activeGroup || viewerGroupIdx === null) return;
    if (viewerStoryIdx + 1 < activeGroup.stories.length) {
      setViewerStoryIdx(viewerStoryIdx + 1);
    } else if (viewerGroupIdx + 1 < storyGroups.length) {
      setViewerGroupIdx(viewerGroupIdx + 1);
      setViewerStoryIdx(0);
    } else {
      setViewerGroupIdx(null);
    }
    setViewersList(null);
  };

  const handlePrev = () => {
    if (!activeGroup || viewerGroupIdx === null) return;
    if (viewerStoryIdx > 0) {
      setViewerStoryIdx(viewerStoryIdx - 1);
    } else if (viewerGroupIdx > 0) {
      const prevGroup = storyGroups[viewerGroupIdx - 1];
      setViewerGroupIdx(viewerGroupIdx - 1);
      setViewerStoryIdx(Math.max(0, prevGroup.stories.length - 1));
    }
    setViewersList(null);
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
      setTimeout(() => setReplyFeedback(''), 2000);
    } catch (err: any) {
      setReplyFeedback(err.message || 'No se pudo enviar');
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
      setViewerGroupIdx(null);
      onRefresh();
    } catch {
      // Ignore
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const res = await uploadMediaFile(file);
      setMediaUrl(res.url);
      setMediaType(res.mediaType === 'video' ? 'video' : 'image');
    } catch (err: any) {
      setError(err.message || 'Error al subir archivo.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl) return;
    setSubmitting(true);
    try {
      await apiFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify({ mediaUrl, mediaType, caption, hours }),
      });
      setMediaUrl('');
      setCaption('');
      setShowCreate(false);
      onRefresh();
    } catch (err: any) {
      setError(err.message || 'No se pudo publicar la historia.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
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
                  setShowCreate(true);
                }
              }}
              className="focus:outline-none"
            >
              <UserAvatar
                user={me}
                size="lg"
                storyRing={myGroupIndex >= 0 ? 'unviewed' : 'none'}
              />
            </button>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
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
            return (
              <button
                key={group.author.id}
                type="button"
                onClick={() => {
                  setViewerGroupIdx(realIndex);
                  setViewerStoryIdx(0);
                  setViewersList(null);
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 focus:outline-none"
              >
                <UserAvatar
                  user={group.author}
                  size="lg"
                  storyRing={group.hasUnviewed ? 'unviewed' : 'viewed'}
                />
                <span className="text-[11px] font-medium max-w-[70px] truncate">
                  {group.author.alias}
                </span>
              </button>
            );
          })}
      </div>

      {/* Fullscreen Story Viewer */}
      {activeGroup && activeStory && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center">
          <div className="relative w-full max-w-md h-full sm:h-[90vh] sm:rounded-3xl overflow-hidden bg-[#111018] flex flex-col">
            {/* Progress Bars */}
            <div className="absolute top-3 left-3 right-3 z-20 flex gap-1.5">
              {activeGroup.stories.map((s, idx) => (
                <div key={s.id} className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden">
                  <div
                    className={`h-full bg-white transition-all ${
                      idx < viewerStoryIdx ? 'w-full' : idx === viewerStoryIdx ? 'w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            {/* Header */}
            <div className="absolute top-6 left-3 right-3 z-20 flex items-center justify-between text-white">
              <button
                type="button"
                onClick={() => {
                  setViewerGroupIdx(null);
                  onOpenProfile(activeGroup.author.username);
                }}
                className="flex items-center gap-2.5 text-left"
              >
                <UserAvatar user={activeGroup.author} size="sm" />
                <div>
                  <div className="flex items-center gap-1">
                    <span className="text-xs font-semibold">{activeGroup.author.alias}</span>
                    <VerificationBadge
                      badge={activeGroup.author.verificationBadge}
                      isVerified={activeGroup.author.isVerified}
                      isBot={activeGroup.author.isBot}
                      isOfficial={activeGroup.author.isOfficial}
                      size={12}
                    />
                  </div>
                  <p className="text-[10px] text-white/75">{formatRelativeTime(activeStory.createdAt)}</p>
                </div>
              </button>

              <div className="flex items-center gap-1">
                {activeGroup.author.id === me.id && (
                  <button
                    type="button"
                    onClick={handleDeleteStory}
                    className="p-2 rounded-full bg-black/40 hover:bg-black/65 text-white"
                    aria-label="Eliminar historia"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setViewerGroupIdx(null)}
                  className="p-2 rounded-full bg-black/40 hover:bg-black/65 text-white"
                  aria-label="Cerrar historia"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Media Content */}
            <div className="relative flex-1 flex items-center justify-center bg-black">
              {activeStory.mediaType === 'video' ? (
                <video src={resolveMediaUrl(activeStory.mediaUrl)} autoPlay controls playsInline className="w-full h-full object-contain" />
              ) : (
                <img
                  src={resolveMediaUrl(activeStory.mediaUrl)}
                  alt={activeStory.caption || 'Historia'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              )}

              <button
                type="button"
                onClick={handlePrev}
                className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/35 text-white hover:bg-black/55"
                aria-label="Anterior"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                onClick={handleNext}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/35 text-white hover:bg-black/55"
                aria-label="Siguiente"
              >
                <ChevronRight size={22} />
              </button>
            </div>

            {/* Caption + Footer Actions */}
            <div className="p-4 bg-gradient-to-t from-black/90 via-black/60 to-transparent text-white space-y-3">
              {activeStory.caption && <p className="text-sm text-center">{activeStory.caption}</p>}

              {activeGroup.author.id === me.id ? (
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleShowViewers}
                    className="inline-flex items-center gap-2 text-xs font-medium bg-white/15 hover:bg-white/25 px-3.5 py-2 rounded-xl"
                  >
                    <Eye size={15} />
                    <span className="tabular-nums">{activeStory.viewsCount || 0} vistas</span>
                  </button>
                  <span className="text-[11px] text-white/70">
                    Expira {new Date(activeStory.expiresAt).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              ) : (
                <form onSubmit={handleReply} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    placeholder={`Responder a ${activeGroup.author.alias}...`}
                    className="flex-1 rounded-full bg-white/15 border border-white/25 px-4 py-2 text-xs text-white placeholder:text-white/65 outline-none min-h-[40px]"
                  />
                  <button
                    type="submit"
                    className="p-2.5 rounded-full bg-[#8B7EC8] text-white min-h-[40px] min-w-[40px] flex items-center justify-center"
                    aria-label="Enviar respuesta"
                  >
                    <Send size={15} />
                  </button>
                </form>
              )}

              {replyFeedback && <p className="text-xs text-center text-[#A8C8F0]">{replyFeedback}</p>}
            </div>

            {/* Viewers Drawer */}
            {viewersList && (
              <div className="absolute inset-x-0 bottom-0 max-h-[55%] rounded-t-3xl bg-white dark:bg-[#14131C] text-[#191625] dark:text-[#F4F2FA] p-5 overflow-y-auto z-30">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-sm font-semibold">Visto por ({viewersList.length})</h4>
                  <button type="button" onClick={() => setViewersList(null)} className="text-xs text-[#8B7EC8]">
                    Cerrar
                  </button>
                </div>
                {viewersList.length === 0 ? (
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">Nadie ha visto esta historia aún.</p>
                ) : (
                  <div className="space-y-3">
                    {viewersList.map((v, i) => (
                      <div key={i} className="flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar user={v.user} size="sm" />
                          <div>
                            <p className="text-xs font-semibold">{v.user?.alias}</p>
                            <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">@{v.user?.username}</p>
                          </div>
                        </div>
                        <span className="text-[11px] text-[#68617F]">{formatRelativeTime(v.viewedAt)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create Story Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <form
            onSubmit={handleCreateStory}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Nueva historia</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="p-1.5 text-[#68617F]">
                <X size={18} />
              </button>
            </div>

            {error && <p className="text-xs text-[#D95B7B]">{error}</p>}

            {!mediaUrl ? (
              <label className="flex flex-col items-center justify-center h-52 rounded-2xl border-2 border-dashed border-[#DCD5F2] dark:border-[#322E45] bg-[#F7F5FC] dark:bg-[#191724] cursor-pointer p-4 text-center">
                <ImagePlus size={28} className="text-[#8B7EC8] mb-2" />
                <span className="text-xs font-medium">{uploading ? 'Subiendo...' : 'Subir foto o video'}</span>
                <input type="file" accept="image/*,video/*" onChange={handleFileChange} className="hidden" />
              </label>
            ) : (
              <div className="relative rounded-2xl overflow-hidden max-h-64 bg-black flex items-center justify-center">
                {mediaType === 'video' ? (
                  <video src={resolveMediaUrl(mediaUrl)} controls className="w-full max-h-64 object-contain" />
                ) : (
                  <img src={resolveMediaUrl(mediaUrl)} alt="Historia" className="w-full max-h-64 object-cover" />
                )}
                <button
                  type="button"
                  onClick={() => setMediaUrl('')}
                  className="absolute top-2 right-2 p-1.5 rounded-full bg-black/60 text-white"
                >
                  <X size={14} />
                </button>
              </div>
            )}

            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Texto breve en tu historia (opcional)"
              maxLength={300}
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
            />

            <div className="flex items-center justify-between text-xs">
              <span className="text-[#68617F] dark:text-[#A29BB8]">Expiración automática</span>
              <select
                value={hours}
                onChange={(e) => setHours(Number(e.target.value))}
                className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5"
              >
                <option value={6}>6 horas</option>
                <option value={12}>12 horas</option>
                <option value={24}>24 horas</option>
                <option value={48}>48 horas</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={!mediaUrl || submitting}
              className="w-full rounded-2xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-50 text-white font-semibold py-3 text-sm min-h-[44px]"
            >
              {submitting ? 'Subiendo historia...' : 'Compartir historia'}
            </button>
          </form>
        </div>
      )}
    </>
  );
};
