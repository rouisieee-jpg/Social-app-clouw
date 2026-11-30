import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AtSign,
  Brush,
  Camera,
  Check,
  Eye,
  EyeOff,
  Hash,
  ImagePlus,
  MapPin,
  Music,
  Palette,
  Play,
  Plus,
  RotateCw,
  Sliders,
  Smile,
  Square,
  Trash2,
  Type,
  Undo2,
  X,
} from 'lucide-react';
import { apiFetch, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import { MusicTrack, PublicUser } from '../types/clouw';

type EditorTab = 'media' | 'bg' | 'adjust' | 'text' | 'stickers' | 'draw' | 'details';

interface TextLayer {
  id: string;
  text: string;
  x: number; // percentage 0..100
  y: number; // percentage 0..100
  font: 'sans' | 'serif' | 'script' | 'mono';
  size: number; // px relative to 360px base width
  color: string;
  bgHighlight: boolean;
  align: 'left' | 'center' | 'right';
  scale: number;
  rotation: number;
}

interface StickerLayer {
  id: string;
  emoji: string;
  x: number; // percentage
  y: number; // percentage
  scale: number;
}

interface DrawStroke {
  color: string;
  size: number;
  points: { x: number; y: number }[]; // normalized 0..1
}

const BG_PRESETS = [
  { id: 'lavender', label: 'Lavanda', css: 'linear-gradient(155deg, #2D235A 0%, #8B7EC8 55%, #C6B9F4 100%)', c1: '#2D235A', c2: '#8B7EC8', c3: '#C6B9F4' },
  { id: 'sunset', label: 'Atardecer', css: 'linear-gradient(155deg, #3D1C42 0%, #D97793 52%, #F4B98D 100%)', c1: '#3D1C42', c2: '#D97793', c3: '#F4B98D' },
  { id: 'sky', label: 'Cielo', css: 'linear-gradient(155deg, #163052 0%, #5B8FD9 55%, #A8C8F0 100%)', c1: '#163052', c2: '#5B8FD9', c3: '#A8C8F0' },
  { id: 'midnight', label: 'Noche', css: 'linear-gradient(160deg, #090910 0%, #1C1830 55%, #372E5B 100%)', c1: '#090910', c2: '#1C1830', c3: '#372E5B' },
  { id: 'rose', label: 'Rosa Suave', css: 'linear-gradient(155deg, #632841 0%, #C76A8B 52%, #F2B8C6 100%)', c1: '#632841', c2: '#C76A8B', c3: '#F2B8C6' },
  { id: 'mint', label: 'Menta', css: 'linear-gradient(155deg, #163B32 0%, #3E8E7E 55%, #A2E0D2 100%)', c1: '#163B32', c2: '#3E8E7E', c3: '#A2E0D2' },
  { id: 'peach', label: 'Durazno', css: 'linear-gradient(155deg, #5C2C2C 0%, #D67D6B 55%, #F8D1B6 100%)', c1: '#5C2C2C', c2: '#D67D6B', c3: '#F8D1B6' },
  { id: 'ivory', label: 'Marfil', css: 'linear-gradient(155deg, #F7F5FC 0%, #EDE7F8 55%, #DFD6F5 100%)', c1: '#F7F5FC', c2: '#EDE7F8', c3: '#DFD6F5' },
];

const FILTERS = [
  { id: 'none', label: 'Original', css: '' },
  { id: 'lavender', label: 'Lavanda', css: 'sepia(0.18) hue-rotate(235deg) saturate(1.15)' },
  { id: 'cinema', label: 'Cine', css: 'contrast(1.15) saturate(0.88)' },
  { id: 'vintage', label: 'Vintage', css: 'sepia(0.35) contrast(1.05) brightness(1.03)' },
  { id: 'bw', label: 'B&N', css: 'grayscale(1) contrast(1.12)' },
  { id: 'warm', label: 'Cálido', css: 'sepia(0.22) saturate(1.25) brightness(1.04)' },
];

const COLORS = ['#FFFFFF', '#191625', '#C6B9F4', '#F2B8C6', '#A8C8F0', '#FDE047', '#FB7185', '#34D399'];
const STICKERS = ['✨', '💜', '☁️', '🌙', '🔥', '🫶', '🦋', '🎧', '🌸', '⚡', '💫', '📸', '🧸', '🌈', '💎', '🤍', '🫧', '🎶'];

export const StoryEditorModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onPublished: () => void;
}> = ({ open, onClose, onPublished }) => {
  const [activeTab, setActiveTab] = useState<EditorTab>('media');
  const [previewMode, setPreviewMode] = useState(false);
  const [hours, setHours] = useState(24);

  // Media state
  const [mediaKind, setMediaKind] = useState<'none' | 'image' | 'video'>('none');
  const [imageDataUrl, setImageDataUrl] = useState<string>('');
  const [videoUrl, setVideoUrl] = useState<string>('');
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Live Camera Modal
  const [showCamera, setShowCamera] = useState(false);
  const videoCamRef = useRef<HTMLVideoElement | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);

  // Background & Adjustments
  const [bgPresetId, setBgPresetId] = useState('lavender');
  const [customBgColor, setCustomBgColor] = useState('');
  const [imgScale, setImgScale] = useState(1);
  const [imgX, setImgX] = useState(0);
  const [imgY, setImgY] = useState(0);
  const [imgRotate, setImgRotate] = useState(0);
  const [filterId, setFilterId] = useState('none');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);

  // Layers
  const [textLayers, setTextLayers] = useState<TextLayer[]>([]);
  const [selectedTextId, setSelectedTextId] = useState<string | null>(null);
  const [stickerLayers, setStickerLayers] = useState<StickerLayer[]>([]);
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);

  // Drawing
  const [strokes, setStrokes] = useState<DrawStroke[]>([]);
  const [currentStroke, setCurrentStroke] = useState<DrawStroke | null>(null);
  const [brushColor, setBrushColor] = useState('#FFFFFF');
  const [brushSize, setBrushSize] = useState(6);

  // Details
  const [location, setLocation] = useState('');
  const [hashtags, setHashtags] = useState('');
  const [mentions, setMentions] = useState<string[]>([]);
  const [mentionQuery, setMentionQuery] = useState('');
  const [mentionResults, setMentionResults] = useState<PublicUser[]>([]);
  const [musicQuery, setMusicQuery] = useState('');
  const [musicTracks, setMusicTracks] = useState<MusicTrack[]>([]);
  const [selectedMusic, setSelectedMusic] = useState<MusicTrack | null>(null);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');

  // Stage pointer interaction
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<
    | { type: 'image'; startX: number; startY: number; origX: number; origY: number }
    | { type: 'text'; id: string; startX: number; startY: number; origX: number; origY: number }
    | { type: 'sticker'; id: string; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null);

  const resetEditor = () => {
    setActiveTab('media');
    setPreviewMode(false);
    setHours(24);
    setMediaKind('none');
    setImageDataUrl('');
    setVideoUrl('');
    setBgPresetId('lavender');
    setCustomBgColor('');
    setImgScale(1);
    setImgX(0);
    setImgY(0);
    setImgRotate(0);
    setFilterId('none');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setTextLayers([]);
    setSelectedTextId(null);
    setStickerLayers([]);
    setSelectedStickerId(null);
    setStrokes([]);
    setCurrentStroke(null);
    setLocation('');
    setHashtags('');
    setMentions([]);
    setSelectedMusic(null);
    setMusicTracks([]);
    setError('');
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      audioRef.current?.pause();
      setPlayingPreviewUrl(null);
    }
  }, [open]);

  useEffect(() => {
    if (!mentionQuery.trim()) {
      setMentionResults([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(mentionQuery.trim())}`)
        .then((res) => setMentionResults(res.users.slice(0, 8)))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [mentionQuery]);

  const stopCamera = () => {
    if (camStreamRef.current) {
      camStreamRef.current.getTracks().forEach((t) => t.stop());
      camStreamRef.current = null;
    }
    setShowCamera(false);
  };

  const openLiveCamera = async () => {
    setError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      camStreamRef.current = stream;
      setShowCamera(true);
      setTimeout(() => {
        if (videoCamRef.current) {
          videoCamRef.current.srcObject = stream;
          videoCamRef.current.play().catch(() => {});
        }
      }, 60);
    } catch {
      setError('No se pudo acceder a la cámara en vivo. Usa el botón de cámara o galería del dispositivo.');
    }
  };

  const captureCameraSnapshot = () => {
    const vid = videoCamRef.current;
    if (!vid) return;
    const c = document.createElement('canvas');
    c.width = vid.videoWidth || 1080;
    c.height = vid.videoHeight || 1920;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.drawImage(vid, 0, 0, c.width, c.height);
      const dataUrl = c.toDataURL('image/jpeg', 0.92);
      setImageDataUrl(dataUrl);
      setMediaKind('image');
      setVideoUrl('');
      setImgScale(1);
      setImgX(0);
      setImgY(0);
      setImgRotate(0);
    }
    stopCamera();
  };

  const handleSelectGalleryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    if (file.type.startsWith('video/')) {
      setUploadingVideo(true);
      try {
        const res = await uploadMediaFile(file);
        setVideoUrl(res.url);
        setMediaKind('video');
        setImageDataUrl('');
      } catch (err: any) {
        setError(err.message || 'No se pudo subir el video.');
      } finally {
        setUploadingVideo(false);
      }
    } else {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImageDataUrl(reader.result);
          setMediaKind('image');
          setVideoUrl('');
          setImgScale(1);
          setImgX(0);
          setImgY(0);
          setImgRotate(0);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const addTextLayer = () => {
    const id = `t_${Date.now()}`;
    const layer: TextLayer = {
      id,
      text: 'Tu texto aquí',
      x: 50,
      y: 45,
      font: 'sans',
      size: 24,
      color: '#FFFFFF',
      bgHighlight: false,
      align: 'center',
      scale: 1,
      rotation: 0,
    };
    setTextLayers((prev) => [...prev, layer]);
    setSelectedTextId(id);
    setSelectedStickerId(null);
  };

  const updateSelectedText = (patch: Partial<TextLayer>) => {
    if (!selectedTextId) return;
    setTextLayers((prev) => prev.map((t) => (t.id === selectedTextId ? { ...t, ...patch } : t)));
  };

  const addStickerLayer = (emoji: string) => {
    const id = `s_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setStickerLayers((prev) => [...prev, { id, emoji, x: 50, y: 50, scale: 1 }]);
    setSelectedStickerId(id);
    setSelectedTextId(null);
  };

  const getStageNormalizedPoint = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    return {
      x: Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (clientY - rect.top) / rect.height)),
    };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (previewMode) return;
    if (activeTab === 'draw') {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      const pt = getStageNormalizedPoint(e.clientX, e.clientY);
      setCurrentStroke({ color: brushColor, size: brushSize, points: [pt] });
      return;
    }
    if (mediaKind === 'image') {
      dragStateRef.current = {
        type: 'image',
        startX: e.clientX,
        startY: e.clientY,
        origX: imgX,
        origY: imgY,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (previewMode) return;
    if (activeTab === 'draw' && currentStroke) {
      const pt = getStageNormalizedPoint(e.clientX, e.clientY);
      setCurrentStroke((prev) => (prev ? { ...prev, points: [...prev.points, pt] } : null));
      return;
    }
    const drag = dragStateRef.current;
    const rect = stageRef.current?.getBoundingClientRect();
    if (!drag || !rect) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (drag.type === 'image') {
      setImgX(drag.origX + dx);
      setImgY(drag.origY + dy);
    } else if (drag.type === 'text') {
      const pctX = Math.max(5, Math.min(95, drag.origX + (dx / rect.width) * 100));
      const pctY = Math.max(5, Math.min(95, drag.origY + (dy / rect.height) * 100));
      setTextLayers((prev) => prev.map((t) => (t.id === drag.id ? { ...t, x: pctX, y: pctY } : t)));
    } else if (drag.type === 'sticker') {
      const pctX = Math.max(5, Math.min(95, drag.origX + (dx / rect.width) * 100));
      const pctY = Math.max(5, Math.min(95, drag.origY + (dy / rect.height) * 100));
      setStickerLayers((prev) => prev.map((s) => (s.id === drag.id ? { ...s, x: pctX, y: pctY } : s)));
    }
  };

  const handleStagePointerUp = () => {
    if (currentStroke && currentStroke.points.length > 0) {
      setStrokes((prev) => [...prev, currentStroke]);
      setCurrentStroke(null);
    }
    dragStateRef.current = null;
  };

  const activeBg = BG_PRESETS.find((b) => b.id === bgPresetId) || BG_PRESETS[0];
  const activeFilter = FILTERS.find((f) => f.id === filterId) || FILTERS[0];
  const combinedFilterCss = `${activeFilter.css} brightness(${brightness}%) contrast(${contrast}%) saturate(${saturation}%)`.trim();
  const selectedText = textLayers.find((t) => t.id === selectedTextId) || null;
  const selectedSticker = stickerLayers.find((s) => s.id === selectedStickerId) || null;

  const renderCompositeImageBlob = async (): Promise<Blob> => {
    const W = 1080;
    const H = 1920;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo generar el lienzo de la historia.');

    // 1. Background
    if (customBgColor) {
      ctx.fillStyle = customBgColor;
      ctx.fillRect(0, 0, W, H);
    } else {
      const grad = ctx.createLinearGradient(0, 0, W * 0.4, H);
      grad.addColorStop(0, activeBg.c1);
      grad.addColorStop(0.55, activeBg.c2);
      grad.addColorStop(1, activeBg.c3);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Photo layer
    if (mediaKind === 'image' && imageDataUrl) {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = imageDataUrl;
      });
      const stageWidth = stageRef.current?.getBoundingClientRect().width || 360;
      const ratioToCanvas = W / stageWidth;

      ctx.save();
      ctx.filter = combinedFilterCss;
      ctx.translate(W / 2 + imgX * ratioToCanvas, H / 2 + imgY * ratioToCanvas);
      ctx.rotate((imgRotate * Math.PI) / 180);
      ctx.scale(imgScale, imgScale);

      const baseScale = Math.min(W / img.width, H / img.height);
      const drawW = img.width * baseScale;
      const drawH = img.height * baseScale;
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();
    }

    // 3. Freehand strokes
    for (const stroke of strokes) {
      if (stroke.points.length === 0) continue;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.size * 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      stroke.points.forEach((pt, idx) => {
        const px = pt.x * W;
        const py = pt.y * H;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      if (stroke.points.length === 1) {
        ctx.lineTo(stroke.points[0].x * W + 0.5, stroke.points[0].y * H + 0.5);
      }
      ctx.stroke();
      ctx.restore();
    }

    // 4. Stickers
    for (const st of stickerLayers) {
      ctx.save();
      ctx.translate((st.x / 100) * W, (st.y / 100) * H);
      ctx.scale(st.scale, st.scale);
      ctx.font = '130px "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.emoji, 0, 0);
      ctx.restore();
    }

    // 5. Text Layers
    for (const tl of textLayers) {
      if (!tl.text.trim()) continue;
      ctx.save();
      ctx.translate((tl.x / 100) * W, (tl.y / 100) * H);
      ctx.rotate((tl.rotation * Math.PI) / 180);
      ctx.scale(tl.scale, tl.scale);
      const fontSizePx = tl.size * 3;
      const family =
        tl.font === 'serif'
          ? 'Georgia, serif'
          : tl.font === 'mono'
            ? 'monospace'
            : tl.font === 'script'
              ? 'italic Georgia, cursive'
              : 'system-ui, -apple-system, sans-serif';
      ctx.font = `${tl.font === 'script' ? 'italic ' : ''}700 ${fontSizePx}px ${family}`;
      ctx.textAlign = tl.align;
      ctx.textBaseline = 'middle';

      const lines = tl.text.split('\n');
      const lineHeight = fontSizePx * 1.25;
      const startY = -((lines.length - 1) * lineHeight) / 2;

      lines.forEach((line, i) => {
        const ly = startY + i * lineHeight;
        if (tl.bgHighlight) {
          const metrics = ctx.measureText(line);
          const padX = 28;
          const boxW = metrics.width + padX * 2;
          const boxH = fontSizePx * 1.25;
          const boxX = tl.align === 'center' ? -boxW / 2 : tl.align === 'left' ? -padX : -boxW + padX;
          ctx.fillStyle = tl.color === '#191625' ? 'rgba(255,255,255,0.92)' : 'rgba(18,16,28,0.78)';
          ctx.beginPath();
          ctx.roundRect(boxX, ly - boxH / 2, boxW, boxH, 22);
          ctx.fill();
        } else {
          ctx.shadowColor = 'rgba(0,0,0,0.45)';
          ctx.shadowBlur = 14;
        }
        ctx.fillStyle = tl.color;
        ctx.fillText(line, 0, ly);
      });
      ctx.restore();
    }

    return new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('No se pudo exportar la imagen.'));
        },
        'image/jpeg',
        0.92
      );
    });
  };

  const handlePublish = async () => {
    setError('');
    if (
      mediaKind === 'none' &&
      textLayers.length === 0 &&
      stickerLayers.length === 0 &&
      strokes.length === 0 &&
      !customBgColor &&
      !selectedMusic &&
      !location
    ) {
      setError('Agrega una foto, video, texto, sticker o dibujo antes de publicar.');
      return;
    }

    setPublishing(true);
    try {
      let finalMediaUrl = videoUrl;
      let finalMediaType: 'image' | 'video' = mediaKind === 'video' ? 'video' : 'image';

      if (finalMediaType !== 'video') {
        const blob = await renderCompositeImageBlob();
        const file = new File([blob], `clouw-story-${Date.now()}.jpg`, { type: 'image/jpeg' });
        const uploaded = await uploadMediaFile(file);
        finalMediaUrl = uploaded.url;
      }

      const captionSummary = textLayers.map((t) => t.text.trim()).filter(Boolean).join(' · ').slice(0, 300);

      await apiFetch('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          mediaUrl: finalMediaUrl,
          mediaType: finalMediaType,
          caption: finalMediaType === 'video' ? captionSummary : '',
          hours,
          location: location.trim(),
          hashtags: hashtags.trim(),
          mentions,
          musicTitle: selectedMusic?.title || null,
          musicArtist: selectedMusic?.artist || null,
          musicPreviewUrl: selectedMusic?.previewUrl || null,
          musicCoverUrl: selectedMusic?.coverUrl || null,
          bgStyle: customBgColor || bgPresetId,
        }),
      });

      resetEditor();
      onPublished();
      onClose();
    } catch (err: any) {
      setError(err.message || 'No se pudo publicar la historia.');
    } finally {
      setPublishing(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-[#0B0A12] text-white flex flex-col">
      <audio ref={audioRef} onEnded={() => setPlayingPreviewUrl(null)} className="hidden" />

      {/* Top Action Bar */}
      <div className="shrink-0 px-4 py-3 flex items-center justify-between border-b border-white/10">
        <button
          type="button"
          onClick={() => {
            resetEditor();
            onClose();
          }}
          className="p-2 rounded-full bg-white/10 hover:bg-white/20"
          aria-label="Cerrar editor"
        >
          <X size={18} />
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setPreviewMode(!previewMode);
              setSelectedTextId(null);
              setSelectedStickerId(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-colors ${
              previewMode ? 'bg-[#8B7EC8] text-white' : 'bg-white/10 text-white/90 hover:bg-white/20'
            }`}
          >
            {previewMode ? <EyeOff size={14} /> : <Eye size={14} />}
            <span>{previewMode ? 'Seguir editando' : 'Previsualizar'}</span>
          </button>

          <select
            value={hours}
            onChange={(e) => setHours(Number(e.target.value))}
            className="rounded-full bg-white/10 px-2.5 py-1.5 text-xs outline-none"
            aria-label="Duración"
          >
            <option value={6} className="text-black">6h</option>
            <option value={12} className="text-black">12h</option>
            <option value={24} className="text-black">24h</option>
            <option value={48} className="text-black">48h</option>
          </select>

          <button
            type="button"
            disabled={publishing || uploadingVideo}
            onClick={handlePublish}
            className="px-4 py-1.5 rounded-full bg-[#8B7EC8] hover:bg-[#7A6CB8] disabled:opacity-50 text-white text-xs font-bold min-h-[36px]"
          >
            {publishing ? 'Publicando...' : 'Publicar'}
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2 bg-[#C84361]/25 text-[#F6B3C3] text-xs text-center">{error}</div>
      )}

      {/* Center 9:16 Live Preview Stage */}
      <div className="flex-1 min-h-0 flex items-center justify-center p-3 overflow-hidden">
        <div
          ref={stageRef}
          onPointerDown={handleStagePointerDown}
          onPointerMove={handleStagePointerMove}
          onPointerUp={handleStagePointerUp}
          onPointerCancel={handleStagePointerUp}
          className="relative aspect-[9/16] h-full max-h-[58vh] sm:max-h-[64vh] rounded-3xl overflow-hidden shadow-2xl border border-white/15 select-none touch-none"
          style={{ background: customBgColor || activeBg.css }}
        >
          {/* Media layer */}
          {mediaKind === 'video' && videoUrl ? (
            <video
              src={resolveMediaUrl(videoUrl)}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : mediaKind === 'image' && imageDataUrl ? (
            <img
              src={imageDataUrl}
              alt="Vista previa"
              draggable={false}
              className="w-full h-full object-contain pointer-events-none"
              style={{
                transform: `translate(${imgX}px, ${imgY}px) scale(${imgScale}) rotate(${imgRotate}deg)`,
                filter: combinedFilterCss,
              }}
            />
          ) : null}

          {/* Freehand Drawing SVG Overlay */}
          {(strokes.length > 0 || currentStroke) && (
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none">
              {[...strokes, ...(currentStroke ? [currentStroke] : [])].map((st, idx) => {
                const d = st.points
                  .map((p, i) => `${i === 0 ? 'M' : 'L'} ${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`)
                  .join(' ');
                return (
                  <path
                    key={idx}
                    d={d}
                    fill="none"
                    stroke={st.color}
                    strokeWidth={st.size * 0.35}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                );
              })}
            </svg>
          )}

          {/* Stickers */}
          {stickerLayers.map((st) => (
            <div
              key={st.id}
              onPointerDown={(e) => {
                if (previewMode || activeTab === 'draw') return;
                e.stopPropagation();
                setSelectedStickerId(st.id);
                setSelectedTextId(null);
                dragStateRef.current = {
                  type: 'sticker',
                  id: st.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: st.x,
                  origY: st.y,
                };
              }}
              style={{
                left: `${st.x}%`,
                top: `${st.y}%`,
                transform: `translate(-50%, -50%) scale(${st.scale})`,
              }}
              className={`absolute cursor-move text-4xl leading-none ${
                !previewMode && selectedStickerId === st.id ? 'ring-2 ring-white/80 rounded-2xl p-1' : ''
              }`}
            >
              {st.emoji}
            </div>
          ))}

          {/* Text Layers */}
          {textLayers.map((tl) => (
            <div
              key={tl.id}
              onPointerDown={(e) => {
                if (previewMode || activeTab === 'draw') return;
                e.stopPropagation();
                setSelectedTextId(tl.id);
                setSelectedStickerId(null);
                setActiveTab('text');
                dragStateRef.current = {
                  type: 'text',
                  id: tl.id,
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: tl.x,
                  origY: tl.y,
                };
              }}
              style={{
                left: `${tl.x}%`,
                top: `${tl.y}%`,
                transform: `translate(-50%, -50%) scale(${tl.scale}) rotate(${tl.rotation}deg)`,
                color: tl.color,
                fontSize: `${tl.size}px`,
                textAlign: tl.align,
              }}
              className={`absolute max-w-[85%] cursor-move font-bold whitespace-pre-wrap break-words leading-tight px-2.5 py-1 rounded-xl ${
                tl.font === 'serif'
                  ? 'font-serif'
                  : tl.font === 'mono'
                    ? 'font-mono'
                    : tl.font === 'script'
                      ? 'font-script italic'
                      : ''
              } ${
                tl.bgHighlight
                  ? tl.color === '#191625'
                    ? 'bg-white/90'
                    : 'bg-[#12101C]/80'
                  : 'drop-shadow-[0_2px_8px_rgba(0,0,0,0.6)]'
              } ${!previewMode && selectedTextId === tl.id ? 'ring-2 ring-white/90' : ''}`}
            >
              {tl.text}
            </div>
          ))}

          {/* Rich Metadata Preview Chips */}
          <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-center gap-1.5 pointer-events-none">
            {selectedMusic && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-medium">
                <Music size={11} className="text-[#C6B9F4]" />
                {selectedMusic.title} · {selectedMusic.artist}
              </span>
            )}
            {location.trim() && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-medium">
                <MapPin size={10} className="text-[#F2B8C6]" />
                {location.trim()}
              </span>
            )}
            {mentions.map((m) => (
              <span key={m} className="px-2 py-0.5 rounded-full bg-black/55 text-[10px] font-semibold text-[#A8C8F0]">
                @{m}
              </span>
            ))}
            {hashtags.trim() && (
              <span className="px-2 py-0.5 rounded-full bg-black/55 text-[10px] font-medium text-white/90">
                {hashtags.trim()}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Modular Studio Controls (Hidden in Preview Mode) */}
      {!previewMode && (
        <div className="shrink-0 bg-[#14131E] border-t border-white/10">
          {/* Active Category Drawer */}
          <div className="px-4 py-3 max-h-52 overflow-y-auto border-b border-white/10">
            {activeTab === 'media' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-3 gap-2">
                  <label className="flex flex-col items-center justify-center gap-1 p-3 rounded-2xl bg-white/10 hover:bg-white/15 cursor-pointer text-xs font-medium text-center">
                    <ImagePlus size={18} className="text-[#C6B9F4]" />
                    <span>{uploadingVideo ? 'Subiendo...' : 'Galería'}</span>
                    <input type="file" accept="image/*,video/*" onChange={handleSelectGalleryFile} className="hidden" />
                  </label>
                  <label className="flex flex-col items-center justify-center gap-1 p-3 rounded-2xl bg-white/10 hover:bg-white/15 cursor-pointer text-xs font-medium text-center">
                    <Camera size={18} className="text-[#A8C8F0]" />
                    <span>Cámara</span>
                    <input type="file" accept="image/*" capture="environment" onChange={handleSelectGalleryFile} className="hidden" />
                  </label>
                  <button
                    type="button"
                    onClick={openLiveCamera}
                    className="flex flex-col items-center justify-center gap-1 p-3 rounded-2xl bg-white/10 hover:bg-white/15 text-xs font-medium"
                  >
                    <Camera size={18} className="text-[#F2B8C6]" />
                    <span>Foto en vivo</span>
                  </button>
                </div>
                {mediaKind !== 'none' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMediaKind('none');
                      setImageDataUrl('');
                      setVideoUrl('');
                    }}
                    className="w-full py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs text-white/75"
                  >
                    Usar solo fondo de color / degradado
                  </button>
                )}
              </div>
            )}

            {activeTab === 'bg' && (
              <div className="space-y-3">
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                  {BG_PRESETS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => {
                        setBgPresetId(b.id);
                        setCustomBgColor('');
                      }}
                      className={`shrink-0 flex flex-col items-center gap-1`}
                    >
                      <span
                        className={`w-10 h-10 rounded-2xl border-2 ${
                          !customBgColor && bgPresetId === b.id ? 'border-white scale-105' : 'border-white/20'
                        }`}
                        style={{ background: b.css }}
                      />
                      <span className="text-[10px] text-white/75">{b.label}</span>
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-white/75">Color sólido personalizado</span>
                  <input
                    type="color"
                    value={customBgColor || '#8B7EC8'}
                    onChange={(e) => setCustomBgColor(e.target.value)}
                    className="w-9 h-8 rounded-lg bg-transparent border border-white/20 cursor-pointer"
                  />
                </div>
              </div>
            )}

            {activeTab === 'adjust' && (
              <div className="space-y-3 text-xs">
                {mediaKind !== 'image' ? (
                  <p className="text-white/65 text-center py-2">
                    Selecciona una fotografía en "Media" para recortar, girar o aplicar filtros.
                  </p>
                ) : (
                  <>
                    <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                      {FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setFilterId(f.id)}
                          className={`px-3 py-1.5 rounded-xl shrink-0 border ${
                            filterId === f.id ? 'border-[#C6B9F4] bg-[#8B7EC8]/30 font-semibold' : 'border-white/15 bg-white/5'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="space-y-1">
                        <span className="flex justify-between text-[11px] text-white/75">
                          <span>Zoom</span><span>{imgScale.toFixed(1)}x</span>
                        </span>
                        <input type="range" min={0.5} max={2.5} step={0.05} value={imgScale} onChange={(e) => setImgScale(Number(e.target.value))} className="w-full accent-[#8B7EC8]" />
                      </label>
                      <label className="space-y-1">
                        <span className="flex justify-between text-[11px] text-white/75">
                          <span>Rotación</span><span>{imgRotate}°</span>
                        </span>
                        <input type="range" min={-180} max={180} step={1} value={imgRotate} onChange={(e) => setImgRotate(Number(e.target.value))} className="w-full accent-[#8B7EC8]" />
                      </label>
                      <label className="space-y-1">
                        <span className="flex justify-between text-[11px] text-white/75">
                          <span>Brillo</span><span>{brightness}%</span>
                        </span>
                        <input type="range" min={50} max={160} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full accent-[#8B7EC8]" />
                      </label>
                      <label className="space-y-1">
                        <span className="flex justify-between text-[11px] text-white/75">
                          <span>Contraste</span><span>{contrast}%</span>
                        </span>
                        <input type="range" min={60} max={160} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-[#8B7EC8]" />
                      </label>
                      <label className="space-y-1 col-span-2">
                        <span className="flex justify-between text-[11px] text-white/75">
                          <span>Saturación</span><span>{saturation}%</span>
                        </span>
                        <input type="range" min={0} max={180} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full accent-[#8B7EC8]" />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setImgRotate((r) => ((r + 90 + 180) % 360) - 180)}
                        className="flex-1 py-1.5 rounded-xl bg-white/10 inline-flex items-center justify-center gap-1"
                      >
                        <RotateCw size={13} />
                        <span>Girar 90°</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setImgScale(1);
                          setImgX(0);
                          setImgY(0);
                          setImgRotate(0);
                          setFilterId('none');
                          setBrightness(100);
                          setContrast(100);
                          setSaturation(100);
                        }}
                        className="flex-1 py-1.5 rounded-xl bg-white/10"
                      >
                        Restablecer
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}

            {activeTab === 'text' && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={addTextLayer}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                  >
                    <Plus size={14} />
                    <span>Agregar texto</span>
                  </button>
                  {selectedText && (
                    <button
                      type="button"
                      onClick={() => {
                        setTextLayers((prev) => prev.filter((t) => t.id !== selectedText.id));
                        setSelectedTextId(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[#C84361]/25 text-[#F6B3C3]"
                    >
                      <Trash2 size={13} />
                      <span>Quitar</span>
                    </button>
                  )}
                </div>
                {selectedText && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={selectedText.text}
                      onChange={(e) => updateSelectedText({ text: e.target.value })}
                      placeholder="Escribe tu texto..."
                      className="w-full rounded-xl bg-white/10 px-3 py-2 text-xs outline-none"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(['sans', 'serif', 'script', 'mono'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => updateSelectedText({ font: f })}
                          className={`px-2.5 py-1 rounded-lg border ${
                            selectedText.font === f ? 'border-[#C6B9F4] bg-[#8B7EC8]/35' : 'border-white/15'
                          }`}
                        >
                          {f === 'sans' ? 'Moderna' : f === 'serif' ? 'Editorial' : f === 'script' ? 'Manuscrita' : 'Mono'}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => updateSelectedText({ bgHighlight: !selectedText.bgHighlight })}
                        className={`px-2.5 py-1 rounded-lg border ${
                          selectedText.bgHighlight ? 'border-[#C6B9F4] bg-[#8B7EC8]/35' : 'border-white/15'
                        }`}
                      >
                        Fondo
                      </button>
                      <button type="button" onClick={() => updateSelectedText({ align: 'left' })} className="p-1.5 rounded-lg bg-white/10"><AlignLeft size={13} /></button>
                      <button type="button" onClick={() => updateSelectedText({ align: 'center' })} className="p-1.5 rounded-lg bg-white/10"><AlignCenter size={13} /></button>
                      <button type="button" onClick={() => updateSelectedText({ align: 'right' })} className="p-1.5 rounded-lg bg-white/10"><AlignRight size={13} /></button>
                    </div>
                    <div className="flex items-center gap-2">
                      {COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateSelectedText({ color: c })}
                          className={`w-6 h-6 rounded-full border-2 ${selectedText.color === c ? 'border-white scale-110' : 'border-white/25'}`}
                          style={{ backgroundColor: c }}
                          aria-label={c}
                        />
                      ))}
                      <input
                        type="range"
                        min={14}
                        max={48}
                        value={selectedText.size}
                        onChange={(e) => updateSelectedText({ size: Number(e.target.value) })}
                        className="flex-1 accent-[#8B7EC8]"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'stickers' && (
              <div className="space-y-2.5">
                <div className="grid grid-cols-6 sm:grid-cols-9 gap-2">
                  {STICKERS.map((emoji) => (
                    <button
                      key={emoji}
                      type="button"
                      onClick={() => addStickerLayer(emoji)}
                      className="text-2xl p-1.5 rounded-xl bg-white/5 hover:bg-white/15"
                    >
                      {emoji}
                    </button>
                  ))}
                </div>
                {selectedSticker && (
                  <div className="flex items-center gap-3 text-xs pt-1">
                    <span>Tamaño sticker</span>
                    <input
                      type="range"
                      min={0.5}
                      max={2.4}
                      step={0.1}
                      value={selectedSticker.scale}
                      onChange={(e) =>
                        setStickerLayers((prev) =>
                          prev.map((s) => (s.id === selectedSticker.id ? { ...s, scale: Number(e.target.value) } : s))
                        )
                      }
                      className="flex-1 accent-[#8B7EC8]"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setStickerLayers((prev) => prev.filter((s) => s.id !== selectedSticker.id));
                        setSelectedStickerId(null);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[#C84361]/30 text-[#F6B3C3]"
                    >
                      Quitar
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'draw' && (
              <div className="space-y-2.5 text-xs">
                <p className="text-white/75">Desliza el dedo o cursor sobre la historia para dibujar libremente.</p>
                <div className="flex items-center gap-2 flex-wrap">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setBrushColor(c)}
                      className={`w-7 h-7 rounded-full border-2 ${brushColor === c ? 'border-white scale-110' : 'border-white/25'}`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                  <input
                    type="range"
                    min={2}
                    max={18}
                    value={brushSize}
                    onChange={(e) => setBrushSize(Number(e.target.value))}
                    className="flex-1 accent-[#8B7EC8]"
                  />
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setStrokes((prev) => prev.slice(0, -1))}
                    disabled={strokes.length === 0}
                    className="flex-1 py-1.5 rounded-xl bg-white/10 disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <Undo2 size={13} />
                    <span>Deshacer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStrokes([])}
                    disabled={strokes.length === 0}
                    className="flex-1 py-1.5 rounded-xl bg-white/10 disabled:opacity-40"
                  >
                    Limpiar trazos
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'details' && (
              <div className="space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                    <MapPin size={14} className="text-[#F2B8C6] shrink-0" />
                    <input
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="Ubicación (ej. CDMX)"
                      className="flex-1 bg-transparent outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                    <Hash size={14} className="text-[#A8C8F0] shrink-0" />
                    <input
                      type="text"
                      value={hashtags}
                      onChange={(e) => setHashtags(e.target.value)}
                      placeholder="#clouw #nubes"
                      className="flex-1 bg-transparent outline-none"
                    />
                  </label>
                </div>

                {/* Mentions */}
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                    <AtSign size={14} className="text-[#C6B9F4] shrink-0" />
                    <input
                      type="text"
                      value={mentionQuery}
                      onChange={(e) => setMentionQuery(e.target.value)}
                      placeholder="Mencionar usuario (@...)"
                      className="flex-1 bg-transparent outline-none"
                    />
                  </div>
                  {mentionResults.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {mentionResults.map((u) => (
                        <button
                          key={u.id}
                          type="button"
                          onClick={() => {
                            if (!mentions.includes(u.username)) setMentions((prev) => [...prev, u.username]);
                            setMentionQuery('');
                            setMentionResults([]);
                          }}
                          className="px-2.5 py-1 rounded-full bg-white/15 hover:bg-[#8B7EC8] text-[11px]"
                        >
                          @{u.username}
                        </button>
                      ))}
                    </div>
                  )}
                  {mentions.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap">
                      {mentions.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setMentions((prev) => prev.filter((x) => x !== m))}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#8B7EC8]/35 text-[11px]"
                        >
                          <span>@{m}</span>
                          <X size={11} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Music */}
                <div className="space-y-1.5">
                  <div className="flex gap-2">
                    <div className="flex-1 flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2">
                      <Music size={14} className="text-[#C6B9F4] shrink-0" />
                      <input
                        type="text"
                        value={musicQuery}
                        onChange={(e) => setMusicQuery(e.target.value)}
                        placeholder="Buscar canción para tu historia..."
                        className="flex-1 bg-transparent outline-none"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        if (!musicQuery.trim()) return;
                        const res = await apiFetch<{ tracks: MusicTrack[] }>(
                          `/api/music/search?q=${encodeURIComponent(musicQuery.trim())}`
                        );
                        setMusicTracks(res.tracks || []);
                      }}
                      className="px-3 rounded-xl bg-[#8B7EC8] text-white font-semibold"
                    >
                      Buscar
                    </button>
                  </div>
                  {selectedMusic && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-[#8B7EC8]/25">
                      <span>🎵 {selectedMusic.title} · {selectedMusic.artist}</span>
                      <button type="button" onClick={() => setSelectedMusic(null)}><X size={13} /></button>
                    </div>
                  )}
                  {musicTracks.length > 0 && (
                    <div className="max-h-28 overflow-y-auto space-y-1">
                      {musicTracks.map((t) => (
                        <div key={t.trackId} className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-white/5">
                          <button
                            type="button"
                            onClick={() => setSelectedMusic(t)}
                            className="flex items-center gap-2 text-left flex-1 min-w-0"
                          >
                            <img src={t.coverUrl} alt="" className="w-7 h-7 rounded-md object-cover" />
                            <span className="truncate">{t.title} · {t.artist}</span>
                          </button>
                          {t.previewUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                if (playingPreviewUrl === t.previewUrl) {
                                  audioRef.current?.pause();
                                  setPlayingPreviewUrl(null);
                                } else if (audioRef.current) {
                                  audioRef.current.src = t.previewUrl;
                                  audioRef.current.play().catch(() => {});
                                  setPlayingPreviewUrl(t.previewUrl);
                                }
                              }}
                              className="p-1 text-[#C6B9F4]"
                            >
                              {playingPreviewUrl === t.previewUrl ? <Square size={13} /> : <Play size={13} />}
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Modular Category Tab Bar */}
          <div className="flex items-center justify-around px-2 py-2 overflow-x-auto no-scrollbar">
            {[
              { id: 'media' as const, label: 'Media', icon: ImagePlus },
              { id: 'bg' as const, label: 'Fondo', icon: Palette },
              { id: 'adjust' as const, label: 'Ajustes', icon: Sliders },
              { id: 'text' as const, label: 'Texto', icon: Type },
              { id: 'stickers' as const, label: 'Stickers', icon: Smile },
              { id: 'draw' as const, label: 'Dibujo', icon: Brush },
              { id: 'details' as const, label: 'Detalles', icon: Music },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`flex flex-col items-center gap-1 px-2.5 py-1.5 rounded-xl text-[10px] font-medium shrink-0 transition-colors ${
                    active ? 'text-[#C6B9F4] bg-white/10' : 'text-white/65 hover:text-white'
                  }`}
                >
                  <Icon size={17} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Camera Snapshot Overlay */}
      {showCamera && (
        <div className="fixed inset-0 z-[70] bg-black flex flex-col items-center justify-between p-4">
          <div className="w-full flex justify-end">
            <button type="button" onClick={stopCamera} className="p-2.5 rounded-full bg-white/15 text-white">
              <X size={20} />
            </button>
          </div>
          <video ref={videoCamRef} autoPlay playsInline className="w-full max-w-md max-h-[72vh] rounded-3xl object-cover bg-black" />
          <button
            type="button"
            onClick={captureCameraSnapshot}
            className="w-16 h-16 rounded-full bg-white border-4 border-[#8B7EC8] flex items-center justify-center text-[#191625] shadow-xl"
            aria-label="Tomar foto"
          >
            <Check size={24} />
          </button>
        </div>
      )}
    </div>
  );
};
