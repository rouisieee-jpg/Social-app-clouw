import { Router } from 'express';
import { and, asc, desc, eq, gt, inArray, isNull, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  botsConfig,
  conversations,
  conversationThemes,
  follows,
  mailboxAuditRefs,
  mailboxMessages,
  messages,
  notes,
  notifications,
  users,
} from '../../db/schema.ts';
import {
  type AuthenticatedRequest,
  createNotification,
  getAdminUserIds,
  getBlockedIdsForUser,
  getFollowingIds,
  requireAuth,
} from '../helpers.ts';
import {
  checkRateLimit,
  hmacAudit,
  toPublicUser,
  validateSafeMediaUrl,
} from '../security.ts';
import { isUserOnline, sendToUser } from '../ws.ts';

export const messagingRouter = Router();

// --- Conversations & Direct Messages ---
messagingRouter.get('/conversations', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const blocked = await getBlockedIdsForUser(me.id);

    const convs = await db
      .select()
      .from(conversations)
      .where(or(eq(conversations.userAId, me.id), eq(conversations.userBId, me.id)))
      .orderBy(desc(conversations.lastMessageAt));

    if (convs.length === 0) return res.json({ conversations: [] });

    const otherIds = convs
      .map((c) => (c.userAId === me.id ? c.userBId : c.userAId))
      .filter((id) => !blocked.has(id));

    if (otherIds.length === 0) return res.json({ conversations: [] });

    const convIds = convs.map((c) => c.id);
    const now = new Date();
    const [otherUsers, allMsgs, unreadRows, themeRows, deliveredUpdated] = await Promise.all([
      db.select().from(users).where(inArray(users.id, otherIds)),
      db
        .select()
        .from(messages)
        .where(inArray(messages.conversationId, convIds))
        .orderBy(desc(messages.createdAt)),
      db
        .select({
          conversationId: messages.conversationId,
          count: sql<number>`COUNT(*)::int`,
        })
        .from(messages)
        .where(
          and(
            inArray(messages.conversationId, convIds),
            ne(messages.senderId, me.id),
            eq(messages.isRead, false),
            eq(messages.isDeleted, false)
          )
        )
        .groupBy(messages.conversationId),
      db
        .select()
        .from(conversationThemes)
        .where(and(inArray(conversationThemes.conversationId, convIds), eq(conversationThemes.userId, me.id))),
      db
        .update(messages)
        .set({ deliveredAt: now })
        .where(and(inArray(messages.conversationId, convIds), ne(messages.senderId, me.id), isNull(messages.deliveredAt)))
        .returning({ conversationId: messages.conversationId, senderId: messages.senderId }),
    ]);

    if (deliveredUpdated.length > 0) {
      const notified = new Set<string>();
      for (const row of deliveredUpdated) {
        const key = `${row.senderId}:${row.conversationId}`;
        if (!notified.has(key)) {
          notified.add(key);
          sendToUser(row.senderId, 'message:delivered', {
            conversationId: row.conversationId,
            deliveredAt: now.toISOString(),
          });
        }
      }
    }

    const userMap = new Map(otherUsers.map((u) => [u.id, toPublicUser(u)]));
    const lastMsgMap = new Map<number, typeof messages.$inferSelect>();
    for (const m of allMsgs) {
      if (!lastMsgMap.has(m.conversationId)) lastMsgMap.set(m.conversationId, m);
    }
    const unreadMap = new Map(unreadRows.map((u) => [u.conversationId, u.count]));
    const themeMap = new Map(themeRows.map((t) => [t.conversationId, t]));

    const result = convs
      .filter((c) => {
        const otherId = c.userAId === me.id ? c.userBId : c.userAId;
        return userMap.has(otherId);
      })
      .map((c) => {
        const otherId = c.userAId === me.id ? c.userBId : c.userAId;
        return {
          id: c.id,
          lastMessageAt: c.lastMessageAt,
          otherUser: userMap.get(otherId) || null,
          lastMessage: lastMsgMap.get(c.id) || null,
          unreadCount: unreadMap.get(c.id) || 0,
          theme: themeMap.get(c.id) || {
            chatTheme: 'default',
            accentColor: '#8B7EC8',
            bubbleColor: '#8B7EC8',
            wallpaper: 'none',
          },
        };
      });

    res.json({ conversations: result });
  } catch (err) {
    console.error('List conversations error:', err);
    res.status(500).json({ error: 'No se pudieron cargar las conversaciones.' });
  }
});

