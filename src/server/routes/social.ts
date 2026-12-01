import { Router } from 'express';
import { and, asc, desc, eq, gt, ilike, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  blocks,
  closeFriends,
  comments,
  conversations,
  follows,
  highlightItems,
  highlights,
  messages,
  postLikes,
  posts,
  reports,
  reposts,
  savedPosts,
  stories,
  storyLikes,
  storyViews,
  users,
  type PostMediaItem,
  type PostPhotoTag,
} from '../../db/schema.ts';
import {
  type AuthenticatedRequest,
  canViewPostByVisibility,
  canViewUserContent,
  createNotification,
  enrichPosts,
  extractHashtagsAndMentions,
  getAuthorsWhoAddedViewerToCloseFriends,
  getBlockedIdsForUser,
  getFollowingIds,
  isCloseFriendOf,
  logModerationCloseFriendsAccess,
  recalculatePostCounts,
  requireAuth,
} from '../helpers.ts';
import { sanitizeHexColor, sanitizeProfileLinks, toPublicUser, toSelfUser, validateSafeMediaUrl } from '../security.ts';
import { sendToUser } from '../ws.ts';

export const socialRouter = Router();

// --- Music Search (Real iTunes Search API) ---
socialRouter.get('/music/search', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q) return res.json({ tracks: [] });
    const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=12`;
    const response = await fetch(url);
    if (!response.ok) {
      return res.status(502).json({ error: 'No se pudo consultar el catálogo musical.' });
    }
    const data = (await response.json()) as any;
    const tracks = (data.results || [])
      .filter((t: any) => Boolean(t.previewUrl))
      .map((t: any) => ({
        trackId: t.trackId,
        title: t.trackName,
        artist: t.artistName,
        album: t.collectionName,
        coverUrl: (t.artworkUrl100 || '').replace('100x100', '300x300'),
        previewUrl: t.previewUrl || '',
        durationSec: t.trackTimeMillis ? Math.round(Number(t.trackTimeMillis) / 1000) : 30,
        previewDurationSec: 30,
      }));
    res.json({ tracks });
  } catch (err) {
    console.error('Music search error:', err);
    res.status(500).json({ error: 'Error al buscar canciones.' });
  }
});

// --- GIF Search (Real Tenor / Giphy proxy when configured) ---
socialRouter.get('/gifs/search', requireAuth, async (req, res) => {
  try {
    const q = String(req.query.q || 'happy').trim();
    if (process.env.TENOR_API_KEY) {
      const url = `https://tenor.googleapis.com/v2/search?q=${encodeURIComponent(q)}&key=${encodeURIComponent(process.env.TENOR_API_KEY)}&limit=16&media_filter=gif,tinygif`;
      const resp = await fetch(url);
      if (resp.ok) {
        const json = (await resp.json()) as any;
        const gifs = (json.results || []).map((item: any) => ({
          id: item.id,
          title: item.content_description || 'GIF',
          url: item.media_formats?.gif?.url || item.media_formats?.tinygif?.url,
          previewUrl: item.media_formats?.tinygif?.url || item.media_formats?.gif?.url,
        }));
        return res.json({ configured: true, gifs });
      }
    }
    if (process.env.GIPHY_API_KEY) {
      const url = `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(process.env.GIPHY_API_KEY)}&q=${encodeURIComponent(q)}&limit=16&rating=pg`;
      const resp = await fetch(url);
      if (resp.ok) {
        const json = (await resp.json()) as any;
        const gifs = (json.data || []).map((item: any) => ({
          id: item.id,
          title: item.title || 'GIF',
          url: item.images?.original?.url,
          previewUrl: item.images?.fixed_width?.url || item.images?.original?.url,
        }));
        return res.json({ configured: true, gifs });
      }
    }
    res.json({
      configured: false,
      gifs: [],
      message: 'Configura TENOR_API_KEY o GIPHY_API_KEY en el servidor para habilitar el buscador de GIFs, o sube un GIF directamente desde tu dispositivo.',
    });
  } catch (err) {
    console.error('GIF search error:', err);
    res.status(500).json({ error: 'Error al buscar GIFs.' });
  }
});

// --- Close Friends (Private One-Way List & Ring Color) ---
socialRouter.get('/close-friends', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rows = await db
      .select()
      .from(closeFriends)
      .where(eq(closeFriends.userId, me.id))
      .orderBy(desc(closeFriends.createdAt));
    if (rows.length === 0) {
      return res.json({
        users: [],
        ringColor: me.closeFriendsRingColor || '#34D399',
      });
    }
    const friendUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, rows.map((r) => r.friendUserId)));
    const map = new Map(friendUsers.map((u) => [u.id, toPublicUser(u)]));
    res.json({
      users: rows.map((r) => map.get(r.friendUserId)).filter(Boolean),
      ringColor: me.closeFriendsRingColor || '#34D399',
    });
  } catch (err) {
    console.error('Close friends list error:', err);
    res.status(500).json({ error: 'No se pudo cargar tu lista de Mejores Amigos.' });
  }
});

socialRouter.put('/close-friends/ring-color', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const cleanColor = sanitizeHexColor(req.body?.color, me.closeFriendsRingColor || '#34D399');
    const [updated] = await db
      .update(users)
      .set({ closeFriendsRingColor: cleanColor })
      .where(eq(users.id, me.id))
      .returning();
    res.json({ ringColor: updated.closeFriendsRingColor, user: toSelfUser(updated) });
  } catch (err) {
    console.error('Close friends ring color error:', err);
    res.status(500).json({ error: 'No se pudo guardar el color del anillo.' });
  }
});

socialRouter.post('/close-friends/:userId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.userId);
    if (!targetId || targetId === me.id) {
      return res.status(400).json({ error: 'Usuario inválido.' });
    }
    const blocked = await getBlockedIdsForUser(me.id);
    if (blocked.has(targetId)) {
      return res.status(403).json({ error: 'No puedes agregar un usuario bloqueado.' });
    }
    const [target] = await db.select().from(users).where(and(eq(users.id, targetId), eq(users.accountStatus, 'active'))).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    await db
      .insert(closeFriends)
      .values({ userId: me.id, friendUserId: targetId })
      .onConflictDoNothing();
    res.status(201).json({ ok: true, user: toPublicUser(target) });
  } catch (err) {
    console.error('Add close friend error:', err);
    res.status(500).json({ error: 'No se pudo agregar a Mejores Amigos.' });
  }
});

socialRouter.delete('/close-friends/:userId', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.userId);
    await db
      .delete(closeFriends)
      .where(and(eq(closeFriends.userId, me.id), eq(closeFriends.friendUserId, targetId)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Remove close friend error:', err);
    res.status(500).json({ error: 'No se pudo quitar de Mejores Amigos.' });
  }
});

// Helper to parse & validate post payload (used on create & edit)
function parseMediaItemsInput(mediaItemsRaw: unknown, fallbackUrl: unknown, fallbackType: unknown): PostMediaItem[] | null {
  if (Array.isArray(mediaItemsRaw) && mediaItemsRaw.length > 0) {
    const clean: PostMediaItem[] = [];
    for (const item of mediaItemsRaw.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const url = String((item as any).url || '').trim();
      if (!url || !validateSafeMediaUrl(url)) return null;
      const mediaType = (item as any).mediaType === 'video' ? 'video' : 'image';
      const altText = String((item as any).altText || '').trim().slice(0, 300);
      clean.push({ url, mediaType, altText });
    }
    return clean.length > 0 ? clean : null;
  }
  if (fallbackUrl && validateSafeMediaUrl(String(fallbackUrl))) {
    return [
      {
        url: String(fallbackUrl).trim(),
        mediaType: fallbackType === 'video' ? 'video' : 'image',
        altText: '',
      },
    ];
  }
  return null;
}

function parsePhotoTagsInput(raw: unknown, maxMediaCount: number): PostPhotoTag[] {
  if (!Array.isArray(raw)) return [];
  const clean: PostPhotoTag[] = [];
  for (const t of raw.slice(0, 30)) {
    if (!t || typeof t !== 'object') continue;
    const username = String((t as any).username || '').trim().toLowerCase().replace(/^@/, '');
    if (!/^[a-z0-9_]{3,24}$/.test(username)) continue;
    const mediaIndex = Math.max(0, Math.min(Math.max(0, maxMediaCount - 1), Math.floor(Number((t as any).mediaIndex || 0))));
    const x = Math.max(2, Math.min(98, Number((t as any).x ?? 50)));
    const y = Math.max(2, Math.min(98, Number((t as any).y ?? 50)));
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    clean.push({ mediaIndex, username, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 });
  }
  return clean;
}

