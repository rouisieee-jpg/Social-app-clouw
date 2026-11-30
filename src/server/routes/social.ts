import { Router } from 'express';
import { and, asc, desc, eq, gt, ilike, inArray, ne, notInArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  blocks,
  comments,
  conversations,
  follows,
  highlightItems,
  highlights,
  messages,
  postLikes,
  posts,
  reports,
  savedPosts,
  stories,
  storyViews,
  users,
} from '../../db/schema.ts';
import {
  type AuthenticatedRequest,
  canViewUserContent,
  createNotification,
  enrichPosts,
  getBlockedIdsForUser,
  getFollowingIds,
  recalculatePostCounts,
  requireAuth,
} from '../helpers.ts';
import { toPublicUser, toSelfUser, validateSafeMediaUrl } from '../security.ts';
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
    const tracks = (data.results || []).map((t: any) => ({
      trackId: t.trackId,
      title: t.trackName,
      artist: t.artistName,
      album: t.collectionName,
      coverUrl: (t.artworkUrl100 || '').replace('100x100', '300x300'),
      previewUrl: t.previewUrl || '',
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

// --- Feed, Explore & Saved Posts ---
socialRouter.get('/posts/feed', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);

    const officialUsers = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    const allowedAuthorIds = new Set<number>([me.id, ...following, ...officialUsers.map((o) => o.id)]);
    for (const b of blocked) allowedAuthorIds.delete(b);

    const raw = await db
      .select()
      .from(posts)
      .where(and(eq(posts.status, 'published'), inArray(posts.authorId, [...allowedAuthorIds])))
      .orderBy(desc(posts.createdAt))
      .limit(50);

    const enriched = await enrichPosts(raw, me.id);
    res.json({ posts: enriched });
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
          .where(and(eq(posts.status, 'published'), inArray(posts.authorId, visiblePublicIds)))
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

    const enriched = await enrichPosts(raw, me.id);
    res.json({ posts: enriched });
  } catch (err) {
    console.error('Saved posts error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los guardados.' });
  }
});