messagingRouter.post('/conversations', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetUserId = Number(req.body?.userId);
    if (!targetUserId || targetUserId === me.id) {
      return res.status(400).json({ error: 'Destinatario inválido.' });
    }

    const blocked = await getBlockedIdsForUser(me.id);
    if (blocked.has(targetUserId)) {
      return res.status(403).json({ error: 'No puedes iniciar conversación con este usuario.' });
    }

    const [target] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    if (target.allowMessagesFrom === 'followers' && me.role !== 'owner' && me.role !== 'admin') {
      const [followsTarget] = await db
        .select()
        .from(follows)
        .where(and(eq(follows.followerId, me.id), eq(follows.followingId, targetIdOr(target.id)), eq(follows.status, 'accepted')))
        .limit(1);
      if (!followsTarget) {
        return res.status(403).json({ error: 'Este usuario solo recibe mensajes de sus seguidores.' });
      }
    }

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

    res.json({ conversationId: conv.id, otherUser: toPublicUser(target) });
  } catch (err) {
    console.error('Create conversation error:', err);
    res.status(500).json({ error: 'No se pudo iniciar la conversación.' });
  }
});

function targetIdOr(id: number): number {
  return id;
}

messagingRouter.get('/conversations/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const convId = Number(req.params.id);
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv || (conv.userAId !== me.id && conv.userBId !== me.id)) {
      return res.status(403).json({ error: 'No tienes acceso a esta conversación.' });
    }

    const otherId = conv.userAId === me.id ? conv.userBId : conv.userAId;
    const blocked = await getBlockedIdsForUser(me.id);
    if (blocked.has(otherId)) {
      return res.status(403).json({ error: 'Conversación bloqueada.' });
    }

    const now = new Date();
    const updatedUnread = await db
      .update(messages)
      .set({ isRead: true, readAt: now, deliveredAt: sql`COALESCE(${messages.deliveredAt}, ${now})` })
      .where(and(eq(messages.conversationId, convId), ne(messages.senderId, me.id), eq(messages.isRead, false)))
      .returning({ id: messages.id });

    if (updatedUnread.length > 0) {
      sendToUser(otherId, 'message:read', {
        conversationId: convId,
        readerId: me.id,
        readAt: now.toISOString(),
      });
    }

    const [rows, themeRow, otherUserRow] = await Promise.all([
      db.select().from(messages).where(eq(messages.conversationId, convId)).orderBy(asc(messages.createdAt)).limit(200),
      db
        .select()
        .from(conversationThemes)
        .where(and(eq(conversationThemes.conversationId, convId), eq(conversationThemes.userId, me.id)))
        .limit(1),
      db.select().from(users).where(eq(users.id, otherId)).limit(1),
    ]);

    res.json({
      messages: rows,
      otherUser: toPublicUser(otherUserRow[0]),
      theme: themeRow[0] || {
        chatTheme: 'default',
        accentColor: '#8B7EC8',
        bubbleColor: '#8B7EC8',
        wallpaper: 'none',
      },
    });
  } catch (err) {
    console.error('Get messages error:', err);
    res.status(500).json({ error: 'No se pudieron cargar los mensajes.' });
  }
});