async function notifyMentionedAndTaggedUsers(params: {
  actor: typeof users.$inferSelect;
  postId: number;
  mentions: string[];
  photoTags: PostPhotoTag[];
  alreadyNotifiedUsernames?: Set<string>;
}) {
  const { actor, postId, mentions, photoTags, alreadyNotifiedUsernames = new Set() } = params;
  const blocked = await getBlockedIdsForUser(actor.id);
  const tagUsernames = new Set(photoTags.map((t) => t.username));
  const allNames = [...new Set([...mentions, ...tagUsernames])].filter((u) => !alreadyNotifiedUsernames.has(u));
  if (allNames.length === 0) return;

  const targetRows = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(and(eq(users.accountStatus, 'active'), inArray(users.username, allNames)));

  for (const target of targetRows) {
    if (target.id === actor.id || blocked.has(target.id)) continue;
    const isTagged = tagUsernames.has(target.username);
    const isMentioned = mentions.includes(target.username);
    if (isTagged) {
      await createNotification({
        recipientId: target.id,
        actorId: actor.id,
        type: 'mention',
        entityType: 'post',
        entityId: postId,
        message: `@${actor.username} te etiquetó en una publicación.`,
      });
    } else if (isMentioned) {
      await createNotification({
        recipientId: target.id,
        actorId: actor.id,
        type: 'mention',
        entityType: 'post',
        entityId: postId,
        message: `@${actor.username} te mencionó en una publicación.`,
      });
    }
  }
}

// --- Feed, Explore, Drafts, Hashtags & Saved Posts ---
socialRouter.get('/posts/feed', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const closeFriendAuthorIds = await getAuthorsWhoAddedViewerToCloseFriends(me.id);

    const officialUsers = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    const allowedAuthorIds = new Set<number>([me.id, ...following, ...officialUsers.map((o) => o.id)]);
    for (const b of blocked) allowedAuthorIds.delete(b);
    const allowedList = [...allowedAuthorIds];

    const [rawOriginals, rawReposts] = await Promise.all([
      allowedList.length
        ? db
            .select()
            .from(posts)
            .where(and(eq(posts.status, 'published'), inArray(posts.authorId, allowedList)))
            .orderBy(desc(posts.createdAt))
            .limit(60)
        : Promise.resolve([]),
      allowedList.length
        ? db
            .select()
            .from(reposts)
            .where(inArray(reposts.userId, allowedList))
            .orderBy(desc(reposts.createdAt))
            .limit(45)
        : Promise.resolve([]),
    ]);

    const visibleOriginals: (typeof posts.$inferSelect)[] = [];
    for (const p of rawOriginals) {
      if (
        await canViewPostByVisibility({
          viewer: me,
          post: p,
          followingIds: following,
          closeFriendAuthorIds,
          logModeration: false,
        })
      ) {
        visibleOriginals.push(p);
      }
    }

    const repostPostIds = [...new Set(rawReposts.map((r) => r.postId))];
    const repostTargetPosts = repostPostIds.length
      ? await db
          .select()
          .from(posts)
          .where(and(eq(posts.status, 'published'), inArray(posts.id, repostPostIds)))
      : [];

    const allTargetAuthorIds = [...new Set(repostTargetPosts.map((p) => p.authorId))];
    const targetAuthors = allTargetAuthorIds.length
      ? await db.select().from(users).where(inArray(users.id, allTargetAuthorIds))
      : [];
    const targetAuthorMap = new Map(targetAuthors.map((u) => [u.id, u]));

    const visibleRepostPosts: (typeof posts.$inferSelect)[] = [];
    for (const p of repostTargetPosts) {
      if (blocked.has(p.authorId)) continue;
      const authorRow = targetAuthorMap.get(p.authorId);
      if (!authorRow) continue;
      if (
        (await canViewUserContent(me.id, me.role, authorRow)) &&
        (await canViewPostByVisibility({
          viewer: me,
          post: p,
          followingIds: following,
          closeFriendAuthorIds,
          logModeration: false,
        }))
      ) {
        visibleRepostPosts.push(p);
      }
    }

    const reposterIds = [...new Set(rawReposts.map((r) => r.userId))];
    const reposterRows = reposterIds.length
      ? await db.select().from(users).where(inArray(users.id, reposterIds))
      : [];
    const reposterMap = new Map(reposterRows.map((u) => [u.id, toPublicUser(u)]));

    const uniquePostsMap = new Map<number, typeof posts.$inferSelect>();
    for (const p of visibleOriginals) uniquePostsMap.set(p.id, p);
    for (const p of visibleRepostPosts) uniquePostsMap.set(p.id, p);

    const enrichedList = await enrichPosts([...uniquePostsMap.values()], me.id);
    const enrichedMap = new Map(enrichedList.map((p) => [p.id, p]));

    const feedEntries: any[] = [];
    for (const p of visibleOriginals) {
      const ep = enrichedMap.get(p.id);
      if (ep) {
        feedEntries.push({
          ...ep,
          repostedBy: null,
          repostedAt: null,
          feedEntryId: `post-${p.id}`,
          _sortTime: new Date(p.createdAt).getTime(),
        });
      }
    }
    for (const r of rawReposts) {
      const ep = enrichedMap.get(r.postId);
      const reposter = reposterMap.get(r.userId);
      if (ep && reposter) {
        feedEntries.push({
          ...ep,
          repostedBy: reposter,
          repostedAt: r.createdAt,
          feedEntryId: `repost-${r.id}`,
          _sortTime: new Date(r.createdAt).getTime(),
        });
      }
    }

    feedEntries.sort((a, b) => b._sortTime - a._sortTime);
    const finalPosts = feedEntries.slice(0, 60).map(({ _sortTime, ...rest }) => rest);
    res.json({ posts: finalPosts });
  } catch (err) {
    console.error('Feed error:', err);
    res.status(500).json({ error: 'No se pudo cargar tu inicio.' });
  }
});

socialRouter.get('/posts/explore', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);

    const publicUsers = await db
      .select()
      .from(users)
      .where(and(eq(users.isPrivate, false), eq(users.accountStatus, 'active')));

    const visiblePublicIds = publicUsers
      .filter((u) => !blocked.has(u.id))
      .map((u) => u.id);

    const rawPosts = visiblePublicIds.length
      ? await db
          .select()
          .from(posts)
          .where(
            and(
              eq(posts.status, 'published'),
              eq(posts.visibility, 'everyone'),
              inArray(posts.authorId, visiblePublicIds)
            )
          )
          .orderBy(desc(posts.likesCount), desc(posts.createdAt))
          .limit(60)
      : [];

    const enriched = await enrichPosts(rawPosts, me.id);

    const recommended = publicUsers
      .filter((u) => u.id !== me.id && !blocked.has(u.id) && !following.has(u.id))
      .slice(0, 12)
      .map((u) => toPublicUser(u));

    res.json({ posts: enriched, recommendedUsers: recommended });
  } catch (err) {
    console.error('Explore error:', err);
    res.status(500).json({ error: 'No se pudo cargar Explorar.' });
  }
});

socialRouter.get('/posts/drafts/mine', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rawDrafts = await db
      .select()
      .from(posts)
      .where(and(eq(posts.authorId, me.id), eq(posts.status, 'draft')))
      .orderBy(desc(posts.updatedAt))
      .limit(50);
    const enriched = await enrichPosts(rawDrafts, me.id);
    res.json({ drafts: enriched });
  } catch (err) {
    console.error('Drafts error:', err);
    res.status(500).json({ error: 'No se pudieron cargar tus borradores.' });
  }
});

socialRouter.get('/posts/hashtags/suggestions', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const q = String(req.query.q || '').trim().replace(/^#/, '').toLowerCase();
    const recentPosts = await db
      .select({ hashtags: posts.hashtags })
      .from(posts)
      .where(and(eq(posts.status, 'published'), eq(posts.visibility, 'everyone')))
      .orderBy(desc(posts.createdAt))
      .limit(200);

    const counts = new Map<string, number>();
    for (const row of recentPosts) {
      if (!Array.isArray(row.hashtags)) continue;
      for (const rawTag of row.hashtags) {
        const tag = String(rawTag || '').trim().toLowerCase();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }

    const defaults = ['clouw', 'fotografia', 'musica', 'arte', 'vida', 'aesthetic', 'noche', 'ciudad', 'cafe'];
    for (const d of defaults) {
      if (!counts.has(d)) counts.set(d, 0);
    }

    const filtered = [...counts.entries()]
      .filter(([tag]) => (!q ? true : tag.includes(q)))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 12)
      .map(([tag, count]) => ({ tag, count }));

    res.json({ hashtags: filtered });
  } catch (err) {
    console.error('Hashtag suggestions error:', err);
    res.status(500).json({ error: 'No se pudieron cargar sugerencias de hashtags.' });
  }
});

socialRouter.get('/posts/hashtag/:tag', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const cleanTag = String(req.params.tag || '').trim().replace(/^#/, '').toLowerCase();
    if (!cleanTag) return res.json({ tag: cleanTag, posts: [] });

    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const closeFriendAuthorIds = await getAuthorsWhoAddedViewerToCloseFriends(me.id);

    const candidatePosts = await db
      .select()
      .from(posts)
      .where(eq(posts.status, 'published'))
      .orderBy(desc(posts.createdAt))
      .limit(200);

    const matching = candidatePosts.filter((p) => {
      if (blocked.has(p.authorId)) return false;
      const tags = Array.isArray(p.hashtags) ? p.hashtags.map((t) => String(t).toLowerCase()) : [];
      if (tags.includes(cleanTag)) return true;
      return p.caption.toLowerCase().includes(`#${cleanTag}`);
    });

    const authorIds = [...new Set(matching.map((p) => p.authorId))];
    const authorRows = authorIds.length ? await db.select().from(users).where(inArray(users.id, authorIds)) : [];
    const authorMap = new Map(authorRows.map((u) => [u.id, u]));

    const visible: (typeof posts.$inferSelect)[] = [];
    for (const p of matching) {
      const authorRow = authorMap.get(p.authorId);
      if (!authorRow) continue;
      if (
        (await canViewUserContent(me.id, me.role, authorRow)) &&
        (await canViewPostByVisibility({
          viewer: me,
          post: p,
          followingIds: following,
          closeFriendAuthorIds,
          logModeration: false,
        }))
      ) {
        visible.push(p);
      }
    }

    const enriched = await enrichPosts(visible.slice(0, 60), me.id);
    res.json({ tag: cleanTag, posts: enriched });
  } catch (err) {
    console.error('Hashtag feed error:', err);
    res.status(500).json({ error: 'No se pudo cargar el hashtag.' });
  }
});

