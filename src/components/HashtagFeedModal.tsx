import React, { useEffect, useState } from 'react';
import { Hash, X } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { PostItem, SelfUser } from '../types/clouw';
import { PostCard } from './PostCard';

export const HashtagFeedModal: React.FC<{
  tag: string | null;
  me: SelfUser;
  onClose: () => void;
  onOpenProfile: (username: string) => void;
  onSelectHashtag: (tag: string) => void;
}> = ({ tag, me, onClose, onOpenProfile, onSelectHashtag }) => {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!tag) return;
    setLoading(true);
    apiFetch<{ tag: string; posts: PostItem[] }>(`/api/posts/hashtag/${encodeURIComponent(tag)}`)
      .then((res) => setPosts(res.posts || []))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, [tag]);

  if (!tag) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 safe-pt safe-pb">
      <div className="w-full max-w-xl rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[88vh] flex flex-col">
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E0F4] dark:border-[#242133]">
          <div className="flex items-center gap-2">
            <span className="w-9 h-9 rounded-2xl bg-[#EFEBF9] dark:bg-[#1F1D2C] text-[#8B7EC8] flex items-center justify-center">
              <Hash size={18} />
            </span>
            <div>
              <h3 className="text-base font-semibold">#{tag}</h3>
              <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                {loading ? 'Buscando...' : `${posts.length} publicaciones relacionadas`}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-full hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28]">
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 flex-1 overflow-y-auto space-y-3 pr-0.5">
          {loading ? (
            <p className="text-xs text-center text-[#68617F] py-10">Cargando publicaciones con #{tag}...</p>
          ) : posts.length === 0 ? (
            <p className="text-xs text-center text-[#68617F] py-10">
              Aún no hay publicaciones visibles con #{tag}.
            </p>
          ) : (
            posts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUserId={me.id}
                currentUserRole={me.role}
                onOpenProfile={(uname) => {
                  onClose();
                  onOpenProfile(uname);
                }}
                onOpenHashtag={(t) => onSelectHashtag(t)}
                onUpdated={(updated) => setPosts((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))}
                onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};