messagingRouter.post('/conversations/:id/messages', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const convId = Number(req.params.id);
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv || (conv.userAId !== me.id && conv.userBId !== me.id)) {
      return res.status(403).json({ error: 'No tienes acceso a esta conversación.' });
    }

    const otherId = conv.userAId === me.id ? conv.userBId : conv.userAId;
    const blocked = await getBlockedIdsForUser(me.id);
    if (blocked.has(otherId)) {
      return res.status(403).json({ error: 'No puedes enviar mensajes a este usuario.' });
    }

    const { content, mediaUrl, mediaType, replyToMessageId } = req.body || {};
    const cleanContent = String(content || '').trim().slice(0, 2000);
    const cleanMediaType = ['image', 'gif'].includes(String(mediaType)) ? String(mediaType) : 'text';

    if (mediaUrl && !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Archivo multimedia inválido.' });
    }
    if (!cleanContent && !mediaUrl) {
      return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
    }

    const recipientOnline = isUserOnline(otherId);
    const [created] = await db
      .insert(messages)
      .values({
        conversationId: convId,
        senderId: me.id,
        content: cleanContent,
        mediaUrl: mediaUrl ? String(mediaUrl).trim() : null,
        mediaType: cleanMediaType,
        replyToMessageId: replyToMessageId ? Number(replyToMessageId) : null,
        deliveredAt: recipientOnline ? new Date() : null,
      })
      .returning();

    await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, convId));

    sendToUser(otherId, 'message:new', {
      conversationId: convId,
      message: created,
      sender: toPublicUser(me),
    });

    await createNotification({
      recipientId: otherId,
      actorId: me.id,
      type: 'message',
      entityType: 'conversation',
      entityId: convId,
      message: `@${me.username}: ${cleanContent ? cleanContent.slice(0, 60) : '[Archivo multimedia]'}`,
    });

    // Bot automated reply if recipient is an active bot with auto-reply enabled
    const [otherUser] = await db.select().from(users).where(eq(users.id, otherId)).limit(1);
    if (otherUser && otherUser.isBot) {
      const [botCfg] = await db.select().from(botsConfig).where(eq(botsConfig.userId, otherUser.id)).limit(1);
      if (botCfg && botCfg.isActive && botCfg.autoReplyEnabled && botCfg.autoReplyTemplate) {
        const [botReply] = await db
          .insert(messages)
          .values({
            conversationId: convId,
            senderId: otherUser.id,
            content: botCfg.autoReplyTemplate,
            mediaType: 'text',
          })
          .returning();
        await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, convId));
        sendToUser(me.id, 'message:new', {
          conversationId: convId,
          message: botReply,
          sender: toPublicUser(otherUser),
        });
      }
    }

    res.status(201).json({ message: created });
  } catch (err) {
    console.error('Send message error:', err);
    res.status(500).json({ error: 'No se pudo enviar el mensaje.' });
  }
});

messagingRouter.patch('/messages/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const msgId = Number(req.params.id);
    const [existing] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Mensaje no encontrado.' });
    if (existing.senderId !== me.id) {
      return res.status(403).json({ error: 'Solo puedes editar tus propios mensajes.' });
    }
    if (existing.isDeleted) {
      return res.status(400).json({ error: 'No puedes editar un mensaje eliminado.' });
    }

    const cleanContent = String(req.body?.content || '').trim().slice(0, 2000);
    if (!cleanContent && !existing.mediaUrl) {
      return res.status(400).json({ error: 'El mensaje no puede quedar vacío.' });
    }

    const [updated] = await db
      .update(messages)
      .set({ content: cleanContent, editedAt: new Date() })
      .where(eq(messages.id, msgId))
      .returning();

    const [conv] = await db.select().from(conversations).where(eq(conversations.id, existing.conversationId)).limit(1);
    if (conv) {
      const otherId = conv.userAId === me.id ? conv.userBId : conv.userAId;
      sendToUser(otherId, 'message:updated', { conversationId: conv.id, message: updated });
      sendToUser(me.id, 'message:updated', { conversationId: conv.id, message: updated });
    }

    res.json({ message: updated });
  } catch (err) {
    console.error('Edit message error:', err);
    res.status(500).json({ error: 'No se pudo editar el mensaje.' });
  }
});

messagingRouter.delete('/messages/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const msgId = Number(req.params.id);
    const [existing] = await db.select().from(messages).where(eq(messages.id, msgId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Mensaje no encontrado.' });
    if (existing.senderId !== me.id) {
      return res.status(403).json({ error: 'Solo puedes eliminar tus propios mensajes.' });
    }

    const [updated] = await db
      .update(messages)
      .set({
        isDeleted: true,
        content: '',
        mediaUrl: null,
        mediaType: 'text',
        editedAt: new Date(),
      })
      .where(eq(messages.id, msgId))
      .returning();

    const [conv] = await db.select().from(conversations).where(eq(conversations.id, existing.conversationId)).limit(1);
    if (conv) {
      const otherId = conv.userAId === me.id ? conv.userBId : conv.userAId;
      sendToUser(otherId, 'message:deleted', { conversationId: conv.id, message: updated });
      sendToUser(me.id, 'message:deleted', { conversationId: conv.id, message: updated });
    }

    res.json({ message: updated });
  } catch (err) {
    console.error('Delete message error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el mensaje.' });
  }
});