socialRouter.get('/posts/saved', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const saved = await db
      .select({ postId: savedPosts.postId })
      .from(savedPosts)
      .where(eq(savedPosts.userId, me.id))
      .orderBy(desc(savedPosts.createdAt));

    if (saved.length === 0) return res.json({ posts: [] });
    const ids = saved.map((s) => s.postId);
    const raw = await db
      .select()
      .from(posts)
      .where(and(eq(posts.status, 'published'), inArray(posts.id, ids)))
      .orderBy(desc(posts.createdAt));

    const following = await getFollowingIds(me.id);
    const closeFriendAuthorIds = await getAuthorsWhoAddedViewerToCloseFriends(me.id);
    const blocked = await getBlockedIdsForUser(me.id);
    const visible: (typeof posts.$inferSelect)[] = [];
    for (const p of raw) {
      if (blocked.has(p.authorId)) continue;
      if (
        await canViewPostByVisibility({
          viewer: me,
          post: p,
          followingIds: following,
          closeFriendAuthorIds,
          logModeration: false,
        })
      ) {
        visible.push(p);
      }
    }

    const enriched = await enrichPosts(visible, me.id);
    res.json({ posts: enriched });
  } catch (err) {
    console.error('Saved posts error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los guardados.' });
  }
});

socialRouter.post('/posts', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      mediaUrl,
      mediaType,
      mediaItems,
      photoTags,
      caption,
      location,
      hashtags,
      mentions,
      visibility,
      allowComments,
      allowReposts,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
      status,
    } = req.body || {};

    const cleanMedia = parseMediaItemsInput(mediaItems, mediaUrl, mediaType);
    if (!cleanMedia) {
      return res.status(400).json({ error: 'Debes proporcionar al menos una imagen o video válido.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de música inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada musical inválida.' });
    }

    const cleanCaption = String(caption || '').trim().slice(0, 4000);
    const cleanLocation = String(location || '').trim().slice(0, 80);
    const cleanVisibility = ['everyone', 'followers', 'close_friends'].includes(String(visibility))
      ? String(visibility)
      : 'everyone';
    const cleanStatus = status === 'draft' ? 'draft' : 'published';
    const parsed = extractHashtagsAndMentions(cleanCaption, hashtags, mentions);
    const cleanPhotoTags = parsePhotoTagsInput(photoTags, cleanMedia.length);
    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [created] = await db
      .insert(posts)
      .values({
        authorId: me.id,
        mediaUrl: cleanMedia[0].url,
        mediaType: cleanMedia[0].mediaType,
        mediaItems: cleanMedia,
        photoTags: cleanPhotoTags,
        caption: cleanCaption,
        location: cleanLocation,
        hashtags: parsed.hashtags,
        mentions: parsed.mentions,
        visibility: cleanVisibility,
        allowComments: allowComments !== false,
        allowReposts: allowReposts !== false,
        musicTitle: musicTitle ? String(musicTitle).trim().slice(0, 120) : null,
        musicArtist: musicArtist ? String(musicArtist).trim().slice(0, 120) : null,
        musicPreviewUrl: musicPreviewUrl ? String(musicPreviewUrl).trim() : null,
        musicCoverUrl: musicCoverUrl ? String(musicCoverUrl).trim() : null,
        musicStartSec: startSec,
        musicDurationSec: durSec,
        status: cleanStatus,
      })
      .returning();

    if (cleanStatus === 'published') {
      await notifyMentionedAndTaggedUsers({
        actor: me,
        postId: created.id,
        mentions: parsed.mentions,
        photoTags: cleanPhotoTags,
      });
    }

    const [enriched] = await enrichPosts([created], me.id);
    res.status(201).json({ post: enriched });
  } catch (err) {
    console.error('Create post error:', err);
    res.status(500).json({ error: 'No se pudo publicar.' });
  }
});

socialRouter.patch('/posts/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Publicación no encontrada.' });
    if (existing.authorId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'No tienes permiso para editar esta publicación.' });
    }

    const {
      caption,
      mediaUrl,
      mediaType,
      mediaItems,
      photoTags,
      location,
      hashtags,
      mentions,
      visibility,
      allowComments,
      allowReposts,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
      status,
    } = req.body || {};

    const updates: Partial<typeof posts.$inferInsert> = {
      updatedAt: new Date(),
    };

    const nextCaption = caption !== undefined ? String(caption).trim().slice(0, 4000) : existing.caption;
    if (caption !== undefined) {
      updates.caption = nextCaption;
    }

    let mediaCount = Array.isArray(existing.mediaItems) && existing.mediaItems.length > 0 ? existing.mediaItems.length : 1;
    if (mediaItems !== undefined || mediaUrl !== undefined) {
      const cleanMedia = parseMediaItemsInput(mediaItems, mediaUrl, mediaType);
      if (!cleanMedia) {
        return res.status(400).json({ error: 'Imagen o video inválido.' });
      }
      updates.mediaUrl = cleanMedia[0].url;
      updates.mediaType = cleanMedia[0].mediaType;
      updates.mediaItems = cleanMedia;
      mediaCount = cleanMedia.length;
    }

    if (photoTags !== undefined) {
      updates.photoTags = parsePhotoTagsInput(photoTags, mediaCount);
    }
    if (location !== undefined) {
      updates.location = String(location || '').trim().slice(0, 80);
    }
    if (caption !== undefined || hashtags !== undefined || mentions !== undefined) {
      const parsed = extractHashtagsAndMentions(nextCaption, hashtags, mentions);
      updates.hashtags = parsed.hashtags;
      updates.mentions = parsed.mentions;
    }
    if (visibility !== undefined && ['everyone', 'followers', 'close_friends'].includes(String(visibility))) {
      updates.visibility = String(visibility);
    }
    if (typeof allowComments === 'boolean') updates.allowComments = allowComments;
    if (typeof allowReposts === 'boolean') updates.allowReposts = allowReposts;
    if (status !== undefined && ['published', 'draft'].includes(String(status))) {
      updates.status = String(status);
      if (existing.status === 'draft' && status === 'published') {
        updates.createdAt = new Date();
      }
    }

    if (musicPreviewUrl !== undefined) {
      if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
        return res.status(400).json({ error: 'URL de música inválida.' });
      }
      updates.musicPreviewUrl = musicPreviewUrl ? String(musicPreviewUrl).trim() : null;
    }
    if (musicCoverUrl !== undefined) {
      if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
        return res.status(400).json({ error: 'URL de portada musical inválida.' });
      }
      updates.musicCoverUrl = musicCoverUrl ? String(musicCoverUrl).trim() : null;
    }
    if (musicTitle !== undefined) updates.musicTitle = musicTitle ? String(musicTitle).trim().slice(0, 120) : null;
    if (musicArtist !== undefined) updates.musicArtist = musicArtist ? String(musicArtist).trim().slice(0, 120) : null;
    if (musicStartSec !== undefined) {
      updates.musicStartSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    }
    if (musicDurationSec !== undefined) {
      updates.musicDurationSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;
    }

    const [updated] = await db
      .update(posts)
      .set(updates)
      .where(eq(posts.id, postId))
      .returning();

    if (updated.status === 'published') {
      const wasDraft = existing.status === 'draft';
      const oldMentions = wasDraft ? new Set<string>() : new Set([...(existing.mentions || []), ...(existing.photoTags || []).map((t) => t.username)]);
      await notifyMentionedAndTaggedUsers({
        actor: me,
        postId: updated.id,
        mentions: updated.mentions || [],
        photoTags: updated.photoTags || [],
        alreadyNotifiedUsernames: oldMentions,
      });
    }

    const [enriched] = await enrichPosts([updated], me.id);
    res.json({ post: enriched });
  } catch (err) {
    console.error('Edit post error:', err);
    res.status(500).json({ error: 'No se pudo editar la publicación.' });
  }
});

socialRouter.delete('/posts/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Publicación no encontrada.' });
    if (existing.authorId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'No tienes permiso para eliminar esta publicación.' });
    }
    await db.delete(posts).where(eq(posts.id, postId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete post error:', err);
    res.status(500).json({ error: 'No se pudo eliminar la publicación.' });
  }
});

