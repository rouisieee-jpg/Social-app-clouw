import type { NextFunction, Request, Response } from 'express';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  adminLogs,
  blocks,
  closeFriends,
  follows,
  notifications,
  postLikes,
  posts,
  reposts,
  savedPosts,
  users,
  type PostMediaItem,
  type PostPhotoTag,
} from '../db/schema.ts';
import { ensureSeeded } from './seed.ts';
import {
  parseCookies,
  SESSION_COOKIE_NAME,
  toPublicUser,
  verifyToken,
} from './security.ts';
import { sendToUser } from './ws.ts';

export interface AuthenticatedRequest extends Request {
  authUser?: typeof users.$inferSelect;
  realAuthUser?: typeof users.$inferSelect;
  actingBotUser?: typeof users.$inferSelect | null;
}

export async function resolveAuthSession(req: Request): Promise<{
  user: typeof users.$inferSelect;
  exp: number;
} | null> {
  await ensureSeeded();
  let token: string | undefined;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice(7).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    token = cookies[SESSION_COOKIE_NAME];
  }
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;

  const [user] = await db.select().from(users).where(eq(users.id, payload.userId)).limit(1);
  if (!user) return null;
  return { user, exp: payload.exp };
}

export async function resolveAuthUser(req: Request): Promise<typeof users.$inferSelect | null> {
  const session = await resolveAuthSession(req);
  return session ? session.user : null;
}

export async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const user = await resolveAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Sesión requerida. Inicia sesión para continuar.' });
    }
    if (user.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Tu cuenta ha sido suspendida por la administración.' });
    }
    if (user.accountStatus === 'rejected' || user.approvalStatus === 'rejected') {
      return res.status(403).json({ error: 'Tu cuenta no está habilitada para acceder.' });
    }
    req.realAuthUser = user;
    req.authUser = user;
    req.actingBotUser = null;

    const rawActAs = req.headers['x-act-as-bot'];
    if (rawActAs !== undefined && String(rawActAs).trim() !== '') {
      if (user.role !== 'owner' && user.role !== 'admin') {
        return res.status(403).json({ error: 'Acceso denegado para suplantación de bot.' });
      }
      if (!req.originalUrl.startsWith('/api/admin') && !req.originalUrl.startsWith('/api/auth')) {
        const botId = Number(String(rawActAs).trim());
        if (!Number.isInteger(botId) || botId <= 0) {
          return res.status(400).json({ error: 'Identificador de bot inválido.' });
        }
        const [botUser] = await db
          .select()
          .from(users)
          .where(and(eq(users.id, botId), or(eq(users.isBot, true), eq(users.isOfficial, true))))
          .limit(1);
        if (!botUser || botUser.accountStatus !== 'active') {
          return res.status(404).json({ error: 'Cuenta bot no disponible o inactiva.' });
        }
        req.actingBotUser = botUser;
        req.authUser = botUser;
      }
    }
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Error de autenticación.' });
  }
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Sesión requerida.' });
  }
  if (req.authUser.role !== 'owner' && req.authUser.role !== 'admin') {
    return res.status(403).json({ error: 'Acceso restringido únicamente a la administración autorizada.' });
  }
  next();
}

export async function getBlockedIdsForUser(userId: number): Promise<Set<number>> {
  const rows = await db
    .select()
    .from(blocks)
    .where(or(eq(blocks.blockerId, userId), eq(blocks.blockedId, userId)));
  const set = new Set<number>();
  for (const r of rows) {
    if (r.blockerId === userId) set.add(r.blockedId);
    if (r.blockedId === userId) set.add(r.blockerId);
  }
  return set;
}

export async function getFollowingIds(userId: number): Promise<Set<number>> {
  const rows = await db
    .select({ followingId: follows.followingId })
    .from(follows)
    .where(and(eq(follows.followerId, userId), eq(follows.status, 'accepted')));
  return new Set(rows.map((r) => r.followingId));
}

export async function getAuthorsWhoAddedViewerToCloseFriends(viewerId: number): Promise<Set<number>> {
  const rows = await db
    .select({ userId: closeFriends.userId })
    .from(closeFriends)
    .where(eq(closeFriends.friendUserId, viewerId));
  return new Set(rows.map((r) => r.userId));
}

export async function isCloseFriendOf(authorId: number, viewerId: number): Promise<boolean> {
  if (authorId === viewerId) return true;
  const [row] = await db
    .select({ id: closeFriends.id })
    .from(closeFriends)
    .where(and(eq(closeFriends.userId, authorId), eq(closeFriends.friendUserId, viewerId)))
    .limit(1);
  return Boolean(row);
}

