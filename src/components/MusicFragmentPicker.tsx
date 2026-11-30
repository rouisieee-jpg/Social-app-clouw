import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Music, Pause, Play, RefreshCw, Search, Trash2, Volume2 } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../lib/api';
import { MusicTrack } from '../types/clouw';

export interface MusicSelection {
  musicTitle: string;
  musicArtist: string;
  musicPreviewUrl: string;
  musicCoverUrl: string;
  musicStartSec: number;
  musicDurationSec: number;
}

export function formatSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

const WAVE_BARS = [38, 62, 85, 50, 74, 92, 55, 68, 95, 42, 78, 60, 88, 48, 72, 90, 56, 66, 82, 44, 70, 84, 52, 64];

export const MusicFragmentPicker: React.FC<{
  value: MusicSelection | null;
  onChange: (next: MusicSelection | null) => void;
  allowedDurations?: number[];
  compact?: boolean;
}> = ({ value, onChange, allowedDurations = [5, 10, 15, 30], compact = false }) => {
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [showSearch, setShowSearch] = useState(!value);
  const [playingPreviewUrl, setPlayingPreviewUrl] = useState<string | null>(null);
  const [isPlayingFragment, setIsPlayingFragment] = useState(false);
  const [fragmentProgress, setFragmentProgress] = useState(0);
  const [trackFullDuration, setTrackFullDuration] = useState<number>(30);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!value) setShowSearch(true);
  }, [value]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, []);

  const stopAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlayingPreviewUrl(null);
    setIsPlayingFragment(false);
    setFragmentProgress(0);
  };

  const handleSearch = async () => {
    const q = query.trim();
    if (!q) return;
    setSearching(true);
    try {
      const res = await apiFetch<{ tracks: MusicTrack[] }>(`/api/music/search?q=${encodeURIComponent(q)}`);
      setTracks(res.tracks || []);
    } catch {
      setTracks([]);
    } finally {
      setSearching(false);
    }
  };

  const toggleSearchTrackPreview = (track: MusicTrack) => {
    if (!track.previewUrl) return;
    if (playingPreviewUrl === track.previewUrl) {
      stopAudio();
      return;
    }
    stopAudio();
    const audio = new Audio(track.previewUrl);
    audio.onended = () => stopAudio();
    audio.play().catch(() => {});
    audioRef.current = audio;
    setPlayingPreviewUrl(track.previewUrl);
  };

  const selectTrack = (track: MusicTrack) => {
    stopAudio();
    const dur = allowedDurations.includes(15) ? 15 : allowedDurations[0];
    setTrackFullDuration(track.durationSec || 30);
    onChange({
      musicTitle: track.title,
      musicArtist: track.artist,
      musicPreviewUrl: track.previewUrl,
      musicCoverUrl: track.coverUrl,
      musicStartSec: 0,
      musicDurationSec: dur,
    });
    setShowSearch(false);
  };

  const previewWindowMax = 30;
  const maxStart = useMemo(() => {
    if (!value) return 0;
    return Math.max(0, previewWindowMax - value.musicDurationSec);
  }, [value]);

  const togglePlaySelectedFragment = () => {
    if (!value?.musicPreviewUrl) return;
    if (isPlayingFragment) {
      stopAudio();
      return;
    }
    stopAudio();
    const startSec = Math.max(0, Math.min(maxStart, value.musicStartSec));
    const endSec = Math.min(previewWindowMax, startSec + value.musicDurationSec);

    const audio = new Audio(resolveMediaUrl(value.musicPreviewUrl));
    audio.currentTime = startSec;
    audio.ontimeupdate = () => {
      if (!audioRef.current) return;
      const cur = audioRef.current.currentTime;
      if (cur >= endSec) {
        audioRef.current.currentTime = startSec;
        setFragmentProgress(0);
      } else {
        const pct = ((cur - startSec) / Math.max(1, endSec - startSec)) * 100;
        setFragmentProgress(Math.max(0, Math.min(100, pct)));
      }
    };
    audio.onended = () => {
      if (audioRef.current) {
        audioRef.current.currentTime = startSec;
        audioRef.current.play().catch(() => stopAudio());
      }
    };
    audio.play().catch(() => {});
    audioRef.current = audio;
    setIsPlayingFragment(true);
  };

  const updateStartSec = (nextStart: number) => {
    if (!value) return;
    const clamped = Math.max(0, Math.min(maxStart, Math.round(nextStart)));
    onChange({ ...value, musicStartSec: clamped });
    if (isPlayingFragment && audioRef.current) {
      audioRef.current.currentTime = clamped;
      setFragmentProgress(0);
    }
  };

  const updateDurationSec = (nextDur: number) => {
    if (!value) return;
    const nextMaxStart = Math.max(0, previewWindowMax - nextDur);
    const clampedStart = Math.min(value.musicStartSec, nextMaxStart);
    onChange({ ...value, musicDurationSec: nextDur, musicStartSec: clampedStart });
    if (isPlayingFragment && audioRef.current) {
      audioRef.current.currentTime = clampedStart;
      setFragmentProgress(0);
    }
  };

  return (
    <div className="rounded-2xl border border-[#E6E0F4] dark:border-[#2A2738] bg-[#F7F5FC] dark:bg-[#191724] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Music size={15} className="text-[#8B7EC8]" />
          <span className="text-xs font-semibold">Música y fragmento</span>
        </div>
        {value && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setShowSearch((prev) => !prev);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8B7EC8] hover:underline px-2 py-1 rounded-lg"
            >
              <RefreshCw size={12} />
              <span>{showSearch ? 'Ver fragmento' : 'Cambiar canción'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                onChange(null);
                setShowSearch(true);
              }}
              className="p-1.5 rounded-lg text-[#C96B84] hover:bg-black/5 dark:hover:bg-white/5"
              title="Quitar música"
            >
              <Trash2 size={14} />
            </button>
          </div>
        )}
      </div>

      {/* Selected Song & Exact Fragment Selector */}
      {value && !showSearch && (
        <div className="space-y-3">
          <div className="flex items-center gap-3 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5">
            {value.musicCoverUrl ? (
              <img
                src={resolveMediaUrl(value.musicCoverUrl)}
                alt={value.musicTitle}
                className="w-11 h-11 rounded-xl object-cover shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-[#EFEBF9] dark:bg-[#262335] flex items-center justify-center shrink-0">
                <Music size={18} className="text-[#8B7EC8]" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold truncate">{value.musicTitle}</p>
              <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate">
                {value.musicArtist} · Duración {formatSec(trackFullDuration)} (preview 0:30)
              </p>
            </div>
            <button
              type="button"
              onClick={togglePlaySelectedFragment}
              className="w-9 h-9 rounded-full bg-[#8B7EC8] text-white flex items-center justify-center shrink-0"
              aria-label={isPlayingFragment ? 'Pausar fragmento' : 'Reproducir fragmento'}
            >
              {isPlayingFragment ? <Pause size={15} /> : <Play size={15} className="ml-0.5" />}
            </button>
          </div>

          {/* Interactive Fragment Waveform & Timeline Slider */}
          <div className="rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-medium text-[#68617F] dark:text-[#A29BB8]">
                Fragmento: <strong className="text-[#8B7EC8] tabular-nums">{formatSec(value.musicStartSec)} – {formatSec(value.musicStartSec + value.musicDurationSec)}</strong>
              </span>
              <span className="text-[11px] font-semibold text-[#8B7EC8] tabular-nums">
                {value.musicDurationSec}s
              </span>
            </div>

            {/* Visual Waveform Window */}
            <div className="relative h-10 flex items-center gap-[3px] px-1 rounded-lg bg-[#F7F5FC] dark:bg-[#1D1B28] overflow-hidden">
              {WAVE_BARS.map((height, idx) => {
                const barStart = (idx / WAVE_BARS.length) * previewWindowMax;
                const barEnd = ((idx + 1) / WAVE_BARS.length) * previewWindowMax;
                const inSelection =
                  barEnd > value.musicStartSec && barStart < value.musicStartSec + value.musicDurationSec;
                const currentCursor =
                  value.musicStartSec + (fragmentProgress / 100) * value.musicDurationSec;
                const isPlayed = isPlayingFragment && inSelection && barStart <= currentCursor;
                return (
                  <div
                    key={idx}
                    onClick={() => updateStartSec(Math.min(maxStart, Math.floor(barStart)))}
                    className={`flex-1 rounded-full transition-colors cursor-pointer ${
                      isPlayed
                        ? 'bg-[#68A0E8]'
                        : inSelection
                          ? 'bg-[#8B7EC8]'
                          : 'bg-[#D6CFE9] dark:bg-[#322E45]'
                    }`}
                    style={{ height: `${height}%` }}
                  />
                );
              })}
            </div>

            {/* Start-second scrubber */}
            {maxStart > 0 && (
              <div>
                <input
                  type="range"
                  min={0}
                  max={maxStart}
                  step={1}
                  value={value.musicStartSec}
                  onChange={(e) => updateStartSec(Number(e.target.value))}
                  className="w-full accent-[#8B7EC8] cursor-pointer"
                  aria-label="Segundo de inicio del fragmento"
                />
                <div className="flex justify-between text-[10px] text-[#68617F] dark:text-[#A29BB8] tabular-nums">
                  <span>0:00</span>
                  <span>Inicio: {formatSec(value.musicStartSec)}</span>
                  <span>0:30</span>
                </div>
              </div>
            )}

            {/* Duration selector */}
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">Duración:</span>
              <div className="flex gap-1.5">
                {allowedDurations.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => updateDurationSec(sec)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                      value.musicDurationSec === sec
                        ? 'bg-[#8B7EC8] text-white'
                        : 'bg-[#F7F5FC] dark:bg-[#1D1B28] text-[#68617F] dark:text-[#A29BB8]'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Search Catalog (iTunes legal 30s previews) */}
      {showSearch && (
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#68617F]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearch();
                  }
                }}
                placeholder="Buscar canción o artista..."
                className="w-full rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] pl-8 pr-3 py-2 text-xs outline-none focus:border-[#8B7EC8] min-h-[38px]"
              />
            </div>
            <button
              type="button"
              onClick={handleSearch}
              disabled={searching}
              className="px-3.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold min-h-[38px]"
            >
              {searching ? '...' : 'Buscar'}
            </button>
          </div>

          {tracks.length > 0 && (
            <div className={`${compact ? 'max-h-40' : 'max-h-52'} overflow-y-auto space-y-1.5 pr-0.5`}>
              {tracks.map((t) => {
                const isPrevPlaying = playingPreviewUrl === t.previewUrl;
                return (
                  <div
                    key={t.trackId}
                    className="flex items-center gap-2.5 p-2 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738]"
                  >
                    <img
                      src={t.coverUrl}
                      alt={t.title}
                      className="w-10 h-10 rounded-lg object-cover shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold truncate">{t.title}</p>
                      <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate">
                        {t.artist} {t.durationSec ? `· ${formatSec(t.durationSec)}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleSearchTrackPreview(t)}
                      className="p-2 rounded-full bg-[#F7F5FC] dark:bg-[#1D1B28] text-[#8B7EC8]"
                      title="Escuchar vista previa"
                    >
                      {isPrevPlaying ? <Pause size={13} /> : <Volume2 size={13} />}
                    </button>
                    <button
                      type="button"
                      onClick={() => selectTrack(t)}
                      className="px-2.5 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-[11px] font-semibold shrink-0"
                    >
                      Elegir
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const MusicBadgePlayer: React.FC<{
  title: string;
  artist?: string | null;
  previewUrl?: string | null;
  coverUrl?: string | null;
  startSec?: number;
  durationSec?: number;
  darkOverlay?: boolean;
}> = ({
  title,
  artist,
  previewUrl,
  coverUrl,
  startSec = 0,
  durationSec = 15,
  darkOverlay = false,
}) => {
  const [playing, setPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
  }, [previewUrl, startSec, durationSec]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!previewUrl) return;
    if (playing && audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
      setPlaying(false);
      return;
    }

    const s = Math.max(0, startSec);
    const end = Math.min(30, s + Math.max(3, durationSec));
    const audio = new Audio(resolveMediaUrl(previewUrl));
    audio.currentTime = s;
    audio.ontimeupdate = () => {
      if (audio.currentTime >= end) {
        audio.currentTime = s;
      }
    };
    audio.onended = () => {
      setPlaying(false);
      audioRef.current = null;
    };
    audio.play().catch(() => setPlaying(false));
    audioRef.current = audio;
    setPlaying(true);
  };

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 max-w-full ${
        darkOverlay
          ? 'bg-black/55 backdrop-blur-md text-white border border-white/15'
          : 'bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738]'
      }`}
    >
      {coverUrl ? (
        <img src={resolveMediaUrl(coverUrl)} alt={title} className="w-7 h-7 rounded-lg object-cover shrink-0" />
      ) : (
        <div className="w-7 h-7 rounded-lg bg-[#8B7EC8]/20 flex items-center justify-center shrink-0">
          <Music size={13} className="text-[#8B7EC8]" />
        </div>
      )}
      <div className="min-w-0 flex-1 text-left">
        <p className="text-[11px] font-semibold truncate">{title}</p>
        <p className={`text-[10px] truncate ${darkOverlay ? 'text-white/75' : 'text-[#68617F] dark:text-[#A29BB8]'}`}>
          {artist || 'Música'} · {formatSec(startSec)}–{formatSec(startSec + durationSec)}
        </p>
      </div>
      {previewUrl && (
        <button
          type="button"
          onClick={togglePlay}
          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
            darkOverlay ? 'bg-white text-[#191625]' : 'bg-[#8B7EC8] text-white'
          }`}
          aria-label={playing ? 'Pausar fragmento' : 'Reproducir fragmento'}
        >
          {playing ? <Pause size={12} /> : <Play size={12} className="ml-0.5" />}
        </button>
      )}
    </div>
  );
};