socialRouter.post('/posts/:id/repost', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post || post.status !== 'published') {
      return res.status(404).json({ error: 'Publicación no encontrada.' });
    }

    const [existingRepost] = await db
      .select()
      .from(reposts)
      .where(and(eq(reposts.postId, postId), eq(reposts.userId, me.id)))
      .limit(1);

    let reposted = false;
    if (existingRepost) {
      await db.delete(reposts).where(eq(reposts.id, existingRepost.id));
      reposted = false;
    } else {
      if (post.allowReposts === false || post.visibility === 'close_friends') {
        return res.status(403).json({ error: 'Esta publicación no permite reposts.' });
      }
      await db.insert(reposts).values({ postId, userId: me.id }).onConflictDoNothing();
      reposted = true;
      await createNotification({
        recipientId: post.authorId,
        actorId: me.id,
        type: 'repost',
        entityType: 'post',
        entityId: post.id,
        message: `@${me.username} reposteó tu publicación.`,
      });
    }

    await recalculatePostCounts(postId);
    const [updated] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    res.json({ reposted, repostsCount: updated?.repostsCount ?? 0 });
  } catch (err) {
    console.error('Repost error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el repost.' });
  }
});

socialRouter.delete('/posts/:id/repost', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    await db.delete(reposts).where(and(eq(reposts.postId, postId), eq(reposts.userId, me.id)));
    await recalculatePostCounts(postId);
    const [updated] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    res.json({ reposted: false, repostsCount: updated?.repostsCount ?? 0 });
  } catch (err) {
    console.error('Delete repost error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el repost.' });
  }
});

socialRouter.post('/posts/:id/like', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });

    const [existingLike] = await db
      .select()
      .from(postLikes)
      .where(and(eq(postLikes.postId, postId), eq(postLikes.userId, me.id)))
      .limit(1);

    let liked = false;
    if (existingLike) {
      await db.delete(postLikes).where(eq(postLikes.id, existingLike.id));
      liked = false;
    } else {
      await db.insert(postLikes).values({ postId, userId: me.id }).onConflictDoNothing();
      liked = true;
      await createNotification({
        recipientId: post.authorId,
        actorId: me.id,
        type: 'like',
        entityType: 'post',
        entityId: post.id,
        message: `@${me.username} dio me gusta a tu publicación.`,
      });
    }

    await recalculatePostCounts(postId);
    const [updated] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    res.json({ liked, likesCount: updated?.likesCount ?? 0 });
  } catch (err) {
    console.error('Like error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el me gusta.' });
  }
});

socialRouter.post('/posts/:id/save', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const [existingSave] = await db
      .select()
      .from(savedPosts)
      .where(and(eq(savedPosts.postId, postId), eq(savedPosts.userId, me.id)))
      .limit(1);

    let saved = false;
    if (existingSave) {
      await db.delete(savedPosts).where(eq(savedPosts.id, existingSave.id));
      saved = false;
    } else {
      await db.insert(savedPosts).values({ postId, userId: me.id }).onConflictDoNothing();
      saved = true;
    }
    res.json({ saved });
  } catch (err) {
    console.error('Save post error:', err);
    res.status(500).json({ error: 'No se pudo guardar la publicación.' });
  }
});

socialRouter.get('/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const blocked = await getBlockedIdsForUser(me.id);
    const rows = await db
      .select()
      .from(comments)
      .where(eq(comments.postId, postId))
      .orderBy(asc(comments.createdAt));

    const visible = rows.filter((c) => !blocked.has(c.authorId));
    if (visible.length === 0) return res.json({ comments: [] });

    const authorIds = [...new Set(visible.map((c) => c.authorId))];
    const authorRows = await db.select().from(users).where(inArray(users.id, authorIds));
    const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));

    res.json({
      comments: visible.map((c) => ({
        ...c,
        author: authorMap.get(c.authorId) || null,
      })),
    });
  } catch (err) {
    console.error('Comments list error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los comentarios.' });
  }
});

socialRouter.post('/posts/:id/comments', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.id);
    const { content, parentCommentId } = req.body || {};
    const clean = String(content || '').trim().slice(0, 1000);
    if (!clean) return res.status(400).json({ error: 'Escribe un comentario.' });

    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });
    if (post.allowComments === false) {
      return res.status(403).json({ error: 'Los comentarios están desactivados en esta publicación.' });
    }

    let validParentId: number | null = null;
    let parentAuthorId: number | null = null;
    if (parentCommentId) {
      const [parent] = await db
        .select()
        .from(comments)
        .where(and(eq(comments.id, Number(parentCommentId)), eq(comments.postId, postId)))
        .limit(1);
      if (!parent) {
        return res.status(400).json({ error: 'El comentario al que respondes no pertenece a esta publicación.' });
      }
      validParentId = parent.id;
      parentAuthorId = parent.authorId;
    }

    const [created] = await db
      .insert(comments)
      .values({
        postId,
        authorId: me.id,
        parentCommentId: validParentId,
        content: clean,
      })
      .returning();

    await recalculatePostCounts(postId);

    if (parentAuthorId) {
      await createNotification({
        recipientId: parentAuthorId,
        actorId: me.id,
        type: 'reply',
        entityType: 'post',
        entityId: postId,
        message: `@${me.username} respondió a tu comentario: "${clean.slice(0, 60)}"`,
      });
    }

    await createNotification({
      recipientId: post.authorId,
      actorId: me.id,
      type: 'comment',
      entityType: 'post',
      entityId: postId,
      message: `@${me.username} comentó tu publicación: "${clean.slice(0, 60)}"`,
    });

    res.status(201).json({
      comment: {
        ...created,
        author: toPublicUser(me),
      },
    });
  } catch (err) {
    console.error('Comment post error:', err);
    res.status(500).json({ error: 'No se pudo enviar el comentario.' });
  }
});

socialRouter.delete('/comments/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const commentId = Number(req.params.id);
    const [existing] = await db.select().from(comments).where(eq(comments.id, commentId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Comentario no encontrado.' });
    if (existing.authorId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'No puedes eliminar este comentario.' });
    }
    await db.delete(comments).where(eq(comments.id, commentId));
    await recalculatePostCounts(existing.postId);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete comment error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el comentario.' });
  }
});

// --- Stories & Highlights ---
socialRouter.get('/stories', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const isAdmin = me.role === 'owner' || me.role === 'admin';
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const closeFriendAuthorIds = await getAuthorsWhoAddedViewerToCloseFriends(me.id);
    const officialUsers = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    const allowedIds = new Set<number>([me.id, ...following, ...closeFriendAuthorIds, ...officialUsers.map((o) => o.id)]);
    for (const b of blocked) allowedIds.delete(b);

    const activeStoriesRaw = await db
      .select()
      .from(stories)
      .where(and(gt(stories.expiresAt, new Date()), inArray(stories.authorId, [...allowedIds])))
      .orderBy(asc(stories.createdAt));

    const activeStories = activeStoriesRaw.filter((s) => {
      if (s.visibility !== 'close_friends') return true;
      if (s.authorId === me.id) return true;
      if (closeFriendAuthorIds.has(s.authorId)) return true;
      return isAdmin;
    });

    if (activeStories.length === 0) return res.json({ storyGroups: [] });

    const storyIds = activeStories.map((s) => s.id);
    const authorIds = [...new Set(activeStories.map((s) => s.authorId))];

    const [authorRows, myViews, allViewCounts, myLikes] = await Promise.all([
      db.select().from(users).where(inArray(users.id, authorIds)),
      db
        .select({ storyId: storyViews.storyId })
        .from(storyViews)
        .where(and(eq(storyViews.viewerId, me.id), inArray(storyViews.storyId, storyIds))),
      db
        .select({
          storyId: storyViews.storyId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(storyViews)
        .where(inArray(storyViews.storyId, storyIds))
        .groupBy(storyViews.storyId),
      db
        .select({ storyId: storyLikes.storyId })
        .from(storyLikes)
        .where(and(eq(storyLikes.userId, me.id), inArray(storyLikes.storyId, storyIds))),
    ]);

    const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));
    const viewedSet = new Set(myViews.map((v) => v.storyId));
    const likedSet = new Set(myLikes.map((l) => l.storyId));
    const countMap = new Map(allViewCounts.map((v) => [v.storyId, v.count]));

    const grouped = new Map<
      number,
      {
        author: any;
        stories: any[];
        hasUnviewed: boolean;
        hasCloseFriends: boolean;
        hasCloseFriendsUnviewed: boolean;
      }
    >();
    for (const s of activeStories) {
      const author = authorMap.get(s.authorId);
      if (!author) continue;
      if (!grouped.has(s.authorId)) {
        grouped.set(s.authorId, {
          author,
          stories: [],
          hasUnviewed: false,
          hasCloseFriends: false,
          hasCloseFriendsUnviewed: false,
        });
      }
      const g = grouped.get(s.authorId)!;
      const viewed = viewedSet.has(s.id);
      const isCf = s.visibility === 'close_friends';
      if (!viewed) g.hasUnviewed = true;
      if (isCf) {
        g.hasCloseFriends = true;
        if (!viewed) g.hasCloseFriendsUnviewed = true;
      }
      g.stories.push({
        ...s,
        visibility: s.visibility || 'followers',
        musicStartSec: s.musicStartSec ?? 0,
        musicDurationSec: s.musicDurationSec ?? 15,
        viewed,
        isLiked: likedSet.has(s.id),
        viewsCount: countMap.get(s.id) || 0,
      });
    }

    const groups = [...grouped.values()].sort((a, b) => {
      if (a.author.id === me.id) return -1;
      if (b.author.id === me.id) return 1;
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return 0;
    });

    res.json({ storyGroups: groups });
  } catch (err) {
    console.error('Get stories error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las historias.' });
  }
});