export async function logModerationCloseFriendsAccess(
  viewer: { id: number; role: string },
  targetType: string,
  targetId: number | string,
  authorId: number
) {
  if ((viewer.role === 'owner' || viewer.role === 'admin') && viewer.id !== authorId) {
    await db.insert(adminLogs).values({
      adminUserId: viewer.id,
      action: 'moderation_close_friends_access',
      targetType,
      targetId: String(targetId),
      details: `Moderación segura de contenido Mejores Amigos del usuario #${authorId}`,
    });
  }
}

export async function canViewUserContent(viewerId: number, viewerRole: string, targetUser: typeof users.$inferSelect): Promise<boolean> {
  if (viewerId === targetUser.id || viewerRole === 'owner' || viewerRole === 'admin') {
    return true;
  }
  const blocked = await db
    .select()
    .from(blocks)
    .where(
      or(
        and(eq(blocks.blockerId, viewerId), eq(blocks.blockedId, targetUser.id)),
        and(eq(blocks.blockerId, targetUser.id), eq(blocks.blockedId, viewerId))
      )
    )
    .limit(1);
  if (blocked.length > 0) return false;

  if (!targetUser.isPrivate) return true;

  const [followRow] = await db
    .select()
    .from(follows)
    .where(
      and(
        eq(follows.followerId, viewerId),
        eq(follows.followingId, targetUser.id),
        eq(follows.status, 'accepted')
      )
    )
    .limit(1);
  return Boolean(followRow);
}

export async function canViewPostByVisibility(params: {
  viewer: typeof users.$inferSelect;
  post: typeof posts.$inferSelect;
  followingIds: Set<number>;
  closeFriendAuthorIds: Set<number>;
  logModeration?: boolean;
}): Promise<boolean> {
  const { viewer, post, followingIds, closeFriendAuthorIds, logModeration = false } = params;
  if (post.authorId === viewer.id) return true;
  const isAdmin = viewer.role === 'owner' || viewer.role === 'admin';
  const visibility = post.visibility || 'everyone';

  if (visibility === 'close_friends') {
    if (closeFriendAuthorIds.has(post.authorId)) return true;
    if (isAdmin) {
      if (logModeration) {
        await logModerationCloseFriendsAccess(viewer, 'post', post.id, post.authorId);
      }
      return true;
    }
    return false;
  }

  if (visibility === 'followers') {
    if (followingIds.has(post.authorId) || isAdmin) return true;
    return false;
  }

  return true;
}

