import React, { useState } from 'react';
import { ImagePlus, Film, X } from 'lucide-react';
import { apiFetch, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { PostItem } from '../types/clouw';

export const CreatePostModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onCreated: (post: PostItem) => void;
}> = ({ open, onClose, onCreated }) => {
  const [mediaUrl, setMediaUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!open) return null;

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
      setError(err.message || 'No se pudo subir el archivo.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mediaUrl) {
      setError('Selecciona una fotografía o video para publicar.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await apiFetch<{ post: PostItem }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({ mediaUrl, mediaType, caption }),
      });
      onCreated(res.post);
      setMediaUrl('');
      setCaption('');
      onClose();
    } catch (err: any) {
      setError(err.message || 'No se pudo crear la publicación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#E6E0F4] dark:border-[#2A2738]">
          <h3 className="text-base font-semibold">Nueva publicación</h3>
          <button type="button" onClick={onClose} className="p-2 text-[#68617F] hover:text-[#191625] dark:hover:text-white">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {error && (
            <div className="rounded-xl bg-[#FFF1F4] dark:bg-[#2C161E] border border-[#F2B8C6] px-3.5 py-2.5 text-xs text-[#9E2B48] dark:text-[#F6B3C3]">
              {error}
            </div>
          )}

          {!mediaUrl ? (
            <label className="flex flex-col items-center justify-center h-60 rounded-2xl border-2 border-dashed border-[#DCD5F2] dark:border-[#322E45] bg-[#F7F5FC] dark:bg-[#191724] cursor-pointer hover:border-[#8B7EC8] transition-colors p-6 text-center">
              <div className="flex items-center gap-3 text-[#8B7EC8] mb-3">
                <ImagePlus size={28} />
                <Film size={28} className="text-[#68A0E8]" />
              </div>
              <p className="text-sm font-medium">
                {uploading ? 'Subiendo archivo...' : 'Selecciona una fotografía o video'}
              </p>
              <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1">
                JPG, PNG, WebP, GIF, MP4 o WebM (hasta 18 MB)
              </p>
              <input type="file" accept="image/*,video/*" onChange={handleFileChange} className="hidden" />
            </label>
          ) : (
            <div className="relative rounded-2xl overflow-hidden bg-black max-h-80 flex items-center justify-center">
              {mediaType === 'video' ? (
                <video src={resolveMediaUrl(mediaUrl)} controls className="w-full max-h-80 object-contain" />
              ) : (
                <img src={resolveMediaUrl(mediaUrl)} alt="Vista previa" className="w-full max-h-80 object-cover" />
              )}
              <button
                type="button"
                onClick={() => setMediaUrl('')}
                className="absolute top-3 right-3 rounded-full bg-black/65 text-white p-2 hover:bg-black/80"
                aria-label="Quitar archivo"
              >
                <X size={16} />
              </button>
            </div>
          )}

          <div>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Escribe una descripción para tu publicación..."
              maxLength={2200}
              className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-4 py-3 text-sm outline-none focus:border-[#8B7EC8]"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl text-sm font-medium text-[#68617F] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] min-h-[44px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting || uploading || !mediaUrl}
              className="px-6 py-2.5 rounded-xl bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-50 text-white text-sm font-semibold min-h-[44px]"
            >
              {submitting ? 'Publicando...' : 'Publicar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