socialRouter.get('/stories/archive', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rows = await db
      .select()
      .from(stories)
      .where(eq(stories.authorId, me.id))
      .orderBy(desc(stories.createdAt))
      .limit(60);
    res.json({ stories: rows });
  } catch (err) {
    console.error('Story archive error:', err);
    res.status(500).json({ error: 'Error al cargar el archivo de historias.' });
  }
});

socialRouter.post('/stories', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      mediaUrl,
      mediaType,
      caption,
      hours,
      location,
      hashtags,
      mentions,
      visibility,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
      bgStyle,
    } = req.body || {};

    if (!mediaUrl || !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Selecciona una foto o video válido para tu historia.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de música inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada musical inválida.' });
    }

    const cleanMentions: string[] = Array.isArray(mentions)
      ? [...new Set(mentions.map((m) => String(m).trim().toLowerCase().replace(/^@/, '')).filter((m) => /^[a-z0-9_]{3,24}$/.test(m)))].slice(0, 10)
      : [];

    const cleanVisibility = visibility === 'close_friends' ? 'close_friends' : 'followers';
    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;
    const ttlHours = [6, 12, 24, 48].includes(Number(hours)) ? Number(hours) : 24;

    const [created] = await db
      .insert(stories)
      .values({
        authorId: me.id,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: String(caption || '').trim().slice(0, 300),
        location: String(location || '').trim().slice(0, 80),
        hashtags: String(hashtags || '').trim().slice(0, 140),
        mentions: cleanMentions,
        visibility: cleanVisibility,
        musicTitle: musicTitle ? String(musicTitle).trim().slice(0, 120) : null,
        musicArtist: musicArtist ? String(musicArtist).trim().slice(0, 120) : null,
        musicPreviewUrl: musicPreviewUrl ? String(musicPreviewUrl).trim() : null,
        musicCoverUrl: musicCoverUrl ? String(musicCoverUrl).trim() : null,
        musicStartSec: startSec,
        musicDurationSec: durSec,
        bgStyle: String(bgStyle || '').trim().slice(0, 40),
        expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
      })
      .returning();

    if (cleanMentions.length > 0) {
      const mentionedUsers = await db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(inArray(users.username, cleanMentions));
      for (const mu of mentionedUsers) {
        if (mu.id !== me.id) {
          await createNotification({
            recipientId: mu.id,
            actorId: me.id,
            type: 'story_reply',
            entityType: 'story',
            entityId: created.id,
            message: `@${me.username} te mencionó en su historia.`,
          });
        }
      }
    }

    res.status(201).json({ story: created });
  } catch (err) {
    console.error('Create story error:', err);
    res.status(500).json({ error: 'No se pudo subir la historia.' });
  }
});

socialRouter.post('/stories/:id/view', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (story && story.visibility === 'close_friends' && story.authorId !== me.id) {
      const cf = await isCloseFriendOf(story.authorId, me.id);
      if (!cf && (me.role === 'owner' || me.role === 'admin')) {
        await logModerationCloseFriendsAccess(me, 'story', story.id, story.authorId);
      } else if (!cf) {
        return res.status(403).json({ error: 'Historia exclusiva de Mejores Amigos.' });
      }
    }
    await db.insert(storyViews).values({ storyId, viewerId: me.id }).onConflictDoNothing();
    res.json({ ok: true });
  } catch (err) {
    console.error('Story view error:', err);
    res.status(500).json({ error: 'Error al registrar vista.' });
  }
});

socialRouter.get('/stories/:id/viewers', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    if (story.authorId !== me.id) {
      return res.status(403).json({ error: 'Solo el autor puede ver las visualizaciones.' });
    }
    const views = await db
      .select()
      .from(storyViews)
      .where(eq(storyViews.storyId, storyId))
      .orderBy(desc(storyViews.viewedAt));
    if (views.length === 0) return res.json({ viewers: [] });
    const viewerUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, views.map((v) => v.viewerId)));
    const userMap = new Map(viewerUsers.map((u) => [u.id, toPublicUser(u)]));
    res.json({
      viewers: views.map((v) => ({
        viewedAt: v.viewedAt,
        user: userMap.get(v.viewerId) || null,
      })),
    });
  } catch (err) {
    console.error('Story viewers error:', err);
    res.status(500).json({ error: 'Error al cargar vistas.' });
  }
});

socialRouter.post('/stories/:id/like', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });

    const [existingLike] = await db
      .select()
      .from(storyLikes)
      .where(and(eq(storyLikes.storyId, storyId), eq(storyLikes.userId, me.id)))
      .limit(1);

    let liked = false;
    if (existingLike) {
      await db.delete(storyLikes).where(eq(storyLikes.id, existingLike.id));
      liked = false;
    } else {
      await db.insert(storyLikes).values({ storyId, userId: me.id }).onConflictDoNothing();
      liked = true;
      if (story.authorId !== me.id) {
        await createNotification({
          recipientId: story.authorId,
          actorId: me.id,
          type: 'like',
          entityType: 'story',
          entityId: story.id,
          message: `@${me.username} dio me gusta a tu historia.`,
        });
      }
    }

    await db.execute(sql`
      UPDATE stories
      SET likes_count = (SELECT COUNT(*)::int FROM story_likes WHERE story_id = ${storyId})
      WHERE id = ${storyId}
    `);
    const [updated] = await db.select({ likesCount: stories.likesCount }).from(stories).where(eq(stories.id, storyId)).limit(1);
    res.json({ liked, likesCount: updated?.likesCount ?? 0 });
  } catch (err) {
    console.error('Story like error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el me gusta de la historia.' });
  }
});

socialRouter.get('/stories/:id/likes', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    const [author] = await db.select().from(users).where(eq(users.id, story.authorId)).limit(1);
    if (!author || !(await canViewUserContent(me.id, me.role, author))) {
      return res.status(403).json({ error: 'Sin permiso para ver los me gusta.' });
    }

    const likes = await db
      .select()
      .from(storyLikes)
      .where(eq(storyLikes.storyId, storyId))
      .orderBy(desc(storyLikes.createdAt));

    if (likes.length === 0) return res.json({ likes: [] });
    const likerUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, likes.map((l) => l.userId)));
    const userMap = new Map(likerUsers.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      likes: likes.map((l) => ({
        createdAt: l.createdAt,
        user: userMap.get(l.userId) || null,
      })),
    });
  } catch (err) {
    console.error('Story likes error:', err);
    res.status(500).json({ error: 'Error al cargar los me gusta.' });
  }
});

socialRouter.post('/stories/:id/react', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const emoji = String(req.body?.emoji || '').trim().slice(0, 12);
    if (!emoji) return res.status(400).json({ error: 'Selecciona una reacción.' });

    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    if (story.authorId === me.id) return res.status(400).json({ error: 'No puedes reaccionar a tu propia historia.' });

    const a = Math.min(me.id, story.authorId);
    const b = Math.max(me.id, story.authorId);
    let [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userAId, a), eq(conversations.userBId, b)))
      .limit(1);
    if (!conv) {
      [conv] = await db.insert(conversations).values({ userAId: a, userBId: b }).returning();
    }

    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        senderId: me.id,
        content: `Reaccionó ${emoji} a tu historia`,
        mediaType: 'text',
        storyReplyId: story.id,
      })
      .returning();

    await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conv.id));

    sendToUser(story.authorId, 'message:new', {
      conversationId: conv.id,
      message: { ...msg, sender: toPublicUser(me) },
    });

    await createNotification({
      recipientId: story.authorId,
      actorId: me.id,
      type: 'story_reply',
      entityType: 'conversation',
      entityId: conv.id,
      message: `@${me.username} reaccionó ${emoji} a tu historia.`,
    });

    res.status(201).json({ ok: true, conversationId: conv.id });
  } catch (err) {
    console.error('Story react error:', err);
    res.status(500).json({ error: 'No se pudo enviar la reacción.' });
  }
});

