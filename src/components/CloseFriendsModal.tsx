import React, { useEffect, useState } from 'react';
import { Check, Lock, Palette, Search, Star, UserMinus, UserPlus, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { PublicUser, SelfUser } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';

const RING_COLOR_PRESETS = [
  '#34D399', // Esmeralda
  '#8B7EC8', // Lavanda CLOUW
  '#68A0E8', // Azul cielo
  '#E38DA3', // Rosa suave
  '#F59E0B', // Ámbar
  '#14B8A6', // Turquesa
];

export const CloseFriendsModal: React.FC<{
  open: boolean;
  me: SelfUser;
  onClose: () => void;
  onUpdated?: (ringColor: string) => void;
}> = ({ open, me, onClose, onUpdated }) => {
  const [friends, setFriends] = useState<PublicUser[]>([]);
  const [ringColor, setRingColor] = useState(me.closeFriendsRingColor || '#34D399');
  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<PublicUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingColor, setSavingColor] = useState(false);

  const loadCloseFriends = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: PublicUser[]; ringColor: string }>('/api/close-friends');
      setFriends(res.users || []);
      setRingColor(res.ringColor || '#34D399');
    } catch {
      // Ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      loadCloseFriends();
      setQuery('');
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(query.trim())}`)
        .then((res) => setSearchResults((res.users || []).filter((u) => u.id !== me.id)))
        .catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [open, query, me.id]);

  if (!open) return null;

  const friendIdSet = new Set(friends.map((f) => f.id));

  const toggleFriend = async (user: PublicUser) => {
    const isAdded = friendIdSet.has(user.id);
    try {
      if (isAdded) {
        await apiFetch(`/api/close-friends/${user.id}`, { method: 'DELETE' });
        setFriends((prev) => prev.filter((u) => u.id !== user.id));
      } else {
        await apiFetch(`/api/close-friends/${user.id}`, { method: 'POST' });
        setFriends((prev) => [user, ...prev]);
      }
    } catch {
      // Ignore
    }
  };

  const handleSaveRingColor = async (color: string) => {
    setRingColor(color);
    setSavingColor(true);
    try {
      const res = await apiFetch<{ ringColor: string }>('/api/close-friends/ring-color', {
        method: 'PUT',
        body: JSON.stringify({ color }),
      });
      setRingColor(res.ringColor);
      onUpdated?.(res.ringColor);
    } catch {
      // Ignore
    } finally {
      setSavingColor(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E0F4] dark:border-[#242133]">
          <div className="flex items-center gap-2">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center text-white"
              style={{ backgroundColor: ringColor }}
            >
              <Star size={15} fill="currentColor" />
            </span>
            <div>
              <h3 className="text-base font-semibold">Mejores Amigos</h3>
              <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                {friends.length} personas seleccionadas
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]">
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-3 space-y-2.5">
          <div className="flex items-center gap-2 text-[11px] text-[#68617F] dark:text-[#A29BB8]">
            <Lock size={13} className="text-[#8B7EC8] shrink-0" />
            <span>Tu lista es privada: puedes agregar o quitar personas sin seguirse mutuamente.</span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs font-medium flex items-center gap-1.5">
              <Palette size={13} className="text-[#8B7EC8]" />
              <span>Color del anillo:</span>
            </span>
            <div className="flex items-center gap-1.5">
              {RING_COLOR_PRESETS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => handleSaveRingColor(c)}
                  className="w-6 h-6 rounded-full border-2 flex items-center justify-center transition-transform hover:scale-110"
                  style={{
                    backgroundColor: c,
                    borderColor: ringColor.toUpperCase() === c ? '#191625' : 'transparent',
                  }}
                  aria-label={`Color ${c}`}
                >
                  {ringColor.toUpperCase() === c && <Check size={11} className="text-white" />}
                </button>
              ))}
              <label
                className="w-6 h-6 rounded-full border border-[#D6CFE9] dark:border-[#343047] overflow-hidden cursor-pointer relative"
                title="Elegir cualquier color"
              >
                <input
                  type="color"
                  value={ringColor}
                  onChange={(e) => handleSaveRingColor(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                />
                <span className="block w-full h-full" style={{ backgroundColor: ringColor }} />
              </label>
            </div>
          </div>
          {savingColor && <p className="text-[10px] text-[#8B7EC8]">Guardando color...</p>}
        </div>

        {/* Search Input */}
        <div className="relative mt-3">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#68617F]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar cualquier persona en CLOUW..."
            className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] pl-9 pr-3 py-2.5 text-xs outline-none focus:border-[#8B7EC8] min-h-[42px]"
          />
        </div>

        {/* Members + Search List */}
        <div className="mt-3 flex-1 overflow-y-auto space-y-2 pr-0.5">
          {loading ? (
            <p className="text-xs text-center text-[#68617F] py-8">Cargando lista...</p>
          ) : (
            <>
              {friends.length > 0 && !query.trim() && (
                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold text-[#68617F] dark:text-[#A29BB8] px-1">
                    En tus Mejores Amigos
                  </p>
                  {friends.map((u) => (
                    <div
                      key={u.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-2xl bg-[#F7F5FC] dark:bg-[#191724]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <UserAvatar user={u} size="sm" storyRing="close_friends" storyRingColor={ringColor} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="text-xs font-semibold truncate">{u.alias}</span>
                            <VerificationBadge badge={u.verificationBadge} isVerified={u.isVerified} isBot={u.isBot} isOfficial={u.isOfficial} size={12} />
                          </div>
                          <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate">@{u.username}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleFriend(u)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] text-[11px] font-medium text-[#C96B84]"
                      >
                        <UserMinus size={12} />
                        <span>Quitar</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 pt-1">
                <p className="text-[11px] font-semibold text-[#68617F] dark:text-[#A29BB8] px-1">
                  {query.trim() ? 'Resultados' : 'Agregar personas'}
                </p>
                {searchResults
                  .filter((u) => query.trim() || !friendIdSet.has(u.id))
                  .map((u) => {
                    const added = friendIdSet.has(u.id);
                    return (
                      <div
                        key={u.id}
                        className="flex items-center justify-between gap-2 p-2 rounded-2xl hover:bg-[#F7F5FC] dark:hover:bg-[#191724]"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <UserAvatar
                            user={u}
                            size="sm"
                            storyRing={added ? 'close_friends' : 'none'}
                            storyRingColor={ringColor}
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1">
                              <span className="text-xs font-semibold truncate">{u.alias}</span>
                              <VerificationBadge badge={u.verificationBadge} isVerified={u.isVerified} isBot={u.isBot} isOfficial={u.isOfficial} size={12} />
                            </div>
                            <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate">@{u.username}</p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleFriend(u)}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold ${
                            added
                              ? 'bg-[#EFEBF9] dark:bg-[#242133] text-[#4A3F7A] dark:text-[#DDD6FA]'
                              : 'bg-[#8B7EC8] text-white'
                          }`}
                        >
                          {added ? <Check size={12} /> : <UserPlus size={12} />}
                          <span>{added ? 'Agregado' : 'Agregar'}</span>
                        </button>
                      </div>
                    );
                  })}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
