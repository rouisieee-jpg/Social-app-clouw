import React, { useEffect, useState } from 'react';
import { Film, Hash, Layers, Search, X } from 'lucide-react';
import { apiFetch, resolveMediaUrl } from '../lib/api';
import { PostItem, PublicUser, SelfUser } from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { PostCard } from './PostCard';

export const ExploreView: React.FC<{
  me: SelfUser;
  onOpenProfile: (username: string) => void;
  onOpenHashtag?: (tag: string) => void;
}> = ({ me, onOpenProfile, onOpenHashtag }) => {
  const [query, setQuery] = useState('');
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [recommended, setRecommended] = useState<PublicUser[]>([]);
  const [trendingTags, setTrendingTags] = useState<{ tag: string; count: number }[]>([]);
  const [searchResults, setSearchResults] = useState<PublicUser[] | null>(null);
  const [selectedPost, setSelectedPost] = useState<PostItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [followingMap, setFollowingMap] = useState<Record<number, string>>({});

  useEffect(() => {
    setLoading(true);
    Promise.all([
      apiFetch<{ posts: PostItem[]; recommendedUsers: PublicUser[] }>('/api/posts/explore'),
      apiFetch<{ suggestions: { tag: string; count: number }[] }>('/api/posts/hashtags/suggestions'),
    ])
      .then(([exploreRes, tagRes]) => {
        setPosts(exploreRes.posts || []);
        setRecommended(exploreRes.recommendedUsers || []);
        setTrendingTags(tagRes.suggestions || []);
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setSearchResults(null);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(trimmed)}`)
        .then((res) => setSearchResults(res.users))
        .catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  const handleFollow = async (targetId: number) => {
    try {
      const res = await apiFetch<{ status: string }>(`/api/users/${targetId}/follow`, { method: 'POST' });
      setFollowingMap((prev) => ({ ...prev, [targetId]: res.status }));
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Search Bar */}
      <div className="relative">
        <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#68617F] dark:text-[#A29BB8]" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar personas, cuentas oficiales o bots..."
          className="w-full rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] pl-11 pr-10 py-3 text-sm outline-none focus:border-[#8B7EC8] min-h-[46px]"
        />
        {query && (
          <button
            type="button"
            onClick={() => setQuery('')}
            className="absolute right-3 top-1/2 -translate-y-1/2 p-1.5 text-[#68617F]"
          >
            <X size={16} />
          </button>
        )}
      </div>

      {/* Live Search Results */}
      {searchResults !== null ? (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold text-[#68617F] dark:text-[#A29BB8]">
            Resultados ({searchResults.length})
          </h3>
          {searchResults.length === 0 ? (
            <p className="text-sm text-[#68617F] dark:text-[#A29BB8] py-6 text-center">
              No encontramos usuarios con ese nombre.
            </p>
          ) : (
            <div className="divide-y divide-[#E6E0F4] dark:divide-[#242133]">
              {searchResults.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onOpenProfile(u.username)}
                  className="w-full flex items-center justify-between py-3 px-1 hover:bg-[#F7F5FC] dark:hover:bg-[#14131C] rounded-xl text-left transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <UserAvatar user={u} size="md" />
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold">{u.alias}</span>
                        <VerificationBadge
                          badge={u.verificationBadge}
                          isVerified={u.isVerified}
                          isBot={u.isBot}
                          isOfficial={u.isOfficial}
                          category={u.verificationCategory}
                        />
                      </div>
                      <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">@{u.username}</p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#8B7EC8]">Ver perfil</span>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Trending Hashtags */}
          {trendingTags.length > 0 && (
            <section>
              <div className="flex items-center gap-1.5 mb-2">
                <Hash size={14} className="text-[#8B7EC8]" />
                <h3 className="text-xs font-semibold text-[#68617F] dark:text-[#A29BB8]">
                  Hashtags populares
                </h3>
              </div>
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {trendingTags.map((t) => (
                  <button
                    key={t.tag}
                    type="button"
                    onClick={() => onOpenHashtag?.(t.tag)}
                    className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] hover:border-[#8B7EC8] text-xs font-medium transition-colors"
                  >
                    <span className="text-[#8B7EC8] font-semibold">#{t.tag}</span>
                    {t.count > 0 && (
                      <span className="text-[10px] text-[#68617F] dark:text-[#A29BB8] tabular-nums">
                        {t.count}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Recommended Accounts */}
          {recommended.length > 0 && (
            <section>
              <h3 className="text-sm font-semibold mb-3">Cuentas recomendadas</h3>
              <div className="flex gap-3 overflow-x-auto no-scrollbar pb-2">
                {recommended.map((u) => {
                  const st = followingMap[u.id] || 'none';
                  return (
                    <div
                      key={u.id}
                      className="w-40 shrink-0 rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-3.5 flex flex-col items-center text-center"
                    >
                      <button type="button" onClick={() => onOpenProfile(u.username)} className="flex flex-col items-center">
                        <UserAvatar user={u} size="lg" />
                        <div className="flex items-center gap-1 mt-2 max-w-full">
                          <span className="text-xs font-semibold truncate max-w-[100px]">{u.alias}</span>
                          <VerificationBadge
                            badge={u.verificationBadge}
                            isVerified={u.isVerified}
                            isBot={u.isBot}
                            isOfficial={u.isOfficial}
                            size={12}
                          />
                        </div>
                        <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate max-w-[120px]">
                          @{u.username}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFollow(u.id)}
                        className={`mt-3 w-full py-1.5 rounded-xl text-xs font-semibold transition-colors min-h-[36px] ${
                          st === 'accepted'
                            ? 'bg-white dark:bg-[#1D1B28] border border-[#E6E0F4] dark:border-[#2A2738]'
                            : st === 'pending'
                              ? 'bg-[#EFEBF9] dark:bg-[#242133] text-[#68617F]'
                              : 'bg-[#8B7EC8] text-white hover:bg-[#7A6CB8]'
                        }`}
                      >
                        {st === 'accepted' ? 'Siguiendo' : st === 'pending' ? 'Solicitado' : 'Seguir'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Media Gallery */}
          <section>
            <h3 className="text-sm font-semibold mb-3">Publicaciones populares</h3>
            {loading ? (
              <div className="grid grid-cols-3 gap-1.5">
                {Array.from({ length: 9 }).map((_, idx) => (
                  <div key={idx} className="aspect-square rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] animate-pulse" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <p className="text-sm text-[#68617F] dark:text-[#A29BB8] py-10 text-center">
                Aún no hay publicaciones públicas en Explorar.
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {posts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPost(p)}
                    className="relative aspect-square rounded-xl overflow-hidden bg-[#F7F5FC] dark:bg-[#14131C] group"
                  >
                    {p.mediaType === 'video' ? (
                      <>
                        <video src={resolveMediaUrl(p.mediaUrl)} className="w-full h-full object-cover" />
                        <span className="absolute top-2 right-2 p-1 rounded-full bg-black/55 text-white">
                          <Film size={13} />
                        </span>
                      </>
                    ) : (
                      <img
                        src={resolveMediaUrl(p.mediaUrl)}
                        alt={p.caption || 'Explorar'}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    )}
                    {p.mediaItems && p.mediaItems.length > 1 && (
                      <span className="absolute top-2 left-2 p-1 rounded-full bg-black/55 text-white">
                        <Layers size={12} />
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {/* Selected Post Detail Modal */}
      {selectedPost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 safe-pt safe-pb overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setSelectedPost(null)}
                className="p-2 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]"
              >
                <X size={18} />
              </button>
            </div>
            <PostCard
              post={selectedPost}
              currentUserId={me.id}
              currentUserRole={me.role}
              onOpenProfile={(uname) => {
                setSelectedPost(null);
                onOpenProfile(uname);
              }}
              onOpenHashtag={(tag) => {
                setSelectedPost(null);
                onOpenHashtag?.(tag);
              }}
              onUpdated={(updated) => {
                setSelectedPost(updated);
                setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
              }}
              onDeleted={(id) => {
                setSelectedPost(null);
                setPosts((prev) => prev.filter((x) => x.id !== id));
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