socialRouter.post('/stories/:id/share', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const targetUserId = Number(req.body?.targetUserId);
    if (!targetUserId || targetUserId === me.id) {
      return res.status(400).json({ error: 'Destinatario inválido.' });
    }

    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    if (story.visibility === 'close_friends') {
      return res.status(403).json({ error: 'Las historias de Mejores Amigos son privadas y no se pueden reenviar.' });
    }

    const [storyAuthor] = await db.select().from(users).where(eq(users.id, story.authorId)).limit(1);
    if (!storyAuthor || !(await canViewUserContent(me.id, me.role, storyAuthor))) {
      return res.status(403).json({ error: 'No se puede compartir esta historia.' });
    }

    const blocked = await getBlockedIdsForUser(me.id);
    if (blocked.has(targetUserId)) {
      return res.status(403).json({ error: 'No puedes compartir historias con este usuario.' });
    }

    const [targetUser] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!targetUser) return res.status(404).json({ error: 'Usuario destinatario no encontrado.' });

    const a = Math.min(me.id, targetUserId);
    const b = Math.max(me.id, targetUserId);
    let [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userAId, a), eq(conversations.userBId, b)))
      .limit(1);
    if (!conv) {
      [conv] = await db.insert(conversations).values({ userAId: a, userBId: b }).returning();
    }

    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        senderId: me.id,
        content: `Compartió una historia de @${storyAuthor.username}${story.caption ? `: "${story.caption.slice(0, 80)}"` : ''}`,
        mediaUrl: story.mediaType === 'image' ? story.mediaUrl : null,
        mediaType: story.mediaType === 'image' ? 'image' : 'text',
        storyReplyId: story.id,
      })
      .returning();

    await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conv.id));

    sendToUser(targetUserId, 'message:new', {
      conversationId: conv.id,
      message: msg,
      sender: toPublicUser(me),
    });

    await createNotification({
      recipientId: targetUserId,
      actorId: me.id,
      type: 'message',
      entityType: 'conversation',
      entityId: conv.id,
      message: `@${me.username} te compartió una historia de @${storyAuthor.username}.`,
    });

    res.status(201).json({ ok: true, conversationId: conv.id });
  } catch (err) {
    console.error('Share story error:', err);
    res.status(500).json({ error: 'No se pudo compartir la historia.' });
  }
});

socialRouter.post('/stories/:id/reply', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const content = String(req.body?.content || '').trim().slice(0, 1000);
    if (!content) return res.status(400).json({ error: 'Escribe una respuesta.' });

    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    if (story.authorId === me.id) return res.status(400).json({ error: 'No puedes responder a tu propia historia.' });

    const a = Math.min(me.id, story.authorId);
    const b = Math.max(me.id, story.authorId);
    let [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userAId, a), eq(conversations.userBId, b)))
      .limit(1);
    if (!conv) {
      [conv] = await db.insert(conversations).values({ userAId: a, userBId: b }).returning();
    }

    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        senderId: me.id,
        content: `Respondió a tu historia: ${content}`,
        mediaType: 'text',
        storyReplyId: story.id,
      })
      .returning();

    await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conv.id));

    sendToUser(story.authorId, 'message:new', {
      conversationId: conv.id,
      message: { ...msg, sender: toPublicUser(me) },
    });

    await createNotification({
      recipientId: story.authorId,
      actorId: me.id,
      type: 'story_reply',
      entityType: 'conversation',
      entityId: conv.id,
      message: `@${me.username} respondió a tu historia: "${content.slice(0, 60)}"`,
    });

    res.status(201).json({ ok: true, conversationId: conv.id });
  } catch (err) {
    console.error('Story reply error:', err);
    res.status(500).json({ error: 'No se pudo responder a la historia.' });
  }
});

socialRouter.delete('/stories/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.id);
    const [story] = await db.select().from(stories).where(eq(stories.id, storyId)).limit(1);
    if (!story) return res.status(404).json({ error: 'Historia no encontrada.' });
    if (story.authorId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'Sin permiso para eliminar esta historia.' });
    }
    await db.delete(stories).where(eq(stories.id, storyId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete story error:', err);
    res.status(500).json({ error: 'Error al eliminar la historia.' });
  }
});

// --- Highlights ---
socialRouter.get('/users/:username/highlights', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const isAdmin = me.role === 'owner' || me.role === 'admin';
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.username, String(req.params.username).toLowerCase()))
      .limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const allowed = await canViewUserContent(me.id, me.role, target);
    if (!allowed) return res.json({ highlights: [] });

    const hlRows = await db
      .select()
      .from(highlights)
      .where(eq(highlights.userId, target.id))
      .orderBy(desc(highlights.createdAt));

    if (hlRows.length === 0) return res.json({ highlights: [] });

    const isCf = target.id === me.id ? true : await isCloseFriendOf(target.id, me.id);
    const visibleHlRows = [];
    for (const h of hlRows) {
      const vis = h.visibility || 'public';
      if (target.id === me.id || vis === 'public') {
        visibleHlRows.push(h);
      } else if (vis === 'close_friends') {
        if (isCf) {
          visibleHlRows.push(h);
        } else if (isAdmin) {
          await logModerationCloseFriendsAccess(me, 'highlight', h.id, target.id);
          visibleHlRows.push(h);
        }
      } else if (vis === 'custom') {
        const list = Array.isArray(h.allowedUserIds) ? h.allowedUserIds : [];
        if (list.includes(me.id)) {
          visibleHlRows.push(h);
        } else if (isAdmin) {
          await logModerationCloseFriendsAccess(me, 'highlight', h.id, target.id);
          visibleHlRows.push(h);
        }
      }
    }

    if (visibleHlRows.length === 0) return res.json({ highlights: [] });

    const hlIds = visibleHlRows.map((h) => h.id);
    const items = await db
      .select()
      .from(highlightItems)
      .where(inArray(highlightItems.highlightId, hlIds))
      .orderBy(asc(highlightItems.sortOrder));

    const storyIds = [...new Set(items.map((i) => i.storyId))];
    const storyRows = storyIds.length ? await db.select().from(stories).where(inArray(stories.id, storyIds)) : [];
    const storyMap = new Map(storyRows.map((s) => [s.id, s]));

    res.json({
      highlights: visibleHlRows.map((h) => ({
        ...h,
        visibility: h.visibility || 'public',
        allowedUserIds: Array.isArray(h.allowedUserIds) ? h.allowedUserIds : [],
        musicStartSec: h.musicStartSec ?? 0,
        musicDurationSec: h.musicDurationSec ?? 15,
        stories: items
          .filter((i) => i.highlightId === h.id)
          .map((i) => storyMap.get(i.storyId))
          .filter((s): s is typeof stories.$inferSelect => {
            if (!s) return false;
            if (s.visibility === 'close_friends' && target.id !== me.id && !isCf && !isAdmin) {
              return false;
            }
            return true;
          }),
      })),
    });
  } catch (err) {
    console.error('Highlights error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los destacados.' });
  }
});

socialRouter.post('/highlights', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      title,
      coverUrl,
      storyIds,
      visibility,
      allowedUserIds,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
    } = req.body || {};
    const cleanTitle = String(title || '').trim().slice(0, 40);
    if (!cleanTitle) return res.status(400).json({ error: 'El destacado necesita un nombre.' });
    if (!coverUrl || !validateSafeMediaUrl(String(coverUrl))) {
      return res.status(400).json({ error: 'Selecciona una imagen de portada válida.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de audio inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada musical inválida.' });
    }

    const cleanVisibility = ['public', 'close_friends', 'custom'].includes(String(visibility))
      ? String(visibility)
      : 'public';
    const cleanAllowedIds = Array.isArray(allowedUserIds)
      ? [...new Set(allowedUserIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200)
      : [];
    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [created] = await db
      .insert(highlights)
      .values({
        userId: me.id,
        title: cleanTitle,
        coverUrl: String(coverUrl).trim(),
        visibility: cleanVisibility,
        allowedUserIds: cleanAllowedIds,
        musicTitle: musicTitle ? String(musicTitle).trim().slice(0, 120) : null,
        musicArtist: musicArtist ? String(musicArtist).trim().slice(0, 120) : null,
        musicPreviewUrl: musicPreviewUrl ? String(musicPreviewUrl).trim() : null,
        musicCoverUrl: musicCoverUrl ? String(musicCoverUrl).trim() : null,
        musicStartSec: startSec,
        musicDurationSec: durSec,
      })
      .returning();

    const rawIds: number[] = Array.isArray(storyIds) ? storyIds.map(Number).filter((n) => !Number.isNaN(n)) : [];
    const ownedRows = rawIds.length
      ? await db
          .select({ id: stories.id })
          .from(stories)
          .where(and(eq(stories.authorId, me.id), inArray(stories.id, rawIds)))
      : [];
    const ownedSet = new Set(ownedRows.map((s) => s.id));
    const ids = rawIds.filter((id) => ownedSet.has(id));

    for (let idx = 0; idx < ids.length; idx++) {
      await db
        .insert(highlightItems)
        .values({ highlightId: created.id, storyId: ids[idx], sortOrder: idx })
        .onConflictDoNothing();
    }

    res.status(201).json({ highlight: created });
  } catch (err) {
    console.error('Create highlight error:', err);
    res.status(500).json({ error: 'No se pudo crear el destacado.' });
  }
});

