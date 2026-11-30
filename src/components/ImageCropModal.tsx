import React, { useEffect, useRef, useState } from 'react';
import { Check, Move, RotateCcw, Upload, X, ZoomIn } from 'lucide-react';
import { uploadMediaFile } from '../lib/api';

export const ImageCropModal: React.FC<{
  open: boolean;
  mode: 'avatar' | 'cover';
  initialFile?: File | null;
  initialUrl?: string;
  onClose: () => void;
  onSaved: (uploadedUrl: string) => void;
}> = ({ open, mode, initialFile, initialUrl, onClose, onSaved }) => {
  const [srcUrl, setSrcUrl] = useState<string>('');
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0); // -100 to 100 (% of slack)
  const [offsetY, setOffsetY] = useState(0);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 1, h: 1 });
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; baseX: number; baseY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
  });

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setError('');
    if (initialFile) {
      const objectUrl = URL.createObjectURL(initialFile);
      setSrcUrl(objectUrl);
      return () => URL.revokeObjectURL(objectUrl);
    } else if (initialUrl) {
      setSrcUrl(initialUrl);
    } else {
      setSrcUrl('');
    }
  }, [open, initialFile, initialUrl]);

  if (!open) return null;

  const isAvatar = mode === 'avatar';
  const frameW = isAvatar ? 256 : 320;
  const frameH = isAvatar ? 256 : 112;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (srcUrl.startsWith('blob:')) URL.revokeObjectURL(srcUrl);
    setSrcUrl(URL.createObjectURL(file));
    setZoom(1);
    setOffsetX(0);
    setOffsetY(0);
    setError('');
  };

  // Compute rendered cover scale
  const baseScale = Math.max(frameW / Math.max(1, imgSize.w), frameH / Math.max(1, imgSize.h));
  const totalScale = baseScale * zoom;
  const drawnW = imgSize.w * totalScale;
  const drawnH = imgSize.h * totalScale;
  const maxShiftX = Math.max(0, (drawnW - frameW) / 2);
  const maxShiftY = Math.max(0, (drawnH - frameH) / 2);
  const shiftPxX = (offsetX / 100) * maxShiftX;
  const shiftPxY = (offsetY / 100) * maxShiftY;

  const handlePointerDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      baseX: offsetX,
      baseY: offsetY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (maxShiftX > 0) {
      const nextX = Math.max(-100, Math.min(100, dragRef.current.baseX + (dx / maxShiftX) * 100));
      setOffsetX(Math.round(nextX));
    }
    if (maxShiftY > 0) {
      const nextY = Math.max(-100, Math.min(100, dragRef.current.baseY + (dy / maxShiftY) * 100));
      setOffsetY(Math.round(nextY));
    }
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleSave = async () => {
    const img = imgRef.current;
    if (!img || !srcUrl) return;
    setUploading(true);
    setError('');
    try {
      const outW = isAvatar ? 600 : 1500;
      const outH = isAvatar ? 600 : 525;
      const canvas = document.createElement('canvas');
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('No se pudo inicializar el lienzo de recorte.');

      const outRatio = outW / frameW;
      const drawW = drawnW * outRatio;
      const drawH = drawnH * outRatio;
      const drawX = (outW - drawW) / 2 + shiftPxX * outRatio;
      const drawY = (outH - drawH) / 2 + shiftPxY * outRatio;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      if (!blob) throw new Error('Error al exportar la imagen recortada.');
      const file = new File([blob], `clouw_${mode}_${Date.now()}.jpg`, { type: 'image/jpeg' });
      const res = await uploadMediaFile(file);
      onSaved(res.url);
      onClose();
    } catch (err: any) {
      setError(err?.message || 'No se pudo procesar ni subir la imagen.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">
              {isAvatar ? 'Ajustar foto de perfil' : 'Ajustar imagen de portada'}
            </h3>
            <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
              Arrastra la foto o usa el zoom y desplazamiento para encuadrarla.
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]">
            <X size={18} />
          </button>
        </div>

        {/* Crop Viewport */}
        {!srcUrl ? (
          <label className="flex flex-col items-center justify-center h-56 rounded-2xl border-2 border-dashed border-[#D6CFE9] dark:border-[#2A2738] bg-[#F7F5FC] dark:bg-[#191724] cursor-pointer gap-2">
            <Upload size={24} className="text-[#8B7EC8]" />
            <span className="text-xs font-medium">Seleccionar imagen</span>
            <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
          </label>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              style={{ width: frameW, height: frameH }}
              className={`relative overflow-hidden bg-[#191625] select-none touch-none cursor-grab active:cursor-grabbing border-2 border-[#8B7EC8] ${
                isAvatar ? 'rounded-full' : 'rounded-2xl'
              }`}
            >
              <img
                ref={imgRef}
                src={srcUrl}
                alt="Recorte"
                crossOrigin="anonymous"
                onLoad={(e) =>
                  setImgSize({
                    w: e.currentTarget.naturalWidth || 1,
                    h: e.currentTarget.naturalHeight || 1,
                  })
                }
                draggable={false}
                style={{
                  position: 'absolute',
                  width: `${drawnW}px`,
                  height: `${drawnH}px`,
                  maxWidth: 'none',
                  left: '50%',
                  top: '50%',
                  transform: `translate(calc(-50% + ${shiftPxX}px), calc(-50% + ${shiftPxY}px))`,
                }}
              />
              <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-black/55 text-white text-[10px] flex items-center gap-1 pointer-events-none">
                <Move size={10} />
                <span>Arrastra</span>
              </div>
            </div>

            {/* Controls */}
            <div className="w-full space-y-2.5 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] p-3">
              <div className="flex items-center gap-3">
                <ZoomIn size={15} className="text-[#8B7EC8] shrink-0" />
                <span className="text-[11px] w-14 shrink-0">Zoom</span>
                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.05}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="flex-1 accent-[#8B7EC8]"
                />
                <span className="text-[11px] tabular-nums w-9 text-right">{zoom.toFixed(1)}x</span>
              </div>

              {maxShiftX > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-[11px] w-20 shrink-0 text-[#68617F] dark:text-[#A29BB8]">Horizontal</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={offsetX}
                    onChange={(e) => setOffsetX(Number(e.target.value))}
                    className="flex-1 accent-[#8B7EC8]"
                  />
                </div>
              )}

              {maxShiftY > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-[11px] w-20 shrink-0 text-[#68617F] dark:text-[#A29BB8]">Vertical</span>
                  <input
                    type="range"
                    min={-100}
                    max={100}
                    value={offsetY}
                    onChange={(e) => setOffsetY(Number(e.target.value))}
                    className="flex-1 accent-[#8B7EC8]"
                  />
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                <label className="text-[11px] font-medium text-[#8B7EC8] cursor-pointer hover:underline">
                  Cambiar archivo
                  <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-[#68617F] dark:text-[#A29BB8] hover:underline"
                >
                  <RotateCcw size={12} />
                  <span>Restablecer</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {error && <p className="text-xs text-[#C96B84] text-center">{error}</p>}

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium min-h-[44px]"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={!srcUrl || uploading}
            onClick={handleSave}
            className="flex-1 py-2.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold min-h-[44px] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Check size={15} />
            <span>{uploading ? 'Guardando...' : 'Aplicar encuadre'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