messagingRouter.put('/conversations/:id/theme', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const convId = Number(req.params.id);
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv || (conv.userAId !== me.id && conv.userBId !== me.id)) {
      return res.status(403).json({ error: 'Sin acceso.' });
    }

    const { chatTheme, accentColor, bubbleColor, wallpaper, reset } = req.body || {};
    if (reset) {
      await db
        .delete(conversationThemes)
        .where(and(eq(conversationThemes.conversationId, convId), eq(conversationThemes.userId, me.id)));
      return res.json({
        theme: { chatTheme: 'default', accentColor: '#8B7EC8', bubbleColor: '#8B7EC8', wallpaper: 'none' },
      });
    }

    const nextTheme = ['default', 'light', 'dark'].includes(String(chatTheme)) ? String(chatTheme) : 'default';
    const cleanHex = (v: unknown, fallback: string) =>
      typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fallback;
    const cleanWallpaper = String(wallpaper || 'none').slice(0, 200);

    const [saved] = await db
      .insert(conversationThemes)
      .values({
        conversationId: convId,
        userId: me.id,
        chatTheme: nextTheme,
        accentColor: cleanHex(accentColor, '#8B7EC8'),
        bubbleColor: cleanHex(bubbleColor, '#8B7EC8'),
        wallpaper: cleanWallpaper,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [conversationThemes.conversationId, conversationThemes.userId],
        set: {
          chatTheme: nextTheme,
          accentColor: cleanHex(accentColor, '#8B7EC8'),
          bubbleColor: cleanHex(bubbleColor, '#8B7EC8'),
          wallpaper: cleanWallpaper,
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({ theme: saved });
  } catch (err) {
    console.error('Update chat theme error:', err);
    res.status(500).json({ error: 'No se pudo actualizar la apariencia del chat.' });
  }
});

// --- Notes ---
messagingRouter.get('/notes', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const blocked = await getBlockedIdsForUser(me.id);
    const following = await getFollowingIds(me.id);
    const official = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    const allowedIds = new Set<number>([me.id, ...following, ...official.map((o) => o.id)]);
    for (const b of blocked) allowedIds.delete(b);

    const activeNotes = await db
      .select()
      .from(notes)
      .where(and(gt(notes.expiresAt, new Date()), inArray(notes.authorId, [...allowedIds])))
      .orderBy(desc(notes.createdAt));

    if (activeNotes.length === 0) return res.json({ notes: [] });
    const authorRows = await db
      .select()
      .from(users)
      .where(inArray(users.id, [...new Set(activeNotes.map((n) => n.authorId))]));
    const authorMap = new Map(authorRows.map((a) => [a.id, toPublicUser(a)]));

    const deduped = new Map<number, any>();
    for (const n of activeNotes) {
      if (!deduped.has(n.authorId)) {
        deduped.set(n.authorId, { ...n, author: authorMap.get(n.authorId) || null });
      }
    }

    const list = [...deduped.values()].sort((a, b) => (a.authorId === me.id ? -1 : b.authorId === me.id ? 1 : 0));
    res.json({ notes: list });
  } catch (err) {
    console.error('Get notes error:', err);
    res.status(500).json({ error: 'Error al cargar las notas.' });
  }
});