socialRouter.patch('/highlights/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const hlId = Number(req.params.id);
    const [existing] = await db.select().from(highlights).where(eq(highlights.id, hlId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Destacado no encontrado.' });
    if (existing.userId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'Sin permiso.' });
    }

    const {
      title,
      coverUrl,
      storyIds,
      visibility,
      allowedUserIds,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
    } = req.body || {};
    const updates: Partial<typeof highlights.$inferInsert> = {};
    if (title !== undefined) updates.title = String(title).trim().slice(0, 40) || existing.title;
    if (coverUrl !== undefined && validateSafeMediaUrl(String(coverUrl))) {
      updates.coverUrl = String(coverUrl).trim();
    }
    if (visibility !== undefined && ['public', 'close_friends', 'custom'].includes(String(visibility))) {
      updates.visibility = String(visibility);
    }
    if (Array.isArray(allowedUserIds)) {
      updates.allowedUserIds = [...new Set(allowedUserIds.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200);
    }
    if (musicPreviewUrl !== undefined) {
      if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
        return res.status(400).json({ error: 'URL de audio inválida.' });
      }
      updates.musicPreviewUrl = musicPreviewUrl ? String(musicPreviewUrl).trim() : null;
    }
    if (musicCoverUrl !== undefined) {
      if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
        return res.status(400).json({ error: 'URL de portada musical inválida.' });
      }
      updates.musicCoverUrl = musicCoverUrl ? String(musicCoverUrl).trim() : null;
    }
    if (musicTitle !== undefined) updates.musicTitle = musicTitle ? String(musicTitle).trim().slice(0, 120) : null;
    if (musicArtist !== undefined) updates.musicArtist = musicArtist ? String(musicArtist).trim().slice(0, 120) : null;
    if (musicStartSec !== undefined) {
      updates.musicStartSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    }
    if (musicDurationSec !== undefined) {
      updates.musicDurationSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;
    }

    const [updated] = await db.update(highlights).set(updates).where(eq(highlights.id, hlId)).returning();

    if (Array.isArray(storyIds)) {
      await db.delete(highlightItems).where(eq(highlightItems.highlightId, hlId));
      const rawIds = storyIds.map(Number).filter((n) => !Number.isNaN(n));
      const ownedRows = rawIds.length
        ? await db
            .select({ id: stories.id })
            .from(stories)
            .where(and(eq(stories.authorId, existing.userId), inArray(stories.id, rawIds)))
        : [];
      const ownedSet = new Set(ownedRows.map((s) => s.id));
      const cleanIds = rawIds.filter((id) => ownedSet.has(id));
      for (let i = 0; i < cleanIds.length; i++) {
        await db
          .insert(highlightItems)
          .values({ highlightId: hlId, storyId: cleanIds[i], sortOrder: i })
          .onConflictDoNothing();
      }
    }

    res.json({ highlight: updated });
  } catch (err) {
    console.error('Update highlight error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el destacado.' });
  }
});

socialRouter.delete('/highlights/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const hlId = Number(req.params.id);
    const [existing] = await db.select().from(highlights).where(eq(highlights.id, hlId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Destacado no encontrado.' });
    if (existing.userId !== me.id && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(403).json({ error: 'Sin permiso.' });
    }
    await db.delete(highlights).where(eq(highlights.id, hlId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete highlight error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el destacado.' });
  }
});

// --- Users, Profiles, Follows, Blocks, Reports ---
socialRouter.get('/users/search', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const q = String(req.query.q || '').trim();
    const blocked = await getBlockedIdsForUser(me.id);
    const pattern = `%${q}%`;

    const rows = q
      ? await db
          .select()
          .from(users)
          .where(
            and(
              eq(users.accountStatus, 'active'),
              or(ilike(users.username, pattern), ilike(users.alias, pattern))
            )
          )
          .limit(30)
      : await db.select().from(users).where(eq(users.accountStatus, 'active')).orderBy(desc(users.isOfficial), desc(users.isVerified)).limit(25);

    res.json({
      users: rows.filter((u) => !blocked.has(u.id)).map((u) => toPublicUser(u)),
    });
  } catch (err) {
    console.error('User search error:', err);
    res.status(500).json({ error: 'Error al buscar usuarios.' });
  }
});

socialRouter.get('/users/me/blocked', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rows = await db.select().from(blocks).where(eq(blocks.blockerId, me.id));
    if (rows.length === 0) return res.json({ blockedUsers: [] });
    const blockedRows = await db
      .select()
      .from(users)
      .where(inArray(users.id, rows.map((r) => r.blockedId)));
    res.json({ blockedUsers: blockedRows.map((u) => toPublicUser(u)) });
  } catch (err) {
    console.error('Blocked list error:', err);
    res.status(500).json({ error: 'Error al cargar bloqueados.' });
  }
});

socialRouter.get('/follows/requests', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const reqs = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followingId, me.id), eq(follows.status, 'pending')))
      .orderBy(desc(follows.createdAt));

    if (reqs.length === 0) return res.json({ requests: [] });
    const reqUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, reqs.map((r) => r.followerId)));
    const map = new Map(reqUsers.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      requests: reqs.map((r) => ({
        id: r.id,
        createdAt: r.createdAt,
        user: map.get(r.followerId) || null,
      })),
    });
  } catch (err) {
    console.error('Follow requests error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las solicitudes de seguimiento.' });
  }
});

socialRouter.get('/users/:username', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const [target] = await db
      .select()
      .from(users)
      .where(eq(users.username, String(req.params.username).toLowerCase()))
      .limit(1);

    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const [isBlockedByMe] = await db
      .select()
      .from(blocks)
      .where(and(eq(blocks.blockerId, me.id), eq(blocks.blockedId, target.id)))
      .limit(1);
    const [hasBlockedMe] = await db
      .select()
      .from(blocks)
      .where(and(eq(blocks.blockerId, target.id), eq(blocks.blockedId, me.id)))
      .limit(1);

    if (hasBlockedMe && me.role !== 'owner' && me.role !== 'admin') {
      return res.status(404).json({ error: 'Usuario no disponible.' });
    }

    const [followRel] = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followerId, me.id), eq(follows.followingId, target.id)))
      .limit(1);

    const [followersCountRow] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(follows)
      .where(and(eq(follows.followingId, target.id), eq(follows.status, 'accepted')));

    const [followingCountRow] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(follows)
      .where(and(eq(follows.followerId, target.id), eq(follows.status, 'accepted')));

    const [postsCountRow] = await db
      .select({ count: sql<number>`COUNT(*)::int` })
      .from(posts)
      .where(and(eq(posts.authorId, target.id), eq(posts.status, 'published')));

    const canView = await canViewUserContent(me.id, me.role, target);
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const closeFriendAuthorIds = await getAuthorsWhoAddedViewerToCloseFriends(me.id);
    let userPosts: any[] = [];
    let userReposts: any[] = [];

    if (canView) {
      const [rawPosts, rawTargetReposts] = await Promise.all([
        db
          .select()
          .from(posts)
          .where(and(eq(posts.authorId, target.id), eq(posts.status, 'published')))
          .orderBy(desc(posts.createdAt))
          .limit(60),
        db
          .select()
          .from(reposts)
          .where(eq(reposts.userId, target.id))
          .orderBy(desc(reposts.createdAt))
          .limit(60),
      ]);
      const visibleRawPosts: (typeof posts.$inferSelect)[] = [];
      for (const p of rawPosts) {
        if (
          await canViewPostByVisibility({
            viewer: me,
            post: p,
            followingIds: following,
            closeFriendAuthorIds,
            logModeration: true,
          })
        ) {
          visibleRawPosts.push(p);
        }
      }
      userPosts = await enrichPosts(visibleRawPosts, me.id);

      if (rawTargetReposts.length > 0) {
        const repPostIds = [...new Set(rawTargetReposts.map((r) => r.postId))];
        const repPosts = await db
          .select()
          .from(posts)
          .where(and(eq(posts.status, 'published'), inArray(posts.id, repPostIds)));
        const repAuthorIds = [...new Set(repPosts.map((p) => p.authorId))];
        const repAuthorRows = repAuthorIds.length
          ? await db.select().from(users).where(inArray(users.id, repAuthorIds))
          : [];
        const repAuthorMap = new Map(repAuthorRows.map((u) => [u.id, u]));
        const visibleRepPosts: (typeof posts.$inferSelect)[] = [];
        for (const p of repPosts) {
          if (blocked.has(p.authorId)) continue;
          const aRow = repAuthorMap.get(p.authorId);
          if (
            aRow &&
            (await canViewUserContent(me.id, me.role, aRow)) &&
            (await canViewPostByVisibility({
              viewer: me,
              post: p,
              followingIds: following,
              closeFriendAuthorIds,
              logModeration: false,
            }))
          ) {
            visibleRepPosts.push(p);
          }
        }
        const enrichedRep = await enrichPosts(visibleRepPosts, me.id);
        const repMap = new Map(enrichedRep.map((p) => [p.id, p]));
        const targetPublic = toPublicUser(target);
        userReposts = rawTargetReposts
          .map((r) => {
            const p = repMap.get(r.postId);
            if (!p) return null;
            return {
              ...p,
              repostedBy: targetPublic,
              repostedAt: r.createdAt,
              feedEntryId: `profile-repost-${r.id}`,
            };
          })
          .filter(Boolean);
      }
    }

    res.json({
      profile: target.id === me.id ? toSelfUser(target) : toPublicUser(target),
      stats: {
        postsCount: postsCountRow?.count || 0,
        repostsCount: userReposts.length,
        followersCount: (followersCountRow?.count || 0) + Math.max(0, target.botFollowerBoost || 0),
        followingCount: followingCountRow?.count || 0,
      },
      relation: {
        isSelf: target.id === me.id,
        followStatus: followRel?.status || 'none', // 'none' | 'pending' | 'accepted'
        isBlocked: Boolean(isBlockedByMe),
        canViewContent: canView,
      },
      posts: userPosts,
      reposts: userReposts,
    });
  } catch (err) {
    console.error('Get profile error:', err);
    res.status(500).json({ error: 'Error al cargar el perfil.' });
  }
});