socialRouter.post('/posts', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const { mediaUrl, mediaType, caption } = req.body || {};
    if (!mediaUrl || !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Debes proporcionar una imagen o video válido.' });
    }
    const cleanType = mediaType === 'video' ? 'video' : 'image';
    const cleanCaption = String(caption || '').trim().slice(0, 2200);

    const [created] = await db
      .insert(posts)
      .values({
        authorId: me.id,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: cleanType,
        caption: cleanCaption,
        status: 'published',
      })
      .returning();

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

    const cleanCaption = String(req.body?.caption ?? existing.caption).trim().slice(0, 2200);
    const [updated] = await db
      .update(posts)
      .set({ caption: cleanCaption, updatedAt: new Date() })
      .where(eq(posts.id, postId))
      .returning();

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
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const officialUsers = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    const allowedIds = new Set<number>([me.id, ...following, ...officialUsers.map((o) => o.id)]);
    for (const b of blocked) allowedIds.delete(b);

    const activeStories = await db
      .select()
      .from(stories)
      .where(and(gt(stories.expiresAt, new Date()), inArray(stories.authorId, [...allowedIds])))
      .orderBy(asc(stories.createdAt));

    if (activeStories.length === 0) return res.json({ storyGroups: [] });

    const storyIds = activeStories.map((s) => s.id);
    const authorIds = [...new Set(activeStories.map((s) => s.authorId))];

    const [authorRows, myViews, allViewCounts] = await Promise.all([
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
    ]);

    const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));
    const viewedSet = new Set(myViews.map((v) => v.storyId));
    const countMap = new Map(allViewCounts.map((v) => [v.storyId, v.count]));

    const grouped = new Map<number, { author: any; stories: any[]; hasUnviewed: boolean }>();
    for (const s of activeStories) {
      const author = authorMap.get(s.authorId);
      if (!author) continue;
      if (!grouped.has(s.authorId)) {
        grouped.set(s.authorId, { author, stories: [], hasUnviewed: false });
      }
      const viewed = viewedSet.has(s.id);
      if (!viewed) grouped.get(s.authorId)!.hasUnviewed = true;
      grouped.get(s.authorId)!.stories.push({
        ...s,
        viewed,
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
    const { mediaUrl, mediaType, caption, hours } = req.body || {};
    if (!mediaUrl || !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Selecciona una foto o video válido para tu historia.' });
    }
    const ttlHours = [6, 12, 24, 48].includes(Number(hours)) ? Number(hours) : 24;
    const [created] = await db
      .insert(stories)
      .values({
        authorId: me.id,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: String(caption || '').trim().slice(0, 300),
        expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
      })
      .returning();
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

    const hlIds = hlRows.map((h) => h.id);
    const items = await db
      .select()
      .from(highlightItems)
      .where(inArray(highlightItems.highlightId, hlIds))
      .orderBy(asc(highlightItems.sortOrder));

    const storyIds = [...new Set(items.map((i) => i.storyId))];
    const storyRows = storyIds.length ? await db.select().from(stories).where(inArray(stories.id, storyIds)) : [];
    const storyMap = new Map(storyRows.map((s) => [s.id, s]));

    res.json({
      highlights: hlRows.map((h) => ({
        ...h,
        stories: items
          .filter((i) => i.highlightId === h.id)
          .map((i) => storyMap.get(i.storyId))
          .filter(Boolean),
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
    const { title, coverUrl, storyIds } = req.body || {};
    const cleanTitle = String(title || '').trim().slice(0, 40);
    if (!cleanTitle) return res.status(400).json({ error: 'El destacado necesita un nombre.' });
    if (!coverUrl || !validateSafeMediaUrl(String(coverUrl))) {
      return res.status(400).json({ error: 'Selecciona una imagen de portada válida.' });
    }

    const [created] = await db
      .insert(highlights)
      .values({
        userId: me.id,
        title: cleanTitle,
        coverUrl: String(coverUrl).trim(),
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
    if (existing.userId !== me.id) return res.status(403).json({ error: 'Sin permiso.' });

    const { title, coverUrl, storyIds } = req.body || {};
    const updates: Partial<typeof highlights.$inferInsert> = {};
    if (title !== undefined) updates.title = String(title).trim().slice(0, 40) || existing.title;
    if (coverUrl !== undefined && validateSafeMediaUrl(String(coverUrl))) {
      updates.coverUrl = String(coverUrl).trim();
    }

    const [updated] = await db.update(highlights).set(updates).where(eq(highlights.id, hlId)).returning();

    if (Array.isArray(storyIds)) {
      await db.delete(highlightItems).where(eq(highlightItems.highlightId, hlId));
      const rawIds = storyIds.map(Number).filter((n) => !Number.isNaN(n));
      const ownedRows = rawIds.length
        ? await db
            .select({ id: stories.id })
            .from(stories)
            .where(and(eq(stories.authorId, me.id), inArray(stories.id, rawIds)))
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
    if (existing.userId !== me.id) return res.status(403).json({ error: 'Sin permiso.' });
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
    let userPosts: any[] = [];
    if (canView) {
      const rawPosts = await db
        .select()
        .from(posts)
        .where(and(eq(posts.authorId, target.id), eq(posts.status, 'published')))
        .orderBy(desc(posts.createdAt))
        .limit(60);
      userPosts = await enrichPosts(rawPosts, me.id);
    }

    res.json({
      profile: target.id === me.id ? toSelfUser(target) : toPublicUser(target),
      stats: {
        postsCount: postsCountRow?.count || 0,
        followersCount: followersCountRow?.count || 0,
        followingCount: followingCountRow?.count || 0,
      },
      relation: {
        isSelf: target.id === me.id,
        followStatus: followRel?.status || 'none', // 'none' | 'pending' | 'accepted'
        isBlocked: Boolean(isBlockedByMe),
        canViewContent: canView,
      },
      posts: userPosts,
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