messagingRouter.post('/notes', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      content,
      bgColor,
      textColor,
      fontStyle,
      gifUrl,
      mediaType,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
      hours,
    } = req.body || {};

    const cleanContent = String(content || '').trim().slice(0, 140);
    if (!cleanContent && !gifUrl && !musicTitle) {
      return res.status(400).json({ error: 'Agrega texto, música, foto o GIF a tu nota.' });
    }
    if (gifUrl && !validateSafeMediaUrl(String(gifUrl))) {
      return res.status(400).json({ error: 'URL de archivo multimedia inválida.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de audio inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada inválida.' });
    }

    const cleanGifUrl = gifUrl ? String(gifUrl).trim() : null;
    const resolvedMediaType: 'image' | 'gif' =
      mediaType === 'image'
        ? 'image'
        : mediaType === 'gif'
          ? 'gif'
          : cleanGifUrl && /\.(png|jpe?g|webp)(\?|$)/i.test(cleanGifUrl)
            ? 'image'
            : 'gif';

    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;
    const ttlHours = [1, 6, 12, 24].includes(Number(hours)) ? Number(hours) : 24;

    // Replace previous active note for this user
    await db.delete(notes).where(eq(notes.authorId, me.id));

    const [created] = await db
      .insert(notes)
      .values({
        authorId: me.id,
        content: cleanContent,
        bgColor: String(bgColor || 'lavender').slice(0, 32),
        textColor: String(textColor || '#1E1B2E').slice(0, 32),
        fontStyle: ['sans', 'serif', 'mono', 'script'].includes(String(fontStyle)) ? String(fontStyle) : 'sans',
        gifUrl: cleanGifUrl,
        mediaType: resolvedMediaType,
        musicTitle: musicTitle ? String(musicTitle).trim().slice(0, 120) : null,
        musicArtist: musicArtist ? String(musicArtist).trim().slice(0, 120) : null,
        musicPreviewUrl: musicPreviewUrl ? String(musicPreviewUrl).trim() : null,
        musicCoverUrl: musicCoverUrl ? String(musicCoverUrl).trim() : null,
        musicStartSec: startSec,
        musicDurationSec: durSec,
        expiresAt: new Date(Date.now() + ttlHours * 3600 * 1000),
      })
      .returning();

    res.status(201).json({ note: { ...created, author: toPublicUser(me) } });
  } catch (err) {
    console.error('Create note error:', err);
    res.status(500).json({ error: 'No se pudo publicar la nota.' });
  }
});

messagingRouter.delete('/notes/:id', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const noteId = Number(req.params.id);
    const [existing] = await db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Nota no encontrada.' });
    if (existing.authorId !== me.id) return res.status(403).json({ error: 'Sin permiso.' });
    await db.delete(notes).where(eq(notes.id, noteId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete note error:', err);
    res.status(500).json({ error: 'No se pudo eliminar la nota.' });
  }
});

messagingRouter.post('/notes/:id/reply', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const noteId = Number(req.params.id);
    const replyText = String(req.body?.content || '').trim().slice(0, 500);
    if (!replyText) return res.status(400).json({ error: 'Escribe una respuesta.' });

    const [note] = await db.select().from(notes).where(eq(notes.id, noteId)).limit(1);
    if (!note) return res.status(404).json({ error: 'Nota no encontrada.' });
    if (note.authorId === me.id) return res.status(400).json({ error: 'No puedes responder a tu propia nota.' });

    const [author] = await db.select().from(users).where(eq(users.id, note.authorId)).limit(1);
    if (!author || !author.allowNotesReplies) {
      return res.status(403).json({ error: 'Este usuario desactivó las respuestas en sus notas.' });
    }

    const a = Math.min(me.id, note.authorId);
    const b = Math.max(me.id, note.authorId);
    let [conv] = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.userAId, a), eq(conversations.userBId, b)))
      .limit(1);
    if (!conv) {
      [conv] = await db.insert(conversations).values({ userAId: a, userBId: b }).returning();
    }

    const notePreview = note.content || (note.musicTitle ? `🎵 ${note.musicTitle}` : 'Nota');
    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: conv.id,
        senderId: me.id,
        content: `Sobre tu nota "${notePreview.slice(0, 40)}": ${replyText}`,
        mediaType: 'text',
      })
      .returning();

    await db.update(conversations).set({ lastMessageAt: new Date() }).where(eq(conversations.id, conv.id));
    sendToUser(note.authorId, 'message:new', {
      conversationId: conv.id,
      message: msg,
      sender: toPublicUser(me),
    });

    await createNotification({
      recipientId: note.authorId,
      actorId: me.id,
      type: 'message',
      entityType: 'conversation',
      entityId: conv.id,
      message: `@${me.username} respondió a tu nota: "${replyText.slice(0, 60)}"`,
    });

    res.status(201).json({ ok: true, conversationId: conv.id });
  } catch (err) {
    console.error('Note reply error:', err);
    res.status(500).json({ error: 'No se pudo responder a la nota.' });
  }
});