socialRouter.patch('/users/me', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      alias,
      bio,
      avatarUrl,
      coverUrl,
      links,
      closeFriendsRingColor,
      profileAccentColor,
      profileTheme,
      isPrivate,
      themePreference,
      allowMessagesFrom,
      allowNotesReplies,
      notificationPrefs,
    } = req.body || {};

    const updates: Partial<typeof users.$inferInsert> = {};
    if (alias !== undefined) {
      const cleanAlias = String(alias).trim().slice(0, 40);
      if (cleanAlias.length < 2) return res.status(400).json({ error: 'El alias debe tener al menos 2 caracteres.' });
      updates.alias = cleanAlias;
    }
    if (bio !== undefined) updates.bio = String(bio).trim().slice(0, 300);
    if (avatarUrl !== undefined) {
      if (avatarUrl && !validateSafeMediaUrl(String(avatarUrl))) {
        return res.status(400).json({ error: 'URL de avatar inválida.' });
      }
      updates.avatarUrl = String(avatarUrl || '').trim();
    }
    if (coverUrl !== undefined) {
      if (coverUrl && !validateSafeMediaUrl(String(coverUrl))) {
        return res.status(400).json({ error: 'URL de portada inválida.' });
      }
      updates.coverUrl = String(coverUrl || '').trim();
    }
    if (links !== undefined) {
      updates.links = sanitizeProfileLinks(links);
    }
    if (closeFriendsRingColor !== undefined) {
      updates.closeFriendsRingColor = sanitizeHexColor(closeFriendsRingColor, me.closeFriendsRingColor || '#34D399');
    }
    if (profileAccentColor !== undefined) {
      updates.profileAccentColor = sanitizeHexColor(profileAccentColor, me.profileAccentColor || '#8B7EC8');
    }
    if (profileTheme && ['default', 'lavender', 'sky', 'rose', 'midnight'].includes(String(profileTheme))) {
      updates.profileTheme = String(profileTheme);
    }
    if (typeof isPrivate === 'boolean') updates.isPrivate = isPrivate;
    if (themePreference && ['light', 'dark', 'auto'].includes(String(themePreference))) {
      updates.themePreference = String(themePreference);
    }
    if (allowMessagesFrom && ['everyone', 'followers'].includes(String(allowMessagesFrom))) {
      updates.allowMessagesFrom = String(allowMessagesFrom);
    }
    if (typeof allowNotesReplies === 'boolean') updates.allowNotesReplies = allowNotesReplies;
    if (notificationPrefs && typeof notificationPrefs === 'object') {
      updates.notificationPrefs = {
        likes: Boolean(notificationPrefs.likes),
        comments: Boolean(notificationPrefs.comments),
        follows: Boolean(notificationPrefs.follows),
        messages: Boolean(notificationPrefs.messages),
        stories: Boolean(notificationPrefs.stories),
        official: Boolean(notificationPrefs.official),
        invites: Boolean(notificationPrefs.invites),
      };
    }

    const [updated] = await db.update(users).set(updates).where(eq(users.id, me.id)).returning();
    res.json({ user: toSelfUser(updated) });
  } catch (err) {
    console.error('Update me error:', err);
    res.status(500).json({ error: 'No se pudieron guardar los cambios.' });
  }
});

socialRouter.post('/users/:id/follow', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    if (targetId === me.id) return res.status(400).json({ error: 'No puedes seguirte a ti mismo.' });

    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    const [existing] = await db
      .select()
      .from(follows)
      .where(and(eq(follows.followerId, me.id), eq(follows.followingId, targetId)))
      .limit(1);

    if (existing) {
      await db.delete(follows).where(eq(follows.id, existing.id));
      return res.json({ status: 'none' });
    }

    const nextStatus = target.isPrivate ? 'pending' : 'accepted';
    await db.insert(follows).values({
      followerId: me.id,
      followingId: targetId,
      status: nextStatus,
    });

    await createNotification({
      recipientId: targetId,
      actorId: me.id,
      type: nextStatus === 'pending' ? 'follow_request' : 'follow',
      entityType: 'user',
      entityId: me.id,
      message:
        nextStatus === 'pending'
          ? `@${me.username} solicitó seguirte.`
          : `@${me.username} comenzó a seguirte.`,
    });

    res.json({ status: nextStatus });
  } catch (err) {
    console.error('Follow error:', err);
    res.status(500).json({ error: 'No se pudo procesar la acción.' });
  }
});

socialRouter.post('/follows/:id/respond', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const followId = Number(req.params.id);
    const action = req.body?.action;
    const [row] = await db.select().from(follows).where(eq(follows.id, followId)).limit(1);
    if (!row || row.followingId !== me.id) {
      return res.status(404).json({ error: 'Solicitud no encontrada.' });
    }
    if (action === 'accept') {
      await db.update(follows).set({ status: 'accepted' }).where(eq(follows.id, followId));
      await createNotification({
        recipientId: row.followerId,
        actorId: me.id,
        type: 'follow',
        entityType: 'user',
        entityId: me.id,
        message: `@${me.username} aceptó tu solicitud de seguimiento.`,
      });
      return res.json({ ok: true, status: 'accepted' });
    }
    await db.delete(follows).where(eq(follows.id, followId));
    res.json({ ok: true, status: 'rejected' });
  } catch (err) {
    console.error('Follow respond error:', err);
    res.status(500).json({ error: 'No se pudo responder la solicitud.' });
  }
});

socialRouter.delete('/users/:id/follower', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const followerId = Number(req.params.id);
    await db.delete(follows).where(and(eq(follows.followerId, followerId), eq(follows.followingId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Remove follower error:', err);
    res.status(500).json({ error: 'No se pudo eliminar al seguidor.' });
  }
});

socialRouter.get('/users/:id/followers', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const allowed = await canViewUserContent(me.id, me.role, target);
    if (!allowed) return res.status(403).json({ error: 'Cuenta privada.' });

    const rows = await db
      .select({ followerId: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followingId, targetId), eq(follows.status, 'accepted')));

    if (rows.length === 0) return res.json({ users: [] });
    const userRows = await db.select().from(users).where(inArray(users.id, rows.map((r) => r.followerId)));
    res.json({ users: userRows.map((u) => toPublicUser(u)) });
  } catch (err) {
    console.error('Followers list error:', err);
    res.status(500).json({ error: 'Error al cargar seguidores.' });
  }
});

socialRouter.get('/users/:id/following', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });
    const allowed = await canViewUserContent(me.id, me.role, target);
    if (!allowed) return res.status(403).json({ error: 'Cuenta privada.' });

    const rows = await db
      .select({ followingId: follows.followingId })
      .from(follows)
      .where(and(eq(follows.followerId, targetId), eq(follows.status, 'accepted')));

    if (rows.length === 0) return res.json({ users: [] });
    const userRows = await db.select().from(users).where(inArray(users.id, rows.map((r) => r.followingId)));
    res.json({ users: userRows.map((u) => toPublicUser(u)) });
  } catch (err) {
    console.error('Following list error:', err);
    res.status(500).json({ error: 'Error al cargar seguidos.' });
  }
});

socialRouter.post('/users/:id/block', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    if (targetId === me.id) return res.status(400).json({ error: 'No puedes bloquearte a ti mismo.' });
    await db.insert(blocks).values({ blockerId: me.id, blockedId: targetId }).onConflictDoNothing();
    await db
      .delete(follows)
      .where(
        or(
          and(eq(follows.followerId, me.id), eq(follows.followingId, targetId)),
          and(eq(follows.followerId, targetId), eq(follows.followingId, me.id))
        )
      );
    res.json({ ok: true, blocked: true });
  } catch (err) {
    console.error('Block error:', err);
    res.status(500).json({ error: 'No se pudo bloquear al usuario.' });
  }
});

socialRouter.delete('/users/:id/block', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    await db.delete(blocks).where(and(eq(blocks.blockerId, me.id), eq(blocks.blockedId, targetId)));
    res.json({ ok: true, blocked: false });
  } catch (err) {
    console.error('Unblock error:', err);
    res.status(500).json({ error: 'No se pudo desbloquear.' });
  }
});

socialRouter.post('/reports', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const { targetType, targetId, reason, details } = req.body || {};
    if (!['user', 'post', 'comment', 'message'].includes(String(targetType)) || !targetId || !reason) {
      return res.status(400).json({ error: 'Datos de reporte incompletos.' });
    }
    const [created] = await db
      .insert(reports)
      .values({
        reporterId: me.id,
        targetType: String(targetType),
        targetId: Number(targetId),
        reason: String(reason).trim().slice(0, 120),
        details: String(details || '').trim().slice(0, 1000),
      })
      .returning();
    res.status(201).json({ ok: true, reportId: created.id });
  } catch (err) {
    console.error('Report error:', err);
    res.status(500).json({ error: 'No se pudo enviar el reporte.' });
  }
});