export function extractHashtagsAndMentions(
  caption: string,
  explicitHashtags?: unknown,
  explicitMentions?: unknown
): { hashtags: string[]; mentions: string[] } {
  const tagSet = new Set<string>();
  const mentionSet = new Set<string>();

  const tagMatches = caption.match(/#[a-zA-Z0-9_\u00C0-\u024F]{2,40}/g) || [];
  for (const m of tagMatches) {
    tagSet.add(m.slice(1).toLowerCase());
  }
  if (Array.isArray(explicitHashtags)) {
    for (const t of explicitHashtags) {
      const clean = String(t || '').trim().replace(/^#/, '').toLowerCase();
      if (/^[a-z0-9_\u00C0-\u024F]{2,40}$/i.test(clean)) tagSet.add(clean);
    }
  }

  const mentionMatches = caption.match(/@[a-zA-Z0-9_]{3,24}/g) || [];
  for (const m of mentionMatches) {
    mentionSet.add(m.slice(1).toLowerCase());
  }
  if (Array.isArray(explicitMentions)) {
    for (const m of explicitMentions) {
      const clean = String(m || '').trim().replace(/^@/, '').toLowerCase();
      if (/^[a-z0-9_]{3,24}$/.test(clean)) mentionSet.add(clean);
    }
  }

  return {
    hashtags: [...tagSet].slice(0, 20),
    mentions: [...mentionSet].slice(0, 20),
  };
}

export function normalizePostMediaItems(post: typeof posts.$inferSelect): PostMediaItem[] {
  if (Array.isArray(post.mediaItems) && post.mediaItems.length > 0) {
    return post.mediaItems;
  }
  return [
    {
      url: post.mediaUrl,
      mediaType: post.mediaType === 'video' ? 'video' : 'image',
      altText: '',
    },
  ];
}

export function normalizePhotoTags(post: typeof posts.$inferSelect): PostPhotoTag[] {
  return Array.isArray(post.photoTags) ? post.photoTags : [];
}

export async function createNotification(params: {
  recipientId: number;
  actorId: number | null;
  type: string;
  entityType?: string;
  entityId?: number;
  message: string;
}) {
  if (params.actorId && params.recipientId === params.actorId) return;

  const [recipient] = await db
    .select({
      id: users.id,
      notificationPrefs: users.notificationPrefs,
    })
    .from(users)
    .where(eq(users.id, params.recipientId))
    .limit(1);
  if (!recipient) return;

  const prefs = recipient.notificationPrefs;
  if (prefs) {
    if (params.type === 'like' && prefs.likes === false) return;
    if ((params.type === 'comment' || params.type === 'reply' || params.type === 'mention') && prefs.comments === false) return;
    if ((params.type === 'follow' || params.type === 'follow_request') && prefs.follows === false) return;
    if (params.type === 'message' && prefs.messages === false) return;
    if (params.type === 'story_reply' && prefs.stories === false) return;
    if (params.type === 'official' && prefs.official === false) return;
    if (params.type === 'invite_request' && prefs.invites === false) return;
  }

  const [inserted] = await db
    .insert(notifications)
    .values({
      recipientId: params.recipientId,
      actorId: params.actorId,
      type: params.type,
      entityType: params.entityType || null,
      entityId: params.entityId || null,
      message: params.message,
    })
    .returning();

  let actorPublic = null;
  if (params.actorId) {
    const [actor] = await db.select().from(users).where(eq(users.id, params.actorId)).limit(1);
    actorPublic = toPublicUser(actor);
  }

  sendToUser(params.recipientId, 'notification:new', {
    ...inserted,
    actor: actorPublic,
  });
}

export async function enrichPosts(rawPosts: (typeof posts.$inferSelect)[], viewerId: number) {
  if (rawPosts.length === 0) return [];
  const authorIds = [...new Set(rawPosts.map((p) => p.authorId))];
  const postIds = rawPosts.map((p) => p.id);

  const [authorRows, likeRows, saveRows, repostRows] = await Promise.all([
    db.select().from(users).where(inArray(users.id, authorIds)),
    db
      .select({ postId: postLikes.postId })
      .from(postLikes)
      .where(and(eq(postLikes.userId, viewerId), inArray(postLikes.postId, postIds))),
    db
      .select({ postId: savedPosts.postId })
      .from(savedPosts)
      .where(and(eq(savedPosts.userId, viewerId), inArray(savedPosts.postId, postIds))),
    db
      .select({ postId: reposts.postId })
      .from(reposts)
      .where(and(eq(reposts.userId, viewerId), inArray(reposts.postId, postIds))),
  ]);

  const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));
  const likedSet = new Set(likeRows.map((l) => l.postId));
  const savedSet = new Set(saveRows.map((s) => s.postId));
  const repostedSet = new Set(repostRows.map((r) => r.postId));

  return rawPosts.map((p) => ({
    ...p,
    mediaItems: normalizePostMediaItems(p),
    photoTags: normalizePhotoTags(p),
    hashtags: Array.isArray(p.hashtags) ? p.hashtags : [],
    mentions: Array.isArray(p.mentions) ? p.mentions : [],
    visibility: p.visibility || 'everyone',
    allowComments: p.allowComments !== false,
    allowReposts: p.allowReposts !== false,
    musicStartSec: p.musicStartSec ?? 0,
    musicDurationSec: p.musicDurationSec ?? 15,
    author: authorMap.get(p.authorId) || null,
    isLiked: likedSet.has(p.id),
    isSaved: savedSet.has(p.id),
    isReposted: repostedSet.has(p.id),
  }));
}

export async function getAdminUserIds(): Promise<number[]> {
  const admins = await db
    .select({ id: users.id })
    .from(users)
    .where(or(eq(users.role, 'owner'), eq(users.role, 'admin')));
  return admins.map((a) => a.id);
}

export async function recalculatePostCounts(postId: number) {
  await db.execute(sql`
    UPDATE posts
    SET
      likes_count = (SELECT COUNT(*)::int FROM post_likes WHERE post_id = ${postId}) + GREATEST(0, COALESCE(bot_likes_boost, 0)),
      comments_count = (SELECT COUNT(*)::int FROM comments WHERE post_id = ${postId}),
      reposts_count = (SELECT COUNT(*)::int FROM reposts WHERE post_id = ${postId}) + GREATEST(0, COALESCE(bot_reposts_boost, 0))
    WHERE id = ${postId}
  `);
}
