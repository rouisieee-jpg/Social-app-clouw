import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Film,
  Globe,
  Hash,
  ImagePlus,
  Lock,
  MapPin,
  MessageSquareOff,
  Repeat2,
  Save,
  Star,
  Tag,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { PostItem, PostMediaItem, PostPhotoTag, PublicUser } from '../types/clouw';
import { MusicBadgePlayer, MusicFragmentPicker, MusicSelection } from './MusicFragmentPicker';

export const CreatePostModal: React.FC<{
  open: boolean;
  initialDraft?: PostItem | null;
  initialPostToEdit?: PostItem | null;
  onClose: () => void;
  onCreated: (post: PostItem) => void;
}> = ({ open, initialDraft, initialPostToEdit, onClose, onCreated }) => {
  const editingTarget = initialPostToEdit || initialDraft || null;
  const isEditingPublished = Boolean(initialPostToEdit);

  const [mediaItems, setMediaItems] = useState<PostMediaItem[]>([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [photoTags, setPhotoTags] = useState<PostPhotoTag[]>([]);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [visibility, setVisibility] = useState<'everyone' | 'followers' | 'close_friends'>('everyone');
  const [allowComments, setAllowComments] = useState(true);
  const [allowReposts, setAllowReposts] = useState(true);
  const [music, setMusic] = useState<MusicSelection | null>(null);

  // Interactive Photo Tagging State
  const [taggingMode, setTaggingMode] = useState(false);
  const [pendingTagPoint, setPendingTagPoint] = useState<{ x: number; y: number } | null>(null);
  const [tagSearchQ, setTagSearchQ] = useState('');
  const [tagUsers, setTagUsers] = useState<PublicUser[]>([]);

  // Autocomplete State (@mentions & #hashtags)
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionUsers, setMentionUsers] = useState<PublicUser[]>([]);
  const [hashtagSuggestions, setHashtagSuggestions] = useState<{ tag: string; count: number }[]>([]);

  const [previewMode, setPreviewMode] = useState(false);
  const [previewTagsVisible, setPreviewTagsVisible] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Initialize from draft or post being edited
  useEffect(() => {
    if (!open) return;
    setPreviewMode(false);
    setTaggingMode(false);
    setPendingTagPoint(null);
    setError('');
    setActiveIdx(0);

    if (editingTarget) {
      const items: PostMediaItem[] =
        editingTarget.mediaItems && editingTarget.mediaItems.length > 0
          ? editingTarget.mediaItems
          : editingTarget.mediaUrl
            ? [{ url: editingTarget.mediaUrl, mediaType: editingTarget.mediaType, altText: '' }]
            : [];
      setMediaItems(items);
      setPhotoTags(editingTarget.photoTags || []);
      setCaption(editingTarget.caption || '');
      setLocation(editingTarget.location || '');
      setVisibility(editingTarget.visibility || 'everyone');
      setAllowComments(editingTarget.allowComments !== false);
      setAllowReposts(editingTarget.allowReposts !== false);
      if (editingTarget.musicTitle && editingTarget.musicPreviewUrl) {
        setMusic({
          musicTitle: editingTarget.musicTitle,
          musicArtist: editingTarget.musicArtist || '',
          musicPreviewUrl: editingTarget.musicPreviewUrl,
          musicCoverUrl: editingTarget.musicCoverUrl || '',
          musicStartSec: editingTarget.musicStartSec || 0,
          musicDurationSec: editingTarget.musicDurationSec || 15,
        });
      } else {
        setMusic(null);
      }
    } else {
      setMediaItems([]);
      setPhotoTags([]);
      setCaption('');
      setLocation('');
      setVisibility('everyone');
      setAllowComments(true);
      setAllowReposts(true);
      setMusic(null);
    }
  }, [open, editingTarget?.id]);

  // Fetch initial popular hashtag suggestions when modal opens
  useEffect(() => {
    if (!open) return;
    apiFetch<{ suggestions: { tag: string; count: number }[] }>('/api/posts/hashtags/suggestions')
      .then((res) => setHashtagSuggestions(res.suggestions || []))
      .catch(() => {});
  }, [open]);

  // Detect @mention or #hashtag at the end of caption
  useEffect(() => {
    if (!open) return;
    const mentionMatch = caption.match(/(?:^|\s)@([a-zA-Z0-9_]*)$/);
    if (mentionMatch) {
      const q = mentionMatch[1];
      setMentionQuery(q);
      const t = setTimeout(() => {
        apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(q)}`)
          .then((res) => setMentionUsers((res.users || []).slice(0, 6)))
          .catch(() => {});
      }, 150);
      return () => clearTimeout(t);
    } else {
      setMentionQuery(null);
      setMentionUsers([]);
    }
  }, [caption, open]);

  useEffect(() => {
    if (!open) return;
    const hashMatch = caption.match(/(?:^|\s)#([a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]*)$/);
    if (hashMatch) {
      const q = hashMatch[1];
      const t = setTimeout(() => {
        apiFetch<{ suggestions: { tag: string; count: number }[] }>(
          `/api/posts/hashtags/suggestions?q=${encodeURIComponent(q)}`
        )
          .then((res) => setHashtagSuggestions(res.suggestions || []))
          .catch(() => {});
      }, 150);
      return () => clearTimeout(t);
    }
  }, [caption, open]);

  // Search users for photo tagging
  useEffect(() => {
    if (!pendingTagPoint) return;
    const t = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(tagSearchQ.trim())}`)
        .then((res) => setTagUsers((res.users || []).slice(0, 8)))
        .catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [pendingTagPoint, tagSearchQ]);

  if (!open) return null;

  const activeMedia = mediaItems[activeIdx] || null;
  const activeMediaTags = photoTags.filter((t) => t.mediaIndex === activeIdx);

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    setUploading(true);
    setError('');
    try {
      const remainingSlots = Math.max(0, 10 - mediaItems.length);
      const selected = files.slice(0, remainingSlots);
      const uploaded: PostMediaItem[] = [];
      for (const file of selected) {
        const res = await uploadMediaFile(file);
        uploaded.push({
          url: res.url,
          mediaType: res.mediaType === 'video' ? 'video' : 'image',
          altText: '',
        });
      }
      setMediaItems((prev) => [...prev, ...uploaded]);
      if (mediaItems.length === 0 && uploaded.length > 0) setActiveIdx(0);
    } catch (err: any) {
      setError(err.message || 'No se pudo subir el archivo.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const moveMedia = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= mediaItems.length) return;
    const next = [...mediaItems];
    const tmp = next[idx];
    next[idx] = next[targetIdx];
    next[targetIdx] = tmp;
    setMediaItems(next);
    // Keep photoTags mapped to their media indices after swap
    setPhotoTags((prev) =>
      prev.map((t) => {
        if (t.mediaIndex === idx) return { ...t, mediaIndex: targetIdx };
        if (t.mediaIndex === targetIdx) return { ...t, mediaIndex: idx };
        return t;
      })
    );
    setActiveIdx(targetIdx);
  };

  const removeMedia = (idx: number) => {
    setMediaItems((prev) => prev.filter((_, i) => i !== idx));
    setPhotoTags((prev) =>
      prev
        .filter((t) => t.mediaIndex !== idx)
        .map((t) => (t.mediaIndex > idx ? { ...t, mediaIndex: t.mediaIndex - 1 } : t))
    );
    setActiveIdx((prev) => Math.max(0, Math.min(prev, mediaItems.length - 2)));
  };

  const handleImageClickForTag = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!taggingMode || !activeMedia || activeMedia.mediaType !== 'image') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 100);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 100);
    setPendingTagPoint({
      x: Math.max(5, Math.min(95, x)),
      y: Math.max(5, Math.min(95, y)),
    });
    setTagSearchQ('');
  };

  const addTagForUser = (username: string) => {
    if (!pendingTagPoint) return;
    setPhotoTags((prev) => [
      ...prev.filter((t) => !(t.mediaIndex === activeIdx && t.username === username)),
      { mediaIndex: activeIdx, username, x: pendingTagPoint.x, y: pendingTagPoint.y },
    ]);
    setPendingTagPoint(null);
  };

  const insertMention = (username: string) => {
    setCaption((prev) => prev.replace(/(^|\s)@[a-zA-Z0-9_]*$/, `$1@${username} `));
    setMentionQuery(null);
    setMentionUsers([]);
  };

  const insertHashtag = (tag: string) => {
    if (/(^|\s)#[a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]*$/.test(caption)) {
      setCaption((prev) => prev.replace(/(^|\s)#[a-zA-Z0-9_áéíóúÁÉÍÓÚñÑ]*$/, `$1#${tag} `));
    } else {
      setCaption((prev) => (prev.trimEnd() ? `${prev.trimEnd()} #${tag} ` : `#${tag} `));
    }
  };

  const submitPost = async (targetStatus: 'published' | 'draft') => {
    if (mediaItems.length === 0) {
      setError('Selecciona al menos una fotografía o video.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const payload = {
        mediaUrl: mediaItems[0].url,
        mediaType: mediaItems[0].mediaType,
        mediaItems,
        photoTags,
        caption,
        location: location.trim(),
        visibility,
        allowComments,
        allowReposts,
        musicTitle: music?.musicTitle || null,
        musicArtist: music?.musicArtist || null,
        musicPreviewUrl: music?.musicPreviewUrl || null,
        musicCoverUrl: music?.musicCoverUrl || null,
        musicStartSec: music?.musicStartSec || 0,
        musicDurationSec: music?.musicDurationSec || 15,
        status: targetStatus,
      };

      const res = editingTarget
        ? await apiFetch<{ post: PostItem }>(`/api/posts/${editingTarget.id}`, {
            method: 'PATCH',
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ post: PostItem }>('/api/posts', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      onCreated(res.post);
      onClose();
    } catch (err: any) {
      setError(err.message || 'No se pudo guardar la publicación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-3 sm:p-4 safe-pt safe-pb-keyboard">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] overflow-hidden max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[#E6E0F4] dark:border-[#2A2738]">
          <h3 className="text-base font-semibold">
            {isEditingPublished
              ? 'Editar publicación'
              : initialDraft
                ? 'Editar borrador'
                : 'Nueva publicación'}
          </h3>
          <div className="flex items-center gap-2">
            {mediaItems.length > 0 && (
              <button
                type="button"
                onClick={() => setPreviewMode((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  previewMode
                    ? 'bg-[#8B7EC8] text-white'
                    : 'bg-[#F7F5FC] dark:bg-[#1D1B28] text-[#68617F] dark:text-[#A29BB8]'
                }`}
              >
                {previewMode ? <EyeOff size={14} /> : <Eye size={14} />}
                <span>{previewMode ? 'Editar' : 'Vista previa'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 text-[#68617F] hover:text-[#191625] dark:hover:text-white rounded-full"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-[#FFF1F4] dark:bg-[#2C161E] border border-[#F2B8C6] px-3.5 py-2.5 text-xs text-[#9E2B48] dark:text-[#F6B3C3]">
              {error}
            </div>
          )}

          {previewMode && activeMedia ? (
            /* LIVE PREVIEW MODE */
            <div className="rounded-3xl border border-[#E6E0F4] dark:border-[#2A2738] bg-[#F7F5FC] dark:bg-[#191724] p-4 space-y-3">
              <div className="flex items-center justify-between text-xs text-[#68617F] dark:text-[#A29BB8]">
                <span className="font-semibold text-[#191625] dark:text-[#F4F2FA]">
                  Vista previa de publicación
                </span>
                <span className="inline-flex items-center gap-1">
                  {visibility === 'close_friends' ? (
                    <>
                      <Star size={12} className="text-[#34D399]" /> Mejores Amigos
                    </>
                  ) : visibility === 'followers' ? (
                    <>
                      <Users size={12} /> Solo seguidores
                    </>
                  ) : (
                    <>
                      <Globe size={12} /> Público
                    </>
                  )}
                </span>
              </div>

              {location.trim() && (
                <p className="text-xs text-[#68617F] dark:text-[#A29BB8] flex items-center gap-1">
                  <MapPin size={12} className="text-[#8B7EC8]" />
                  <span>{location.trim()}</span>
                </p>
              )}

              <div
                onClick={() => setPreviewTagsVisible((v) => !v)}
                className="relative rounded-2xl overflow-hidden bg-black cursor-pointer"
              >
                {activeMedia.mediaType === 'video' ? (
                  <video src={resolveMediaUrl(activeMedia.url)} controls className="w-full max-h-80 object-contain" />
                ) : (
                  <img
                    src={resolveMediaUrl(activeMedia.url)}
                    alt={activeMedia.altText || 'Vista previa'}
                    className="w-full max-h-80 object-cover"
                  />
                )}
                {previewTagsVisible &&
                  activeMediaTags.map((t) => (
                    <span
                      key={`${t.mediaIndex}-${t.username}`}
                      style={{ left: `${t.x}%`, top: `${t.y}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded-lg bg-black/75 text-white text-[11px] font-semibold backdrop-blur-sm"
                    >
                      @{t.username}
                    </span>
                  ))}
                {activeMedia.altText && (
                  <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold">
                    ALT
                  </span>
                )}
              </div>

              {mediaItems.length > 1 && (
                <div className="flex items-center justify-center gap-1.5">
                  {mediaItems.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeIdx ? 'w-5 bg-[#8B7EC8]' : 'w-2 bg-[#CFC7E8] dark:bg-[#3A3552]'
                      }`}
                    />
                  ))}
                </div>
              )}

              {music && (
                <MusicBadgePlayer
                  title={music.musicTitle}
                  artist={music.musicArtist}
                  previewUrl={music.musicPreviewUrl}
                  coverUrl={music.musicCoverUrl}
                  startSec={music.musicStartSec}
                  durationSec={music.musicDurationSec}
                />
              )}

              {caption.trim() && (
                <p className="text-sm whitespace-pre-line leading-relaxed">{caption}</p>
              )}

              <div className="flex flex-wrap gap-2 text-[11px] text-[#68617F] dark:text-[#A29BB8] pt-1">
                {!allowComments && (
                  <span className="inline-flex items-center gap-1">
                    <MessageSquareOff size={12} /> Comentarios desactivados
                  </span>
                )}
                {!allowReposts && (
                  <span className="inline-flex items-center gap-1">
                    <Lock size={12} /> Reposts desactivados
                  </span>
                )}
              </div>
            </div>
          ) : (
            /* FULL EDITOR MODE */
            <>
              {/* Media Dropzone / Active Carousel Preview */}
              {mediaItems.length === 0 ? (
                <label className="flex flex-col items-center justify-center h-56 rounded-2xl border-2 border-dashed border-[#DCD5F2] dark:border-[#322E45] bg-[#F7F5FC] dark:bg-[#191724] cursor-pointer hover:border-[#8B7EC8] transition-colors p-6 text-center">
                  <div className="flex items-center gap-3 text-[#8B7EC8] mb-3">
                    <ImagePlus size={28} />
                    <Film size={28} className="text-[#68A0E8]" />
                  </div>
                  <p className="text-sm font-medium">
                    {uploading ? 'Subiendo archivos...' : 'Selecciona una o varias fotografías / videos'}
                  </p>
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1">
                    Hasta 10 archivos · Reordena, agrega texto alternativo y etiqueta personas
                  </p>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    onChange={handleFilesSelected}
                    className="hidden"
                  />
                </label>
              ) : (
                <div className="space-y-2.5">
                  <div
                    onClick={handleImageClickForTag}
                    className={`relative rounded-2xl overflow-hidden bg-black flex items-center justify-center max-h-72 ${
                      taggingMode && activeMedia?.mediaType === 'image' ? 'cursor-crosshair ring-2 ring-[#8B7EC8]' : ''
                    }`}
                  >
                    {activeMedia?.mediaType === 'video' ? (
                      <video src={resolveMediaUrl(activeMedia.url)} controls className="w-full max-h-72 object-contain" />
                    ) : (
                      activeMedia && (
                        <img
                          src={resolveMediaUrl(activeMedia.url)}
                          alt={activeMedia.altText || 'Vista previa'}
                          className="w-full max-h-72 object-cover select-none"
                        />
                      )
                    )}

                    {/* Photo Tag Pins */}
                    {activeMediaTags.map((t) => (
                      <span
                        key={`${t.mediaIndex}-${t.username}`}
                        style={{ left: `${t.x}%`, top: `${t.y}%` }}
                        onClick={(e) => e.stopPropagation()}
                        className="absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-black/80 text-white text-[11px] font-semibold shadow"
                      >
                        <span>@{t.username}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoTags((prev) =>
                              prev.filter((x) => !(x.mediaIndex === t.mediaIndex && x.username === t.username))
                            )
                          }
                          className="text-white/75 hover:text-white"
                          aria-label={`Quitar etiqueta @${t.username}`}
                        >
                          <X size={11} />
                        </button>
                      </span>
                    ))}

                    {taggingMode && activeMedia?.mediaType === 'image' && (
                      <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-[#8B7EC8] text-white text-[11px] font-semibold pointer-events-none">
                        Toca la foto para etiquetar a alguien
                      </div>
                    )}
                  </div>

                  {/* Thumbnail Strip + Reorder Controls */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-1">
                    {mediaItems.map((m, idx) => (
                      <div
                        key={`${m.url}-${idx}`}
                        className={`relative shrink-0 rounded-xl overflow-hidden border-2 ${
                          idx === activeIdx ? 'border-[#8B7EC8]' : 'border-transparent'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setActiveIdx(idx)}
                          className="block w-14 h-14 bg-black"
                        >
                          {m.mediaType === 'video' ? (
                            <video src={resolveMediaUrl(m.url)} className="w-full h-full object-cover" />
                          ) : (
                            <img src={resolveMediaUrl(m.url)} alt="" className="w-full h-full object-cover" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMedia(idx)}
                          className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/70 text-white flex items-center justify-center"
                          aria-label="Quitar media"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    ))}
                    {mediaItems.length < 10 && (
                      <label className="w-14 h-14 shrink-0 rounded-xl border-2 border-dashed border-[#D6CFE9] dark:border-[#322E45] flex items-center justify-center text-[#8B7EC8] cursor-pointer hover:border-[#8B7EC8]">
                        <ImagePlus size={18} />
                        <input
                          type="file"
                          accept="image/*,video/*"
                          multiple
                          onChange={handleFilesSelected}
                          className="hidden"
                        />
                      </label>
                    )}
                  </div>

                  {/* Active Item Reorder + Tagging Toolbar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      {mediaItems.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={activeIdx === 0}
                            onClick={() => moveMedia(activeIdx, -1)}
                            className="p-1.5 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] disabled:opacity-40"
                            title="Mover antes"
                          >
                            <ArrowLeft size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={activeIdx >= mediaItems.length - 1}
                            onClick={() => moveMedia(activeIdx, 1)}
                            className="p-1.5 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] disabled:opacity-40"
                            title="Mover después"
                          >
                            <ArrowRight size={13} />
                          </button>
                        </>
                      )}
                      {activeMedia?.mediaType === 'image' && (
                        <button
                          type="button"
                          onClick={() => {
                            setTaggingMode((t) => !t);
                            setPendingTagPoint(null);
                          }}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-medium border ${
                            taggingMode
                              ? 'bg-[#8B7EC8] text-white border-[#8B7EC8]'
                              : 'bg-[#F7F5FC] dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738]'
                          }`}
                        >
                          <Tag size={13} />
                          <span>
                            {taggingMode ? 'Listo etiquetas' : `Etiquetar personas (${activeMediaTags.length})`}
                          </span>
                        </button>
                      )}
                    </div>
                    <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                      Foto {activeIdx + 1} de {mediaItems.length}
                    </span>
                  </div>

                  {/* Tag Search Picker when user clicked a spot */}
                  {pendingTagPoint && (
                    <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#8B7EC8] p-3 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-[#8B7EC8]">
                          ¿Quién aparece aquí? ({pendingTagPoint.x}%, {pendingTagPoint.y}%)
                        </span>
                        <button type="button" onClick={() => setPendingTagPoint(null)}>
                          <X size={14} />
                        </button>
                      </div>
                      <input
                        type="text"
                        value={tagSearchQ}
                        onChange={(e) => setTagSearchQ(e.target.value)}
                        placeholder="Buscar persona por @usuario o nombre..."
                        className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-1.5 text-xs outline-none"
                      />
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                        {tagUsers.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => addTagForUser(u.username)}
                            className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] hover:border-[#8B7EC8] text-xs font-medium"
                          >
                            @{u.username}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Per-Image Alt Text */}
                  <input
                    type="text"
                    value={activeMedia?.altText || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setMediaItems((prev) =>
                        prev.map((item, i) => (i === activeIdx ? { ...item, altText: val } : item))
                      );
                    }}
                    placeholder="Texto alternativo para esta imagen (opcional, accesibilidad)..."
                    maxLength={240}
                    className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2 text-xs outline-none focus:border-[#8B7EC8]"
                  />
                </div>
              )}

              {/* Long Caption with @mention autocomplete & #hashtag suggestions */}
              <div className="space-y-1.5">
                <textarea
                  rows={4}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Escribe una descripción larga, usa @menciones, #hashtags y emojis..."
                  maxLength={4000}
                  className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-4 py-3 text-sm outline-none focus:border-[#8B7EC8]"
                />
                <div className="flex justify-between items-center text-[11px] text-[#68617F] dark:text-[#A29BB8] px-1">
                  <span>Usa @ para mencionar y # para etiquetar temas</span>
                  <span className="tabular-nums">{caption.length} / 4000</span>
                </div>

                {/* @mention Autocomplete */}
                {mentionQuery !== null && mentionUsers.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 p-2 rounded-xl bg-[#EFEBF9] dark:bg-[#1F1D2C]">
                    {mentionUsers.map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => insertMention(u.username)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#14131C] text-xs font-medium hover:text-[#8B7EC8]"
                      >
                        @{u.username} <span className="opacity-65">({u.alias})</span>
                      </button>
                    ))}
                  </div>
                )}

                {/* #hashtag Suggestions */}
                {hashtagSuggestions.length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                    <Hash size={13} className="text-[#8B7EC8] shrink-0" />
                    {hashtagSuggestions.slice(0, 10).map((h) => (
                      <button
                        key={h.tag}
                        type="button"
                        onClick={() => insertHashtag(h.tag)}
                        className="shrink-0 px-2.5 py-1 rounded-lg bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] hover:border-[#8B7EC8] text-[11px] font-medium text-[#6F5EB5] dark:text-[#C7BCF7]"
                      >
                        #{h.tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Location */}
              <div className="flex items-center gap-2 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5">
                <MapPin size={15} className="text-[#8B7EC8] shrink-0" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Agregar ubicación (ciudad, lugar...)"
                  maxLength={120}
                  className="flex-1 bg-transparent text-xs outline-none"
                />
              </div>

              {/* Music + Fragment Selector */}
              <MusicFragmentPicker value={music} onChange={setMusic} compact />

              {/* Visibility & Interaction Controls */}
              <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3.5 space-y-3 text-xs">
                <div>
                  <p className="font-semibold mb-2">Quién puede ver esta publicación</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'everyone' as const, label: 'Todos', icon: Globe },
                      { id: 'followers' as const, label: 'Seguidores', icon: Users },
                      { id: 'close_friends' as const, label: 'Mejores Amigos', icon: Star },
                    ].map((opt) => {
                      const Icon = opt.icon;
                      const active = visibility === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setVisibility(opt.id)}
                          className={`flex flex-col items-center gap-1 py-2 px-2 rounded-xl border text-[11px] font-medium transition-colors ${
                            active
                              ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133] text-[#4A3F7A] dark:text-[#DDD6FA]'
                              : 'border-[#E6E0F4] dark:border-[#2A2738]'
                          }`}
                        >
                          <Icon size={14} className={opt.id === 'close_friends' ? 'text-[#34D399]' : ''} />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#E6E0F4] dark:border-[#2A2738]">
                  <span className="font-medium">Permitir comentarios</span>
                  <input
                    type="checkbox"
                    checked={allowComments}
                    onChange={(e) => setAllowComments(e.target.checked)}
                    className="w-4 h-4 accent-[#8B7EC8]"
                  />
                </div>

                <div className="flex items-center justify-between">
                  <span className="font-medium flex items-center gap-1.5">
                    <Repeat2 size={14} className="text-[#8B7EC8]" />
                    <span>Permitir reposts</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={allowReposts}
                    onChange={(e) => setAllowReposts(e.target.checked)}
                    className="w-4 h-4 accent-[#8B7EC8]"
                  />
                </div>
              </div>
            </>
          )}
        </div>

        {/* Footer Actions */}
        <div className="shrink-0 px-5 py-3.5 border-t border-[#E6E0F4] dark:border-[#2A2738] flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#14131C]">
          {!isEditingPublished ? (
            <button
              type="button"
              disabled={submitting || uploading || mediaItems.length === 0}
              onClick={() => submitPost('draft')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-semibold hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] disabled:opacity-50 min-h-[42px]"
            >
              <Save size={14} />
              <span>Guardar borrador</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-xs font-medium text-[#68617F] min-h-[42px]"
            >
              Cancelar
            </button>
          )}

          <div className="flex items-center gap-2 ml-auto">
            {!isEditingPublished && (
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2.5 rounded-xl text-xs font-medium text-[#68617F] min-h-[42px]"
              >
                Cancelar
              </button>
            )}
            <button
              type="button"
              disabled={submitting || uploading || mediaItems.length === 0}
              onClick={() => submitPost('published')}
              className="px-5 py-2.5 rounded-xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-50 text-white text-xs font-semibold min-h-[42px]"
            >
              {submitting
                ? 'Guardando...'
                : isEditingPublished
                  ? 'Guardar cambios'
                  : 'Publicar'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