// --- Notifications ---
messagingRouter.get('/notifications', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientId, me.id))
      .orderBy(desc(notifications.createdAt))
      .limit(60);

    const actorIds = [...new Set(rows.map((r) => r.actorId).filter((id): id is number => id !== null))];
    const actorRows = actorIds.length ? await db.select().from(users).where(inArray(users.id, actorIds)) : [];
    const actorMap = new Map(actorRows.map((a) => [a.id, toPublicUser(a)]));

    res.json({
      notifications: rows.map((r) => ({
        ...r,
        actor: r.actorId ? actorMap.get(r.actorId) || null : null,
      })),
    });
  } catch (err) {
    console.error('Notifications error:', err);
    res.status(500).json({ error: 'Error al cargar notificaciones.' });
  }
});

messagingRouter.post('/notifications/read-all', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    await db.update(notifications).set({ isRead: true }).where(eq(notifications.recipientId, me.id));
    res.json({ ok: true });
  } catch (err) {
    console.error('Read all notifications error:', err);
    res.status(500).json({ error: 'Error al marcar notificaciones.' });
  }
});

messagingRouter.post('/notifications/:id/read', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.recipientId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Read notification error:', err);
    res.status(500).json({ error: 'Error al marcar notificación.' });
  }
});

// --- Buzón CLOUW (Private User Submission) ---
messagingRouter.post('/mailbox', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    if (!checkRateLimit(`mailbox:${me.id}`, 8, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Has enviado varios mensajes al Buzón recientemente. Espera un poco.' });
    }

    const { isAnonymous, category, content } = req.body || {};
    const validCategories = ['opinion', 'suggestion', 'complaint', 'comment', 'report', 'idea'];
    if (!validCategories.includes(String(category))) {
      return res.status(400).json({ error: 'Categoría inválida.' });
    }
    const cleanContent = String(content || '').trim();
    if (cleanContent.length < 8 || cleanContent.length > 2000) {
      return res.status(400).json({ error: 'El mensaje debe tener entre 8 y 2000 caracteres.' });
    }

    const anon = Boolean(isAnonymous);
    const [created] = await db
      .insert(mailboxMessages)
      .values({
        isAnonymous: anon,
        senderId: anon ? null : me.id,
        category: String(category),
        content: cleanContent,
        status: 'pending',
      })
      .returning();

    // Separate audit reference for anti-abuse rate limiting only, never joined into admin mailbox UI
    await db.insert(mailboxAuditRefs).values({
      mailboxId: created.id,
      senderHash: hmacAudit(`user:${me.id}`),
    });

    const adminIds = await getAdminUserIds();
    for (const adminId of adminIds) {
      await createNotification({
        recipientId: adminId,
        actorId: anon ? null : me.id,
        type: 'official',
        entityType: 'mailbox',
        entityId: created.id,
        message: anon
          ? `Nuevo envío anónimo en Buzón CLOUW (${category}).`
          : `Nuevo envío de @${me.username} en Buzón CLOUW (${category}).`,
      });
    }

    res.status(201).json({
      ok: true,
      submission: {
        id: created.id,
        isAnonymous: created.isAnonymous,
        category: created.category,
        status: created.status,
        createdAt: created.createdAt,
      },
    });
  } catch (err) {
    console.error('Mailbox submit error:', err);
    res.status(500).json({ error: 'No se pudo enviar tu mensaje al Buzón CLOUW.' });
  }
});

messagingRouter.get('/mailbox/mine', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    // Only non-anonymous submissions belonging to the user themselves (anonymous submissions cannot be queried back by sender identity)
    const rows = await db
      .select({
        id: mailboxMessages.id,
        category: mailboxMessages.category,
        content: mailboxMessages.content,
        status: mailboxMessages.status,
        adminReply: mailboxMessages.adminReply,
        createdAt: mailboxMessages.createdAt,
        updatedAt: mailboxMessages.updatedAt,
      })
      .from(mailboxMessages)
      .where(and(eq(mailboxMessages.senderId, me.id), eq(mailboxMessages.isAnonymous, false)))
      .orderBy(desc(mailboxMessages.createdAt));

    res.json({ submissions: rows });
  } catch (err) {
    console.error('Mailbox mine error:', err);
    res.status(500).json({ error: 'No se pudieron cargar tus envíos.' });
  }
});
