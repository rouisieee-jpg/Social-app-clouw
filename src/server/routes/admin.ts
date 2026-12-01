import crypto from 'crypto';
import { Router } from 'express';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminLogs,
  appSettings,
  botInteractionBatches,
  botsConfig,
  comments,
  follows,
  highlightItems,
  highlights,
  inviteCodes,
  inviteRequests,
  mailboxMessages,
  notes,
  postLikes,
  posts,
  reports,
  reposts,
  stories,
  users,
  type PostMediaItem,
  type PostPhotoTag,
} from '../../db/schema.ts';
import { isEmailProviderConfigured, sendInviteCodeEmail } from '../email.ts';
import {
  type AuthenticatedRequest,
  createNotification,
  enrichPosts,
  extractHashtagsAndMentions,
  recalculatePostCounts,
  requireAdmin,
  requireAuth,
} from '../helpers.ts';
import {
  generateInviteCode,
  hashPassword,
  sanitizeHexColor,
  sanitizeProfileLinks,
  toPublicUser,
  validateSafeMediaUrl,
} from '../security.ts';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

const isBotOrOfficialFilter = or(eq(users.isBot, true), eq(users.isOfficial, true))!;

async function logAdminAction(
  adminUserId: number,
  action: string,
  targetType: string,
  targetId?: string,
  details?: string
) {
  await db.insert(adminLogs).values({
    adminUserId,
    action,
    targetType,
    targetId: targetId || null,
    details: details || null,
  });
}

// --- Overview & Stats ---
adminRouter.get('/overview', async (_req, res) => {
  try {
    const [
      usersCount,
      postsCount,
      draftsCount,
      pendingRequestsCount,
      pendingReportsCount,
      pendingMailboxCount,
      botsCount,
      officialCount,
    ] = await Promise.all([
      db.select({ count: sql<number>`COUNT(*)::int` }).from(users),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(posts).where(eq(posts.status, 'published')),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(posts).where(eq(posts.status, 'draft')),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(inviteRequests).where(eq(inviteRequests.status, 'pending')),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(reports).where(eq(reports.status, 'pending')),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(mailboxMessages).where(eq(mailboxMessages.status, 'pending')),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(users).where(eq(users.isBot, true)),
      db.select({ count: sql<number>`COUNT(*)::int` }).from(users).where(eq(users.isOfficial, true)),
    ]);
    const [accessSetting] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, 'allow_public_invite_requests'))
      .limit(1);

    res.json({
      stats: {
        totalUsers: usersCount[0]?.count || 0,
        publishedPosts: postsCount[0]?.count || 0,
        pendingDrafts: draftsCount[0]?.count || 0,
        pendingInviteRequests: pendingRequestsCount[0]?.count || 0,
        pendingReports: pendingReportsCount[0]?.count || 0,
        pendingMailbox: pendingMailboxCount[0]?.count || 0,
        botsCount: botsCount[0]?.count || 0,
        officialCount: officialCount[0]?.count || 0,
      },
      allowPublicInviteRequests: accessSetting ? accessSetting.value === 'true' : false,
      emailStatus: isEmailProviderConfigured(),
    });
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Error al cargar resumen administrativo.' });
  }
});

// --- Users & Verifications ---
adminRouter.get('/users', async (_req, res) => {
  try {
    const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
    const followerCounts = await db
      .select({
        userId: follows.followingId,
        count: sql<number>`COUNT(*)::int`,
      })
      .from(follows)
      .where(eq(follows.status, 'accepted'))
      .groupBy(follows.followingId);
    const fMap = new Map(followerCounts.map((f) => [f.userId, f.count]));

    res.json({
      users: allUsers.map((u) => ({
        ...toPublicUser(u),
        email: u.email,
        approvalStatus: u.approvalStatus,
        inviteCodeUsed: u.inviteCodeUsed,
        followersCount: (fMap.get(u.id) || 0) + Math.max(0, u.botFollowerBoost || 0),
      })),
    });
  } catch (err) {
    console.error('Admin users error:', err);
    res.status(500).json({ error: 'Error al cargar usuarios.' });
  }
});

adminRouter.patch('/users/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const targetId = Number(req.params.id);
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) return res.status(404).json({ error: 'Usuario no encontrado.' });

    if (target.role === 'owner' && me.id !== target.id) {
      return res.status(403).json({ error: 'No puedes modificar la cuenta de la propietaria.' });
    }

    const {
      accountStatus,
      approvalStatus,
      isVerified,
      verificationBadge,
      verificationCategory,
      role,
      isTestAccount,
    } = req.body || {};

    const updates: Partial<typeof users.$inferInsert> = {};
    if (accountStatus && ['active', 'pending', 'suspended', 'rejected'].includes(String(accountStatus))) {
      updates.accountStatus = String(accountStatus);
    }
    if (approvalStatus && ['approved', 'pending', 'rejected'].includes(String(approvalStatus))) {
      updates.approvalStatus = String(approvalStatus);
    }
    if (typeof isVerified === 'boolean') updates.isVerified = isVerified;
    if (verificationBadge && ['none', 'verified', 'official', 'bot', 'founder'].includes(String(verificationBadge))) {
      updates.verificationBadge = String(verificationBadge);
    }
    if (verificationCategory !== undefined) {
      updates.verificationCategory = String(verificationCategory).trim().slice(0, 60);
    }
    if (typeof isTestAccount === 'boolean') updates.isTestAccount = isTestAccount;
    if (role && ['user', 'admin', 'official', 'bot'].includes(String(role))) {
      if (me.role !== 'owner') {
        return res.status(403).json({ error: 'Solo la propietaria puede modificar roles administrativos.' });
      }
      updates.role = String(role);
    }

    const [updated] = await db.update(users).set(updates).where(eq(users.id, targetId)).returning();
    await logAdminAction(me.id, 'user_updated', 'user', String(targetId), JSON.stringify(updates));

    res.json({
      user: {
        ...toPublicUser(updated),
        email: updated.email,
        approvalStatus: updated.approvalStatus,
      },
    });
  } catch (err) {
    console.error('Admin update user error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el usuario.' });
  }
});

// --- Invite Codes & Invite Requests ---
adminRouter.get('/invites', async (_req, res) => {
  try {
    // Auto-expire past-due available codes
    await db
      .update(inviteCodes)
      .set({ status: 'expired' })
      .where(and(eq(inviteCodes.status, 'available'), sql`${inviteCodes.expiresAt} IS NOT NULL AND ${inviteCodes.expiresAt} < NOW()`));

    const [codes, requests, allUsers] = await Promise.all([
      db.select().from(inviteCodes).orderBy(desc(inviteCodes.createdAt)),
      db.select().from(inviteRequests).orderBy(desc(inviteRequests.createdAt)),
      db.select({ id: users.id, username: users.username, alias: users.alias }).from(users),
    ]);

    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    const codeMap = new Map(codes.map((c) => [c.id, c]));

    res.json({
      codes: codes.map((c) => ({
        ...c,
        usedBy: c.usedByUserId ? userMap.get(c.usedByUserId) || null : null,
      })),
      requests: requests.map((r) => ({
        ...r,
        generatedCode: r.generatedCodeId ? codeMap.get(r.generatedCodeId)?.code || null : null,
      })),
    });
  } catch (err) {
    console.error('Admin invites error:', err);
    res.status(500).json({ error: 'Error al cargar invitaciones.' });
  }
});

adminRouter.post('/invites/generate', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const count = Math.min(20, Math.max(1, Number(req.body?.count || 1)));
    const expiresInDays = req.body?.expiresInDays ? Number(req.body.expiresInDays) : null;
    const assignedEmail = req.body?.assignedEmail ? String(req.body.assignedEmail).trim().toLowerCase() : null;

    const expiresAt = expiresInDays && expiresInDays > 0 ? new Date(Date.now() + expiresInDays * 86400 * 1000) : null;
    const createdCodes: (typeof inviteCodes.$inferSelect)[] = [];

    for (let i = 0; i < count; i++) {
      const code = generateInviteCode();
      const [inserted] = await db
        .insert(inviteCodes)
        .values({
          code,
          status: 'available',
          createdByUserId: me.id,
          assignedEmail: count === 1 ? assignedEmail : null,
          expiresAt,
        })
        .returning();
      createdCodes.push(inserted);
    }

    await logAdminAction(me.id, 'invites_generated', 'invite_code', undefined, `Generados ${count} códigos`);
    res.status(201).json({ codes: createdCodes });
  } catch (err) {
    console.error('Generate invites error:', err);
    res.status(500).json({ error: 'No se pudieron generar códigos.' });
  }
});

adminRouter.post('/invites/:id/revoke', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const id = Number(req.params.id);
    const [existing] = await db.select().from(inviteCodes).where(eq(inviteCodes.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Código no encontrado.' });
    if (existing.status === 'used') return res.status(400).json({ error: 'Un código ya utilizado no puede revocarse.' });

    const [updated] = await db.update(inviteCodes).set({ status: 'revoked' }).where(eq(inviteCodes.id, id)).returning();
    await logAdminAction(me.id, 'invite_revoked', 'invite_code', String(id), existing.code);
    res.json({ code: updated });
  } catch (err) {
    console.error('Revoke invite error:', err);
    res.status(500).json({ error: 'No se pudo revocar el código.' });
  }
});

adminRouter.post('/invites/:id/send-email', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const id = Number(req.params.id);
    const toEmail = String(req.body?.email || '').trim().toLowerCase();
    const [codeRow] = await db.select().from(inviteCodes).where(eq(inviteCodes.id, id)).limit(1);
    if (!codeRow) return res.status(404).json({ error: 'Código no encontrado.' });
    const recipient = toEmail || codeRow.assignedEmail || '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      return res.status(400).json({ error: 'Indica un correo electrónico válido.' });
    }

    const result = await sendInviteCodeEmail(recipient, codeRow.code);
    if (!result.sent) {
      return res.status(503).json({
        error: result.error || 'No se pudo enviar el correo.',
        configured: result.configured,
      });
    }

    await db.update(inviteCodes).set({ assignedEmail: recipient }).where(eq(inviteCodes.id, id));
    await logAdminAction(me.id, 'invite_emailed', 'invite_code', String(id), `Enviado a ${recipient}`);
    res.json({ ok: true, provider: result.provider });
  } catch (err) {
    console.error('Send invite email error:', err);
    res.status(500).json({ error: 'Error al enviar el correo de invitación.' });
  }
});

adminRouter.post('/invite-requests/:id/review', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const reqId = Number(req.params.id);
    const { action, sendEmail: shouldEmail, expiresInDays } = req.body || {};
    const [invReq] = await db.select().from(inviteRequests).where(eq(inviteRequests.id, reqId)).limit(1);
    if (!invReq) return res.status(404).json({ error: 'Solicitud no encontrada.' });

    if (action === 'reject') {
      const [updated] = await db
        .update(inviteRequests)
        .set({ status: 'rejected', reviewedByUserId: me.id, reviewedAt: new Date() })
        .where(eq(inviteRequests.id, reqId))
        .returning();
      await logAdminAction(me.id, 'invite_request_rejected', 'invite_request', String(reqId), invReq.email);
      return res.json({ request: updated });
    }

    if (action !== 'approve') {
      return res.status(400).json({ error: 'Acción inválida.' });
    }

    const codeStr = generateInviteCode();
    const expiresAt = expiresInDays && Number(expiresInDays) > 0 ? new Date(Date.now() + Number(expiresInDays) * 86400 * 1000) : null;
    const [codeRow] = await db
      .insert(inviteCodes)
      .values({
        code: codeStr,
        status: 'available',
        createdByUserId: me.id,
        assignedEmail: invReq.email,
        expiresAt,
      })
      .returning();

    const [updatedReq] = await db
      .update(inviteRequests)
      .set({
        status: 'approved',
        generatedCodeId: codeRow.id,
        reviewedByUserId: me.id,
        reviewedAt: new Date(),
      })
      .where(eq(inviteRequests.id, reqId))
      .returning();

    let emailResult = null;
    if (shouldEmail) {
      emailResult = await sendInviteCodeEmail(invReq.email, codeStr, invReq.desiredUsername);
    }

    await logAdminAction(me.id, 'invite_request_approved', 'invite_request', String(reqId), `Código ${codeStr}`);
    res.json({ request: updatedReq, code: codeRow, emailResult });
  } catch (err) {
    console.error('Review invite request error:', err);
    res.status(500).json({ error: 'Error al revisar la solicitud.' });
  }
});

// --- Official Accounts ---
adminRouter.post('/official', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const { username, alias, bio, avatarUrl, category } = req.body || {};
    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'Usuario inválido (3–24 caracteres alfanuméricos).' });
    }
    if (avatarUrl && !validateSafeMediaUrl(String(avatarUrl))) {
      return res.status(400).json({ error: 'URL de avatar inválida.' });
    }

    const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
    if (dup) return res.status(409).json({ error: 'Ese usuario ya existe.' });

    const [created] = await db
      .insert(users)
      .values({
        uid: `official_${crypto.randomUUID()}`,
        username: cleanUsername,
        alias: String(alias || cleanUsername).trim().slice(0, 40),
        email: `${cleanUsername}@official.clouw.app`,
        passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
        dob: '2024-01-01',
        avatarUrl: avatarUrl ? String(avatarUrl).trim() : '',
        bio: String(bio || '').trim().slice(0, 300),
        role: 'official',
        accountStatus: 'active',
        approvalStatus: 'approved',
        isVerified: true,
        verificationBadge: 'official',
        verificationCategory: String(category || 'Cuenta Oficial').trim().slice(0, 60),
        isOfficial: true,
      })
      .returning();

    await logAdminAction(me.id, 'official_created', 'user', String(created.id), `@${cleanUsername}`);
    res.status(201).json({ official: toPublicUser(created) });
  } catch (err) {
    console.error('Create official account error:', err);
    res.status(500).json({ error: 'No se pudo crear la cuenta oficial.' });
  }
});

adminRouter.post('/official/:id/post', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const officialId = Number(req.params.id);
    const [target] = await db.select().from(users).where(and(eq(users.id, officialId), eq(users.isOfficial, true))).limit(1);
    if (!target) return res.status(404).json({ error: 'Cuenta oficial no encontrada.' });

    const { mediaUrl, mediaType, caption } = req.body || {};
    if (!mediaUrl || !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Imagen o video inválido.' });
    }

    const [created] = await db
      .insert(posts)
      .values({
        authorId: target.id,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: String(caption || '').trim().slice(0, 2200),
        status: 'published',
      })
      .returning();

    await logAdminAction(me.id, 'official_post_published', 'post', String(created.id), `@${target.username}`);
    res.status(201).json({ post: created });
  } catch (err) {
    console.error('Official post error:', err);
    res.status(500).json({ error: 'No se pudo publicar en la cuenta oficial.' });
  }
});

// --- Bots & Drafts Management ---
adminRouter.get('/bots', async (_req, res) => {
  try {
    const botUsers = await db
      .select()
      .from(users)
      .where(isBotOrOfficialFilter)
      .orderBy(desc(users.isOfficial), desc(users.createdAt));
    if (botUsers.length === 0) return res.json({ bots: [], drafts: [] });

    const botIds = botUsers.map((b) => b.id);
    const [configs, draftRows] = await Promise.all([
      db.select().from(botsConfig).where(inArray(botsConfig.userId, botIds)),
      db.select().from(posts).where(and(inArray(posts.authorId, botIds), eq(posts.status, 'draft'))).orderBy(desc(posts.createdAt)),
    ]);

    const cfgMap = new Map(configs.map((c) => [c.userId, c]));
    const botMap = new Map(botUsers.map((b) => [b.id, toPublicUser(b)]));

    res.json({
      bots: botUsers.map((b) => ({
        user: toPublicUser(b),
        config: cfgMap.get(b.id) || null,
      })),
      drafts: draftRows.map((d) => ({
        ...d,
        author: botMap.get(d.authorId) || null,
      })),
    });
  } catch (err) {
    console.error('List bots error:', err);
    res.status(500).json({ error: 'Error al cargar bots.' });
  }
});

adminRouter.post('/bots', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const {
      username,
      alias,
      avatarUrl,
      coverUrl,
      bio,
      category,
      purpose,
      behavior,
      autoReplyEnabled,
      autoReplyTemplate,
      isVerified,
    } = req.body || {};

    const cleanUsername = String(username || '').trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'El usuario del bot debe tener 3–24 caracteres alfanuméricos.' });
    }
    if (!category || !purpose || !behavior) {
      return res.status(400).json({ error: 'Categoría, función y comportamiento son obligatorios.' });
    }
    if (avatarUrl && !validateSafeMediaUrl(String(avatarUrl))) {
      return res.status(400).json({ error: 'URL de avatar inválida.' });
    }
    if (coverUrl && !validateSafeMediaUrl(String(coverUrl))) {
      return res.status(400).json({ error: 'URL de portada inválida.' });
    }

    const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
    if (dup) return res.status(409).json({ error: 'Ese nombre de usuario ya existe.' });

    const created = await db.transaction(async (tx) => {
      const [botUser] = await tx
        .insert(users)
        .values({
          uid: `bot_${crypto.randomUUID()}`,
          username: cleanUsername,
          alias: String(alias || cleanUsername).trim().slice(0, 40),
          email: `${cleanUsername}@bot.clouw.internal`,
          passwordHash: hashPassword(crypto.randomBytes(24).toString('hex')),
          dob: '2024-01-01',
          avatarUrl: avatarUrl ? String(avatarUrl).trim() : '',
          coverUrl: coverUrl ? String(coverUrl).trim() : '',
          bio: String(bio || '').trim().slice(0, 300),
          role: 'bot',
          accountStatus: 'active',
          approvalStatus: 'approved',
          isVerified: Boolean(isVerified),
          verificationBadge: isVerified ? 'bot' : 'none',
          verificationCategory: String(category).trim().slice(0, 60),
          isBot: true,
        })
        .returning();

      const [cfg] = await tx
        .insert(botsConfig)
        .values({
          userId: botUser.id,
          category: String(category).trim().slice(0, 60),
          purpose: String(purpose).trim().slice(0, 300),
          behavior: String(behavior).trim().slice(0, 500),
          autoReplyEnabled: Boolean(autoReplyEnabled),
          autoReplyTemplate: String(autoReplyTemplate || '').trim().slice(0, 500),
          isActive: true,
        })
        .returning();

      return { botUser, cfg };
    });

    await logAdminAction(me.id, 'bot_created', 'user', String(created.botUser.id), `@${cleanUsername}`);
    res.status(201).json({ user: toPublicUser(created.botUser), config: created.cfg });
  } catch (err) {
    console.error('Create bot error:', err);
    res.status(500).json({ error: 'No se pudo crear el bot.' });
  }
});

adminRouter.patch('/bots/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Cuenta bot/oficial no encontrada.' });

    const {
      username,
      alias,
      avatarUrl,
      coverUrl,
      bio,
      links,
      category,
      purpose,
      behavior,
      autoReplyEnabled,
      autoReplyTemplate,
      isActive,
      isVerified,
      verificationBadge,
      verificationCategory,
      profileAccentColor,
      profileTheme,
    } = req.body || {};

    const userUpdates: Partial<typeof users.$inferInsert> = {};
    if (username !== undefined) {
      const cleanUsername = String(username).trim().toLowerCase();
      if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
        return res.status(400).json({ error: 'El alias/usuario debe tener 3–24 caracteres (a-z, 0-9, _).' });
      }
      if (cleanUsername !== botUser.username) {
        const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
        if (dup) return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
        userUpdates.username = cleanUsername;
      }
    }
    if (alias !== undefined) {
      const cleanAlias = String(alias).trim().slice(0, 40);
      if (cleanAlias.length < 2) return res.status(400).json({ error: 'El nombre debe tener al menos 2 caracteres.' });
      userUpdates.alias = cleanAlias;
    }
    if (bio !== undefined) userUpdates.bio = String(bio).trim().slice(0, 300);
    if (links !== undefined) userUpdates.links = sanitizeProfileLinks(links);
    if (avatarUrl !== undefined) {
      if (avatarUrl && !validateSafeMediaUrl(String(avatarUrl))) {
        return res.status(400).json({ error: 'URL de avatar inválida.' });
      }
      userUpdates.avatarUrl = String(avatarUrl || '').trim();
    }
    if (coverUrl !== undefined) {
      if (coverUrl && !validateSafeMediaUrl(String(coverUrl))) {
        return res.status(400).json({ error: 'URL de portada inválida.' });
      }
      userUpdates.coverUrl = String(coverUrl || '').trim();
    }
    if (verificationCategory !== undefined) {
      userUpdates.verificationCategory = String(verificationCategory).trim().slice(0, 60);
    } else if (category !== undefined) {
      userUpdates.verificationCategory = String(category).trim().slice(0, 60);
    }
    if (verificationBadge && ['none', 'verified', 'official', 'bot', 'founder'].includes(String(verificationBadge))) {
      userUpdates.verificationBadge = String(verificationBadge);
      if (typeof isVerified !== 'boolean') {
        userUpdates.isVerified = verificationBadge !== 'none';
      }
    }
    if (typeof isVerified === 'boolean') {
      userUpdates.isVerified = isVerified;
      if (!verificationBadge) {
        userUpdates.verificationBadge = isVerified ? (botUser.isOfficial ? 'official' : 'bot') : 'none';
      }
    }
    if (profileAccentColor !== undefined) {
      userUpdates.profileAccentColor = sanitizeHexColor(profileAccentColor, botUser.profileAccentColor || '#8B7EC8');
    }
    if (profileTheme && ['default', 'lavender', 'sky', 'rose', 'midnight'].includes(String(profileTheme))) {
      userUpdates.profileTheme = String(profileTheme);
    }
    if (typeof isActive === 'boolean') {
      userUpdates.accountStatus = isActive ? 'active' : 'suspended';
    }

    if (Object.keys(userUpdates).length > 0) {
      await db.update(users).set(userUpdates).where(eq(users.id, botUserId));
    }

    const cfgUpdates: Partial<typeof botsConfig.$inferInsert> = {};
    if (category !== undefined) cfgUpdates.category = String(category).trim().slice(0, 60);
    if (purpose !== undefined) cfgUpdates.purpose = String(purpose).trim().slice(0, 300);
    if (behavior !== undefined) cfgUpdates.behavior = String(behavior).trim().slice(0, 500);
    if (typeof autoReplyEnabled === 'boolean') cfgUpdates.autoReplyEnabled = autoReplyEnabled;
    if (autoReplyTemplate !== undefined) cfgUpdates.autoReplyTemplate = String(autoReplyTemplate).trim().slice(0, 500);
    if (typeof isActive === 'boolean') cfgUpdates.isActive = isActive;

    if (Object.keys(cfgUpdates).length > 0) {
      const [existingCfg] = await db.select().from(botsConfig).where(eq(botsConfig.userId, botUserId)).limit(1);
      if (existingCfg) {
        await db.update(botsConfig).set(cfgUpdates).where(eq(botsConfig.userId, botUserId));
      } else {
        await db.insert(botsConfig).values({
          userId: botUserId,
          category: cfgUpdates.category || botUser.verificationCategory || 'Cuenta Oficial',
          purpose: cfgUpdates.purpose || 'Publicación y gestión editorial oficial en CLOUW.',
          behavior: cfgUpdates.behavior || 'Publicación controlada desde administración.',
          autoReplyEnabled: cfgUpdates.autoReplyEnabled ?? false,
          autoReplyTemplate: cfgUpdates.autoReplyTemplate ?? '',
          isActive: cfgUpdates.isActive ?? true,
        });
      }
    }

    const [updatedUser] = await db.select().from(users).where(eq(users.id, botUserId)).limit(1);
    const [updatedCfg] = await db.select().from(botsConfig).where(eq(botsConfig.userId, botUserId)).limit(1);

    await logAdminAction(me.id, 'bot_updated', 'user', String(botUserId));
    res.json({ ok: true, user: toPublicUser(updatedUser), config: updatedCfg || null });
  } catch (err) {
    console.error('Update bot error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el bot.' });
  }
});

adminRouter.delete('/bots/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [target] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!target) return res.status(404).json({ error: 'Bot no encontrado.' });
    if (target.role === 'owner' || target.username === 'clouw') {
      return res.status(403).json({ error: 'No se puede eliminar la cuenta principal de CLOUW.' });
    }
    await db.delete(users).where(eq(users.id, botUserId));
    await logAdminAction(me.id, 'bot_deleted', 'user', String(botUserId), `@${target.username}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete bot error:', err);
    res.status(500).json({ error: 'Error al eliminar el bot.' });
  }
});

function parseAdminPostMedia(mediaItemsRaw: unknown, fallbackUrl: unknown, fallbackType: unknown): PostMediaItem[] | null {
  if (Array.isArray(mediaItemsRaw) && mediaItemsRaw.length > 0) {
    const clean: PostMediaItem[] = [];
    for (const item of mediaItemsRaw.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const url = String((item as any).url || '').trim();
      if (!url || !validateSafeMediaUrl(url)) return null;
      clean.push({
        url,
        mediaType: (item as any).mediaType === 'video' ? 'video' : 'image',
        altText: String((item as any).altText || '').trim().slice(0, 300),
      });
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

function parseAdminPhotoTags(raw: unknown, maxMediaCount: number): PostPhotoTag[] {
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

adminRouter.get('/posts/recent', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const raw = await db
      .select()
      .from(posts)
      .where(eq(posts.status, 'published'))
      .orderBy(desc(posts.createdAt))
      .limit(35);
    const enriched = await enrichPosts(raw, me.id);
    res.json({ posts: enriched });
  } catch (err) {
    console.error('Admin recent posts error:', err);
    res.status(500).json({ error: 'Error al cargar publicaciones recientes.' });
  }
});

adminRouter.get('/bots/interactions', async (_req, res) => {
  try {
    const [botLikesRows, botFollowRows, logsRows] = await Promise.all([
      db
        .select()
        .from(postLikes)
        .where(eq(postLikes.isBotInteraction, true))
        .orderBy(desc(postLikes.createdAt))
        .limit(40),
      db
        .select()
        .from(follows)
        .where(eq(follows.isBotInteraction, true))
        .orderBy(desc(follows.createdAt))
        .limit(40),
      db
        .select()
        .from(adminLogs)
        .where(
          inArray(adminLogs.action, [
            'bot_follow_managed',
            'bot_follower_assigned',
            'bot_like_toggled',
            'bot_post_created',
            'bot_story_created',
            'bot_highlight_created',
            'bot_note_created',
          ])
        )
        .orderBy(desc(adminLogs.createdAt))
        .limit(50),
    ]);

    const userIds = new Set<number>();
    for (const l of botLikesRows) userIds.add(l.userId);
    for (const f of botFollowRows) {
      userIds.add(f.followerId);
      userIds.add(f.followingId);
    }
    const userList = userIds.size ? await db.select().from(users).where(inArray(users.id, [...userIds])) : [];
    const userMap = new Map(userList.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      botLikes: botLikesRows.map((l) => ({
        ...l,
        bot: userMap.get(l.userId) || null,
      })),
      botFollows: botFollowRows.map((f) => ({
        ...f,
        follower: userMap.get(f.followerId) || null,
        following: userMap.get(f.followingId) || null,
      })),
      logs: logsRows,
    });
  } catch (err) {
    console.error('Bot interactions log error:', err);
    res.status(500).json({ error: 'Error al cargar interacciones de bots.' });
  }
});

adminRouter.get('/bots/:id/content', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

    const [
      botPostsRaw,
      botStories,
      botHighlightsRaw,
      botNotes,
      followerRows,
      followingRows,
      likedRows,
      repostedRows,
      logsRows,
      cfgRows,
    ] = await Promise.all([
      db.select().from(posts).where(eq(posts.authorId, botUserId)).orderBy(desc(posts.createdAt)).limit(100),
      db.select().from(stories).where(eq(stories.authorId, botUserId)).orderBy(desc(stories.createdAt)).limit(60),
      db.select().from(highlights).where(eq(highlights.userId, botUserId)).orderBy(desc(highlights.createdAt)).limit(30),
      db.select().from(notes).where(eq(notes.authorId, botUserId)).orderBy(desc(notes.createdAt)).limit(20),
      db.select().from(follows).where(and(eq(follows.followingId, botUserId), eq(follows.status, 'accepted'))),
      db.select().from(follows).where(and(eq(follows.followerId, botUserId), eq(follows.status, 'accepted'))),
      db.select({ postId: postLikes.postId }).from(postLikes).where(eq(postLikes.userId, botUserId)),
      db.select({ postId: reposts.postId }).from(reposts).where(eq(reposts.userId, botUserId)),
      db.select().from(adminLogs).where(eq(adminLogs.targetId, String(botUserId))).orderBy(desc(adminLogs.createdAt)).limit(25),
      db.select().from(botsConfig).where(eq(botsConfig.userId, botUserId)).limit(1),
    ]);

    const botPosts = await enrichPosts(botPostsRaw, me.id);
    const botPostIds = botPostsRaw.map((p) => p.id);
    const botPostCommentsRaw = botPostIds.length
      ? await db.select().from(comments).where(inArray(comments.postId, botPostIds)).orderBy(desc(comments.createdAt)).limit(60)
      : [];

    const hlIds = botHighlightsRaw.map((h) => h.id);
    const hlItems = hlIds.length
      ? await db.select().from(highlightItems).where(inArray(highlightItems.highlightId, hlIds)).orderBy(asc(highlightItems.sortOrder))
      : [];
    const storyMap = new Map(botStories.map((s) => [s.id, s]));
    const postMap = new Map(botPostsRaw.map((p) => [p.id, p]));

    const relatedUserIds = [
      ...new Set([
        ...followerRows.map((f) => f.followerId),
        ...followingRows.map((f) => f.followingId),
        ...botPostCommentsRaw.map((c) => c.authorId),
      ]),
    ];
    const relatedUsers = relatedUserIds.length
      ? await db.select().from(users).where(inArray(users.id, relatedUserIds))
      : [];
    const relMap = new Map(relatedUsers.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      bot: toPublicUser(botUser),
      config: cfgRows[0] || null,
      posts: botPosts,
      stories: botStories,
      highlights: botHighlightsRaw.map((h) => ({
        ...h,
        stories: hlItems
          .filter((i) => i.highlightId === h.id)
          .map((i) => storyMap.get(i.storyId))
          .filter(Boolean),
      })),
      notes: botNotes,
      followers: followerRows.map((f) => ({
        ...relMap.get(f.followerId),
        isBotInteraction: f.isBotInteraction,
      })).filter((u) => Boolean(u.id)),
      following: followingRows.map((f) => ({
        ...relMap.get(f.followingId),
        isBotInteraction: f.isBotInteraction,
      })).filter((u) => Boolean(u.id)),
      likedPostIds: likedRows.map((l) => l.postId),
      repostedPostIds: repostedRows.map((r) => r.postId),
      postComments: botPostCommentsRaw.map((c) => ({
        ...c,
        author: relMap.get(c.authorId) || null,
        postCaption: postMap.get(c.postId)?.caption || '',
        postMediaUrl: postMap.get(c.postId)?.mediaUrl || '',
      })),
      botLogs: logsRows,
    });
  } catch (err) {
    console.error('Bot content error:', err);
    res.status(500).json({ error: 'Error al cargar el contenido del bot.' });
  }
});

adminRouter.post('/bots/:id/posts', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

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

    const cleanMedia = parseAdminPostMedia(mediaItems, mediaUrl, mediaType);
    if (!cleanMedia) {
      return res.status(400).json({ error: 'Imagen o video inválido.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de música inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada musical inválida.' });
    }

    const cleanCaption = String(caption || '').trim().slice(0, 4000);
    const cleanStatus = status === 'draft' ? 'draft' : 'published';
    const parsed = extractHashtagsAndMentions(cleanCaption, hashtags, mentions);
    const cleanTags = parseAdminPhotoTags(photoTags, cleanMedia.length);
    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [created] = await db
      .insert(posts)
      .values({
        authorId: botUserId,
        mediaUrl: cleanMedia[0].url,
        mediaType: cleanMedia[0].mediaType,
        mediaItems: cleanMedia,
        photoTags: cleanTags,
        caption: cleanCaption,
        location: String(location || '').trim().slice(0, 80),
        hashtags: parsed.hashtags,
        mentions: parsed.mentions,
        visibility: ['everyone', 'followers', 'close_friends'].includes(String(visibility)) ? String(visibility) : 'everyone',
        allowComments: allowComments !== false,
        allowReposts: allowReposts !== false,
        musicTitle: musicTitle ? String(musicTitle).trim().slice(0, 120) : null,
        musicArtist: musicArtist ? String(musicArtist).trim().slice(0, 120) : null,
        musicPreviewUrl: musicPreviewUrl ? String(musicPreviewUrl).trim() : null,
        musicCoverUrl: musicCoverUrl ? String(musicCoverUrl).trim() : null,
        musicStartSec: startSec,
        musicDurationSec: durSec,
        status: cleanStatus,
        isBotGenerated: true,
      })
      .returning();

    if (cleanStatus === 'published' && parsed.mentions.length > 0) {
      const targets = await db.select({ id: users.id }).from(users).where(inArray(users.username, parsed.mentions));
      for (const t of targets) {
        await createNotification({
          recipientId: t.id,
          actorId: botUser.id,
          type: 'mention',
          entityType: 'post',
          entityId: created.id,
          message: `@${botUser.username} te mencionó en una publicación.`,
        });
      }
    }

    await logAdminAction(me.id, 'bot_post_created', 'post', String(created.id), `@${botUser.username} (${cleanStatus})`);
    const [enriched] = await enrichPosts([created], me.id);
    res.status(201).json({ post: enriched });
  } catch (err) {
    console.error('Admin bot create post error:', err);
    res.status(500).json({ error: 'No se pudo crear la publicación del bot.' });
  }
});

adminRouter.patch('/posts/:postId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.postId);
    const [existing] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Publicación no encontrada.' });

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
    const updates: Partial<typeof posts.$inferInsert> = { updatedAt: new Date() };
    const nextCaption = caption !== undefined ? String(caption).trim().slice(0, 4000) : existing.caption;
    if (caption !== undefined) updates.caption = nextCaption;

    let mediaCount = Array.isArray(existing.mediaItems) && existing.mediaItems.length > 0 ? existing.mediaItems.length : 1;
    if (mediaItems !== undefined || mediaUrl !== undefined) {
      const cleanMedia = parseAdminPostMedia(mediaItems, mediaUrl, mediaType);
      if (!cleanMedia) {
        return res.status(400).json({ error: 'Imagen o video inválido.' });
      }
      updates.mediaUrl = cleanMedia[0].url;
      updates.mediaType = cleanMedia[0].mediaType;
      updates.mediaItems = cleanMedia;
      mediaCount = cleanMedia.length;
    }
    if (photoTags !== undefined) {
      updates.photoTags = parseAdminPhotoTags(photoTags, mediaCount);
    }
    if (location !== undefined) updates.location = String(location || '').trim().slice(0, 80);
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
    if (status && ['published', 'draft', 'archived'].includes(String(status))) {
      updates.status = String(status);
      if (existing.status === 'draft' && status === 'published') updates.createdAt = new Date();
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
    if (musicStartSec !== undefined) updates.musicStartSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    if (musicDurationSec !== undefined) updates.musicDurationSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [updated] = await db.update(posts).set(updates).where(eq(posts.id, postId)).returning();
    await logAdminAction(me.id, 'admin_post_edited', 'post', String(postId));
    const [enriched] = await enrichPosts([updated], me.id);
    res.json({ post: enriched });
  } catch (err) {
    console.error('Admin edit post error:', err);
    res.status(500).json({ error: 'No se pudo editar la publicación.' });
  }
});

adminRouter.delete('/posts/:postId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const postId = Number(req.params.postId);
    await db.delete(posts).where(eq(posts.id, postId));
    await logAdminAction(me.id, 'admin_post_deleted', 'post', String(postId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete post error:', err);
    res.status(500).json({ error: 'No se pudo eliminar la publicación.' });
  }
});

adminRouter.post('/bots/:id/stories', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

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
      return res.status(400).json({ error: 'Selecciona una foto o video válido para la historia.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de audio inválida.' });
    }
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) {
      return res.status(400).json({ error: 'URL de portada inválida.' });
    }

    const cleanMentions: string[] = Array.isArray(mentions)
      ? [...new Set(mentions.map((m) => String(m).trim().toLowerCase().replace(/^@/, '')).filter((m) => /^[a-z0-9_]{3,24}$/.test(m)))].slice(0, 10)
      : [];
    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;
    const ttlHours = [6, 12, 24, 48].includes(Number(hours)) ? Number(hours) : 24;

    const [created] = await db
      .insert(stories)
      .values({
        authorId: botUserId,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        caption: String(caption || '').trim().slice(0, 300),
        location: String(location || '').trim().slice(0, 80),
        hashtags: String(hashtags || '').trim().slice(0, 140),
        mentions: cleanMentions,
        visibility: visibility === 'close_friends' ? 'close_friends' : 'followers',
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

    await logAdminAction(me.id, 'bot_story_created', 'story', String(created.id), `@${botUser.username}`);
    res.status(201).json({ story: created });
  } catch (err) {
    console.error('Admin bot story error:', err);
    res.status(500).json({ error: 'No se pudo crear la historia del bot.' });
  }
});

adminRouter.delete('/stories/:storyId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const storyId = Number(req.params.storyId);
    await db.delete(stories).where(eq(stories.id, storyId));
    await logAdminAction(me.id, 'admin_story_deleted', 'story', String(storyId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete story error:', err);
    res.status(500).json({ error: 'No se pudo eliminar la historia.' });
  }
});

adminRouter.post('/bots/:id/highlights', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

    const {
      title,
      coverUrl,
      storyIds,
      visibility,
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
      return res.status(400).json({ error: 'Selecciona una portada válida.' });
    }
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) {
      return res.status(400).json({ error: 'URL de audio inválida.' });
    }

    const startSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    const durSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [created] = await db
      .insert(highlights)
      .values({
        userId: botUserId,
        title: cleanTitle,
        coverUrl: String(coverUrl).trim(),
        visibility: ['public', 'close_friends', 'custom'].includes(String(visibility)) ? String(visibility) : 'public',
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
      ? await db.select({ id: stories.id }).from(stories).where(and(eq(stories.authorId, botUserId), inArray(stories.id, rawIds)))
      : [];
    const ownedSet = new Set(ownedRows.map((s) => s.id));
    const cleanIds = rawIds.filter((id) => ownedSet.has(id));
    for (let i = 0; i < cleanIds.length; i++) {
      await db.insert(highlightItems).values({ highlightId: created.id, storyId: cleanIds[i], sortOrder: i }).onConflictDoNothing();
    }

    await logAdminAction(me.id, 'bot_highlight_created', 'highlight', String(created.id), `@${botUser.username}`);
    res.status(201).json({ highlight: created });
  } catch (err) {
    console.error('Admin bot create highlight error:', err);
    res.status(500).json({ error: 'No se pudo crear el destacado del bot.' });
  }
});

adminRouter.patch('/highlights/:highlightId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const highlightId = Number(req.params.highlightId);
    const [existing] = await db.select().from(highlights).where(eq(highlights.id, highlightId)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Destacado no encontrado.' });

    const {
      title,
      coverUrl,
      visibility,
      storyIds,
      musicTitle,
      musicArtist,
      musicPreviewUrl,
      musicCoverUrl,
      musicStartSec,
      musicDurationSec,
    } = req.body || {};

    const updates: Partial<typeof highlights.$inferInsert> = {};
    if (title !== undefined) {
      const cleanTitle = String(title).trim().slice(0, 40);
      if (!cleanTitle) return res.status(400).json({ error: 'El destacado necesita un nombre.' });
      updates.title = cleanTitle;
    }
    if (coverUrl !== undefined) {
      if (!coverUrl || !validateSafeMediaUrl(String(coverUrl))) {
        return res.status(400).json({ error: 'Portada de destacado inválida.' });
      }
      updates.coverUrl = String(coverUrl).trim();
    }
    if (visibility && ['public', 'close_friends', 'custom'].includes(String(visibility))) {
      updates.visibility = String(visibility);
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
    if (musicStartSec !== undefined) updates.musicStartSec = Math.max(0, Math.min(25, Math.round(Number(musicStartSec || 0))));
    if (musicDurationSec !== undefined) updates.musicDurationSec = [5, 10, 15, 30].includes(Number(musicDurationSec)) ? Number(musicDurationSec) : 15;

    const [updated] = Object.keys(updates).length
      ? await db.update(highlights).set(updates).where(eq(highlights.id, highlightId)).returning()
      : [existing];

    if (Array.isArray(storyIds)) {
      await db.delete(highlightItems).where(eq(highlightItems.highlightId, highlightId));
      const rawIds = storyIds.map(Number).filter((n) => !Number.isNaN(n));
      const ownedRows = rawIds.length
        ? await db.select({ id: stories.id }).from(stories).where(and(eq(stories.authorId, existing.userId), inArray(stories.id, rawIds)))
        : [];
      const ownedSet = new Set(ownedRows.map((s) => s.id));
      const cleanIds = rawIds.filter((id) => ownedSet.has(id));
      for (let i = 0; i < cleanIds.length; i++) {
        await db.insert(highlightItems).values({ highlightId, storyId: cleanIds[i], sortOrder: i }).onConflictDoNothing();
      }
    }

    await logAdminAction(me.id, 'admin_highlight_edited', 'highlight', String(highlightId));
    res.json({ highlight: updated });
  } catch (err) {
    console.error('Admin edit highlight error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el destacado.' });
  }
});

adminRouter.delete('/highlights/:highlightId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const highlightId = Number(req.params.highlightId);
    await db.delete(highlights).where(eq(highlights.id, highlightId));
    await logAdminAction(me.id, 'admin_highlight_deleted', 'highlight', String(highlightId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete highlight error:', err);
    res.status(500).json({ error: 'No se pudo eliminar el destacado.' });
  }
});

adminRouter.post('/bots/:id/notes', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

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
      return res.status(400).json({ error: 'Agrega texto, foto, GIF o música a la nota del bot.' });
    }
    if (gifUrl && !validateSafeMediaUrl(String(gifUrl))) return res.status(400).json({ error: 'URL de archivo inválida.' });
    if (musicPreviewUrl && !validateSafeMediaUrl(String(musicPreviewUrl))) return res.status(400).json({ error: 'URL de audio inválida.' });
    if (musicCoverUrl && !validateSafeMediaUrl(String(musicCoverUrl))) return res.status(400).json({ error: 'URL de portada inválida.' });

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

    await db.delete(notes).where(eq(notes.authorId, botUserId));

    const [created] = await db
      .insert(notes)
      .values({
        authorId: botUserId,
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

    await logAdminAction(me.id, 'bot_note_created', 'note', String(created.id), `@${botUser.username}`);
    res.status(201).json({ note: created });
  } catch (err) {
    console.error('Admin bot note error:', err);
    res.status(500).json({ error: 'No se pudo publicar la nota del bot.' });
  }
});

adminRouter.delete('/notes/:noteId', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const noteId = Number(req.params.noteId);
    await db.delete(notes).where(eq(notes.id, noteId));
    await logAdminAction(me.id, 'admin_note_deleted', 'note', String(noteId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin delete note error:', err);
    res.status(500).json({ error: 'No se pudo eliminar la nota.' });
  }
});

adminRouter.post('/bots/:id/generate-draft', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botUserId = Number(req.params.id);
    const [botUser] = await db.select().from(users).where(and(eq(users.id, botUserId), isBotOrOfficialFilter)).limit(1);
    if (!botUser) return res.status(404).json({ error: 'Bot no encontrado.' });

    const { mediaUrl, mediaType, caption, scheduledFor } = req.body || {};
    if (!mediaUrl || !validateSafeMediaUrl(String(mediaUrl))) {
      return res.status(400).json({ error: 'Imagen o video inválido.' });
    }

    // All bot-generated posts MUST remain as draft requiring explicit admin approval
    const [draft] = await db
      .insert(posts)
      .values({
        authorId: botUserId,
        mediaUrl: String(mediaUrl).trim(),
        mediaType: mediaType === 'video' ? 'video' : 'image',
        mediaItems: [{ url: String(mediaUrl).trim(), mediaType: mediaType === 'video' ? 'video' : 'image', altText: '' }],
        caption: String(caption || '').trim().slice(0, 4000),
        status: 'draft',
        isBotGenerated: true,
        scheduledFor: scheduledFor ? new Date(String(scheduledFor)) : null,
      })
      .returning();

    await logAdminAction(me.id, 'bot_draft_created', 'post', String(draft.id), `@${botUser.username}`);
    res.status(201).json({ draft });
  } catch (err) {
    console.error('Bot draft error:', err);
    res.status(500).json({ error: 'No se pudo crear el borrador del bot.' });
  }
});

adminRouter.post('/drafts/:id/publish', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const draftId = Number(req.params.id);
    const [updated] = await db
      .update(posts)
      .set({ status: 'published', createdAt: new Date(), updatedAt: new Date() })
      .where(and(eq(posts.id, draftId), eq(posts.status, 'draft')))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Borrador no encontrado.' });
    await logAdminAction(me.id, 'draft_published', 'post', String(draftId));
    res.json({ post: updated });
  } catch (err) {
    console.error('Publish draft error:', err);
    res.status(500).json({ error: 'No se pudo aprobar y publicar el borrador.' });
  }
});

adminRouter.delete('/drafts/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const draftId = Number(req.params.id);
    await db.delete(posts).where(and(eq(posts.id, draftId), eq(posts.status, 'draft')));
    await logAdminAction(me.id, 'draft_deleted', 'post', String(draftId));
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete draft error:', err);
    res.status(500).json({ error: 'No se pudo descartar el borrador.' });
  }
});

adminRouter.post('/bots/:id/follow-manage', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botId = Number(req.params.id);
    const targetUserId = Number(req.body?.targetUserId);
    const action = req.body?.action;

    const [bot] = await db.select().from(users).where(and(eq(users.id, botId), isBotOrOfficialFilter)).limit(1);
    if (!bot) return res.status(404).json({ error: 'Bot no encontrado.' });
    if (!targetUserId || targetUserId === botId) return res.status(400).json({ error: 'Usuario objetivo inválido.' });

    if (action === 'follow') {
      await db
        .insert(follows)
        .values({ followerId: botId, followingId: targetUserId, status: 'accepted', isBotInteraction: true })
        .onConflictDoNothing();
    } else if (action === 'unfollow') {
      await db.delete(follows).where(and(eq(follows.followerId, botId), eq(follows.followingId, targetUserId)));
    }
    await logAdminAction(me.id, 'bot_follow_managed', 'user', String(botId), `Automatizado: @${bot.username} ${action} -> #${targetUserId}`);
    res.json({ ok: true });
  } catch (err) {
    console.error('Bot follow manage error:', err);
    res.status(500).json({ error: 'Error al gestionar seguimiento del bot.' });
  }
});

adminRouter.post('/bots/:id/assign-follower', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botId = Number(req.params.id);
    const { followerBotId, targetUserId, action } = req.body || {};
    const [bot] = await db.select().from(users).where(and(eq(users.id, botId), isBotOrOfficialFilter)).limit(1);
    if (!bot) return res.status(404).json({ error: 'Bot no encontrado.' });

    const actualFollowerId = followerBotId ? Number(followerBotId) : botId;
    const actualTargetId = targetUserId ? Number(targetUserId) : botId;
    if (!actualFollowerId || !actualTargetId || actualFollowerId === actualTargetId) {
      return res.status(400).json({ error: 'Selección inválida.' });
    }

    if (action === 'remove') {
      await db.delete(follows).where(and(eq(follows.followerId, actualFollowerId), eq(follows.followingId, actualTargetId)));
    } else {
      await db
        .insert(follows)
        .values({ followerId: actualFollowerId, followingId: actualTargetId, status: 'accepted', isBotInteraction: true })
        .onConflictDoNothing();
    }

    await logAdminAction(
      me.id,
      'bot_follower_assigned',
      'user',
      String(actualTargetId),
      `Automatizado: #${actualFollowerId} ${action === 'remove' ? 'dejó de seguir a' : 'sigue a'} #${actualTargetId}`
    );
    res.json({ ok: true });
  } catch (err) {
    console.error('Assign bot follower error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el seguidor automatizado.' });
  }
});

adminRouter.post('/bots/:id/likes', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botId = Number(req.params.id);
    const postId = Number(req.body?.postId);
    const [bot] = await db.select().from(users).where(and(eq(users.id, botId), isBotOrOfficialFilter)).limit(1);
    if (!bot) return res.status(404).json({ error: 'Bot no encontrado.' });
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });

    const [existing] = await db
      .select()
      .from(postLikes)
      .where(and(eq(postLikes.postId, postId), eq(postLikes.userId, botId)))
      .limit(1);

    let liked = false;
    if (existing) {
      await db.delete(postLikes).where(eq(postLikes.id, existing.id));
      liked = false;
    } else {
      await db
        .insert(postLikes)
        .values({ postId, userId: botId, isBotInteraction: true })
        .onConflictDoNothing();
      liked = true;
    }

    await recalculatePostCounts(postId);
    const [updated] = await db.select({ likesCount: posts.likesCount }).from(posts).where(eq(posts.id, postId)).limit(1);
    await logAdminAction(
      me.id,
      'bot_like_toggled',
      'post',
      String(postId),
      `Automatizado: @${bot.username} ${liked ? 'dio me gusta' : 'quitó me gusta'} en post #${postId}`
    );
    res.json({ liked, likesCount: updated?.likesCount ?? 0 });
  } catch (err) {
    console.error('Bot like error:', err);
    res.status(500).json({ error: 'No se pudo registrar el me gusta del bot.' });
  }
});

adminRouter.post('/bots/:id/reposts', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botId = Number(req.params.id);
    const postId = Number(req.body?.postId);
    const [bot] = await db.select().from(users).where(and(eq(users.id, botId), isBotOrOfficialFilter)).limit(1);
    if (!bot) return res.status(404).json({ error: 'Bot no encontrado.' });
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });

    const [existing] = await db
      .select()
      .from(reposts)
      .where(and(eq(reposts.postId, postId), eq(reposts.userId, botId)))
      .limit(1);

    let reposted = false;
    if (existing) {
      await db.delete(reposts).where(eq(reposts.id, existing.id));
      reposted = false;
    } else {
      await db
        .insert(reposts)
        .values({ postId, userId: botId, isBotInteraction: true })
        .onConflictDoNothing();
      reposted = true;
      await createNotification({
        recipientId: post.authorId,
        actorId: bot.id,
        type: 'repost',
        entityType: 'post',
        entityId: post.id,
        message: `@${bot.username} reposteó tu publicación.`,
      });
    }

    await recalculatePostCounts(postId);
    const [updated] = await db.select({ repostsCount: posts.repostsCount }).from(posts).where(eq(posts.id, postId)).limit(1);
    await logAdminAction(
      me.id,
      'bot_repost_toggled',
      'post',
      String(postId),
      `Automatizado: @${bot.username} ${reposted ? 'reposteó' : 'quitó repost'} en post #${postId}`
    );
    res.json({ reposted, repostsCount: updated?.repostsCount ?? 0 });
  } catch (err) {
    console.error('Bot repost error:', err);
    res.status(500).json({ error: 'No se pudo registrar el repost del bot.' });
  }
});

adminRouter.post('/bots/:id/comments', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const botId = Number(req.params.id);
    const postId = Number(req.body?.postId);
    const parentCommentId = req.body?.parentCommentId ? Number(req.body.parentCommentId) : null;
    const cleanContent = String(req.body?.content || '').trim().slice(0, 1000);

    const [bot] = await db.select().from(users).where(and(eq(users.id, botId), isBotOrOfficialFilter)).limit(1);
    if (!bot) return res.status(404).json({ error: 'Bot no encontrado.' });
    const [post] = await db.select().from(posts).where(eq(posts.id, postId)).limit(1);
    if (!post) return res.status(404).json({ error: 'Publicación no encontrada.' });
    if (!cleanContent) return res.status(400).json({ error: 'Escribe un comentario para publicar como el bot.' });

    let parentCommentAuthorId: number | null = null;
    if (parentCommentId) {
      const [parentRow] = await db
        .select()
        .from(comments)
        .where(and(eq(comments.id, parentCommentId), eq(comments.postId, postId)))
        .limit(1);
      if (!parentRow) return res.status(404).json({ error: 'Comentario padre no encontrado.' });
      parentCommentAuthorId = parentRow.authorId;
    }

    const [created] = await db
      .insert(comments)
      .values({
        postId,
        authorId: botId,
        parentCommentId,
        content: cleanContent,
      })
      .returning();

    await recalculatePostCounts(postId);
    if (parentCommentAuthorId && parentCommentAuthorId !== botId) {
      await createNotification({
        recipientId: parentCommentAuthorId,
        actorId: botId,
        type: 'reply',
        entityType: 'post',
        entityId: postId,
        message: `@${bot.username} respondió a tu comentario.`,
      });
    } else if (post.authorId !== botId) {
      await createNotification({
        recipientId: post.authorId,
        actorId: botId,
        type: 'comment',
        entityType: 'post',
        entityId: postId,
        message: `@${bot.username} comentó tu publicación.`,
      });
    }

    await logAdminAction(
      me.id,
      'bot_comment_created',
      'post',
      String(postId),
      `@${bot.username} comentó en post #${postId}`
    );
    res.status(201).json({ comment: { ...created, author: toPublicUser(bot) } });
  } catch (err) {
    console.error('Bot comment error:', err);
    res.status(500).json({ error: 'No se pudo comentar con el bot.' });
  }
});

// --- Interacciones BOT (Seguidores, Likes, Reposts + Historial y Revertir) ---
adminRouter.get('/users/:userId/posts', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const userId = Number(req.params.userId);
    const raw = await db
      .select()
      .from(posts)
      .where(and(eq(posts.authorId, userId), eq(posts.status, 'published')))
      .orderBy(desc(posts.createdAt))
      .limit(50);
    const enriched = await enrichPosts(raw, me.id);
    res.json({ posts: enriched });
  } catch (err) {
    console.error('Admin user posts error:', err);
    res.status(500).json({ error: 'Error al cargar publicaciones del usuario.' });
  }
});

adminRouter.get('/posts/:postId/bot-interactions', async (_req, res) => {
  try {
    const postId = Number(_req.params.postId);
    const [[postRow], botUsers, likeRows, repostRows] = await Promise.all([
      db.select().from(posts).where(eq(posts.id, postId)).limit(1),
      db.select().from(users).where(isBotOrOfficialFilter),
      db.select({ userId: postLikes.userId }).from(postLikes).where(eq(postLikes.postId, postId)),
      db.select({ userId: reposts.userId }).from(reposts).where(eq(reposts.postId, postId)),
    ]);
    const botMap = new Map(botUsers.map((b) => [b.id, toPublicUser(b)]));
    const likedBotIds = likeRows.map((l) => l.userId).filter((id) => botMap.has(id));
    const repostedBotIds = repostRows.map((r) => r.userId).filter((id) => botMap.has(id));
    res.json({
      likedBotIds,
      repostedBotIds,
      likedByBots: likedBotIds.map((id) => botMap.get(id)!).filter(Boolean),
      repostedByBots: repostedBotIds.map((id) => botMap.get(id)!).filter(Boolean),
      likesCount: postRow?.likesCount ?? 0,
      repostsCount: postRow?.repostsCount ?? 0,
      botLikesBoost: postRow?.botLikesBoost ?? 0,
      botRepostsBoost: postRow?.botRepostsBoost ?? 0,
      bots: botUsers.map((b) => toPublicUser(b)),
    });
  } catch (err) {
    console.error('Post bot interactions error:', err);
    res.status(500).json({ error: 'Error al inspeccionar interacciones del post.' });
  }
});

adminRouter.post('/bot-interactions/execute', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const body = req.body || {};
    const actionType = String(body.actionType || body.interactionType || '');
    const mode = String(body.mode || '');
    const targetUserId = body.targetUserId;
    const targetPostId = body.targetPostId ?? body.postId;
    const botIds = body.botIds;
    const count = body.count;

    if (!['follow', 'like', 'repost'].includes(actionType)) {
      return res.status(400).json({ error: 'Tipo de interacción inválido.' });
    }
    if (!['add', 'remove'].includes(mode)) {
      return res.status(400).json({ error: 'Modo de acción inválido.' });
    }

    const allBotAccounts = await db
      .select()
      .from(users)
      .where(and(isBotOrOfficialFilter, eq(users.accountStatus, 'active')))
      .orderBy(asc(users.id));

    const validBotMap = new Map(allBotAccounts.map((b) => [b.id, b]));
    const requestedExplicitIds = Array.isArray(botIds)
      ? [...new Set(botIds.map(Number).filter((id) => validBotMap.has(id)))]
      : [];

    const requestedCount = count !== undefined && count !== null && Number(count) > 0
      ? Math.min(100000, Math.floor(Number(count)))
      : 0;

    let resolvedTargetUserId: number | null = targetUserId ? Number(targetUserId) : null;
    let resolvedTargetPostId: number | null = targetPostId ? Number(targetPostId) : null;
    let targetUserRow: typeof users.$inferSelect | null = null;
    let targetPostRow: typeof posts.$inferSelect | null = null;

    if (actionType === 'follow') {
      if (!resolvedTargetUserId) {
        return res.status(400).json({ error: 'Selecciona un usuario objetivo para los seguidores.' });
      }
      const [uRow] = await db.select().from(users).where(eq(users.id, resolvedTargetUserId)).limit(1);
      if (!uRow) return res.status(404).json({ error: 'Usuario objetivo no encontrado.' });
      targetUserRow = uRow;
    } else {
      if (!resolvedTargetPostId) {
        return res.status(400).json({ error: 'Selecciona una publicación objetivo.' });
      }
      const [postRow] = await db.select().from(posts).where(eq(posts.id, resolvedTargetPostId)).limit(1);
      if (!postRow) return res.status(404).json({ error: 'Publicación no encontrada.' });
      targetPostRow = postRow;
      resolvedTargetUserId = postRow.authorId;
    }

    const candidateBotIds: number[] = [];
    const seen = new Set<number>();
    for (const id of requestedExplicitIds) {
      if (actionType === 'follow' && id === resolvedTargetUserId) continue;
      if (!seen.has(id)) {
        seen.add(id);
        candidateBotIds.push(id);
      }
    }
    if (requestedCount > candidateBotIds.length) {
      for (const b of allBotAccounts) {
        if (actionType === 'follow' && b.id === resolvedTargetUserId) continue;
        if (!seen.has(b.id)) {
          seen.add(b.id);
          candidateBotIds.push(b.id);
        }
      }
    }

    if (candidateBotIds.length === 0 && requestedCount <= 0) {
      return res.status(400).json({ error: 'Selecciona al menos un bot o ingresa una cantidad válida.' });
    }

    const maxRealToApply = requestedCount > 0 ? requestedCount : candidateBotIds.length;
    const affectedBotIds: number[] = [];

    if (candidateBotIds.length > 0) {
      if (actionType === 'follow' && resolvedTargetUserId) {
        const existingRows = await db
          .select({ followerId: follows.followerId })
          .from(follows)
          .where(and(eq(follows.followingId, resolvedTargetUserId), inArray(follows.followerId, candidateBotIds)));
        const existingSet = new Set(existingRows.map((r) => r.followerId));

        for (const botId of candidateBotIds) {
          if (affectedBotIds.length >= maxRealToApply) break;
          if (mode === 'add') {
            if (existingSet.has(botId)) continue;
            await db
              .insert(follows)
              .values({ followerId: botId, followingId: resolvedTargetUserId, status: 'accepted', isBotInteraction: true })
              .onConflictDoNothing();
            affectedBotIds.push(botId);
          } else {
            if (!existingSet.has(botId)) continue;
            await db
              .delete(follows)
              .where(and(eq(follows.followerId, botId), eq(follows.followingId, resolvedTargetUserId)));
            affectedBotIds.push(botId);
          }
        }
      } else if (actionType === 'like' && resolvedTargetPostId) {
        const existingRows = await db
          .select({ userId: postLikes.userId })
          .from(postLikes)
          .where(and(eq(postLikes.postId, resolvedTargetPostId), inArray(postLikes.userId, candidateBotIds)));
        const existingSet = new Set(existingRows.map((r) => r.userId));

        for (const botId of candidateBotIds) {
          if (affectedBotIds.length >= maxRealToApply) break;
          if (mode === 'add') {
            if (existingSet.has(botId)) continue;
            await db
              .insert(postLikes)
              .values({ postId: resolvedTargetPostId, userId: botId, isBotInteraction: true })
              .onConflictDoNothing();
            affectedBotIds.push(botId);
          } else {
            if (!existingSet.has(botId)) continue;
            await db
              .delete(postLikes)
              .where(and(eq(postLikes.postId, resolvedTargetPostId), eq(postLikes.userId, botId)));
            affectedBotIds.push(botId);
          }
        }
      } else if (actionType === 'repost' && resolvedTargetPostId) {
        const existingRows = await db
          .select({ userId: reposts.userId })
          .from(reposts)
          .where(and(eq(reposts.postId, resolvedTargetPostId), inArray(reposts.userId, candidateBotIds)));
        const existingSet = new Set(existingRows.map((r) => r.userId));

        for (const botId of candidateBotIds) {
          if (affectedBotIds.length >= maxRealToApply) break;
          if (mode === 'add') {
            if (existingSet.has(botId)) continue;
            await db
              .insert(reposts)
              .values({ postId: resolvedTargetPostId, userId: botId, isBotInteraction: true })
              .onConflictDoNothing();
            affectedBotIds.push(botId);
          } else {
            if (!existingSet.has(botId)) continue;
            await db
              .delete(reposts)
              .where(and(eq(reposts.postId, resolvedTargetPostId), eq(reposts.userId, botId)));
            affectedBotIds.push(botId);
          }
        }
      }
    }

    // Apply numeric overflow boost when requestedCount exceeds eligible real bots
    let boostDelta = 0;
    const remaining = requestedCount > 0 ? Math.max(0, requestedCount - affectedBotIds.length) : 0;
    if (remaining > 0) {
      if (actionType === 'follow' && resolvedTargetUserId && targetUserRow) {
        if (mode === 'add') {
          boostDelta = remaining;
          await db
            .update(users)
            .set({ botFollowerBoost: sql`GREATEST(0, COALESCE(bot_follower_boost, 0) + ${boostDelta})` })
            .where(eq(users.id, resolvedTargetUserId));
        } else {
          boostDelta = Math.min(remaining, Math.max(0, targetUserRow.botFollowerBoost || 0));
          if (boostDelta > 0) {
            await db
              .update(users)
              .set({ botFollowerBoost: sql`GREATEST(0, COALESCE(bot_follower_boost, 0) - ${boostDelta})` })
              .where(eq(users.id, resolvedTargetUserId));
          }
        }
      } else if (actionType === 'like' && resolvedTargetPostId && targetPostRow) {
        if (mode === 'add') {
          boostDelta = remaining;
          await db
            .update(posts)
            .set({ botLikesBoost: sql`GREATEST(0, COALESCE(bot_likes_boost, 0) + ${boostDelta})` })
            .where(eq(posts.id, resolvedTargetPostId));
        } else {
          boostDelta = Math.min(remaining, Math.max(0, targetPostRow.botLikesBoost || 0));
          if (boostDelta > 0) {
            await db
              .update(posts)
              .set({ botLikesBoost: sql`GREATEST(0, COALESCE(bot_likes_boost, 0) - ${boostDelta})` })
              .where(eq(posts.id, resolvedTargetPostId));
          }
        }
      } else if (actionType === 'repost' && resolvedTargetPostId && targetPostRow) {
        if (mode === 'add') {
          boostDelta = remaining;
          await db
            .update(posts)
            .set({ botRepostsBoost: sql`GREATEST(0, COALESCE(bot_reposts_boost, 0) + ${boostDelta})` })
            .where(eq(posts.id, resolvedTargetPostId));
        } else {
          boostDelta = Math.min(remaining, Math.max(0, targetPostRow.botRepostsBoost || 0));
          if (boostDelta > 0) {
            await db
              .update(posts)
              .set({ botRepostsBoost: sql`GREATEST(0, COALESCE(bot_reposts_boost, 0) - ${boostDelta})` })
              .where(eq(posts.id, resolvedTargetPostId));
          }
        }
      }
    }

    if (resolvedTargetPostId) {
      await recalculatePostCounts(resolvedTargetPostId);
    }

    const totalAffected = affectedBotIds.length + boostDelta;
    if (totalAffected === 0) {
      return res.json({
        batch: null,
        affectedCount: 0,
        message:
          mode === 'add'
            ? 'Todos los bots disponibles ya habían realizado esta interacción.'
            : 'No había interacciones bot activas para retirar.',
      });
    }

    const [batch] = await db
      .insert(botInteractionBatches)
      .values({
        adminUserId: me.id,
        actionType,
        mode,
        targetUserId: resolvedTargetUserId,
        targetPostId: resolvedTargetPostId,
        botIds: requestedExplicitIds,
        affectedBotIds,
        count: totalAffected,
        boostDelta,
      })
      .returning();

    await logAdminAction(
      me.id,
      `bot_batch_${actionType}_${mode}`,
      resolvedTargetPostId ? 'post' : 'user',
      String(resolvedTargetPostId || resolvedTargetUserId),
      `${totalAffected} bots (${mode}${boostDelta > 0 ? `, +${boostDelta} boost` : ''})`
    );

    let updatedPost = null;
    if (resolvedTargetPostId && targetPostRow) {
      const [freshPost] = await db.select().from(posts).where(eq(posts.id, resolvedTargetPostId)).limit(1);
      if (freshPost) {
        const [enriched] = await enrichPosts([freshPost], me.id);
        updatedPost = enriched || null;
      }
    }

    res.status(201).json({ batch, affectedCount: totalAffected, updatedPost });
  } catch (err) {
    console.error('Execute bot interaction error:', err);
    res.status(500).json({ error: 'No se pudo ejecutar la interacción de bots.' });
  }
});

adminRouter.get('/bot-interactions/history', async (_req, res) => {
  try {
    const batches = await db
      .select()
      .from(botInteractionBatches)
      .orderBy(desc(botInteractionBatches.createdAt))
      .limit(60);

    const userIds = new Set<number>();
    const postIds = new Set<number>();
    for (const b of batches) {
      if (b.targetUserId) userIds.add(b.targetUserId);
      if (b.targetPostId) postIds.add(b.targetPostId);
      for (const bid of b.affectedBotIds || []) userIds.add(bid);
    }

    const [userRows, postRows] = await Promise.all([
      userIds.size ? db.select().from(users).where(inArray(users.id, [...userIds])) : Promise.resolve([]),
      postIds.size ? db.select().from(posts).where(inArray(posts.id, [...postIds])) : Promise.resolve([]),
    ]);
    const userMap = new Map(userRows.map((u) => [u.id, toPublicUser(u)]));
    const postMap = new Map(postRows.map((p) => [p.id, p]));

    res.json({
      batches: batches.map((b) => ({
        ...b,
        targetUser: b.targetUserId ? userMap.get(b.targetUserId) || null : null,
        targetPost: b.targetPostId ? postMap.get(b.targetPostId) || null : null,
        bots: (b.affectedBotIds || []).map((id) => userMap.get(id)).filter(Boolean),
      })),
    });
  } catch (err) {
    console.error('Bot interaction history error:', err);
    res.status(500).json({ error: 'Error al cargar el historial de interacciones bot.' });
  }
});

adminRouter.post('/bot-interactions/batches/:batchId/revert', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const batchId = Number(req.params.batchId);
    const [batch] = await db
      .select()
      .from(botInteractionBatches)
      .where(eq(botInteractionBatches.id, batchId))
      .limit(1);
    if (!batch) return res.status(404).json({ error: 'Lote de interacción no encontrado.' });
    if (batch.revertedAt) return res.status(400).json({ error: 'Este lote ya fue revertido anteriormente.' });

    const botIds = Array.isArray(batch.affectedBotIds) ? batch.affectedBotIds : [];
    const boostDelta = Math.max(0, Number(batch.boostDelta || 0));
    const reverseAdd = batch.mode === 'remove';

    if (botIds.length > 0) {
      if (batch.actionType === 'follow' && batch.targetUserId) {
        if (reverseAdd) {
          for (const bid of botIds) {
            await db
              .insert(follows)
              .values({ followerId: bid, followingId: batch.targetUserId, status: 'accepted', isBotInteraction: true })
              .onConflictDoNothing();
          }
        } else {
          await db
            .delete(follows)
            .where(and(eq(follows.followingId, batch.targetUserId), inArray(follows.followerId, botIds)));
        }
      } else if (batch.actionType === 'like' && batch.targetPostId) {
        if (reverseAdd) {
          for (const bid of botIds) {
            await db
              .insert(postLikes)
              .values({ postId: batch.targetPostId, userId: bid, isBotInteraction: true })
              .onConflictDoNothing();
          }
        } else {
          await db
            .delete(postLikes)
            .where(and(eq(postLikes.postId, batch.targetPostId), inArray(postLikes.userId, botIds)));
        }
      } else if (batch.actionType === 'repost' && batch.targetPostId) {
        if (reverseAdd) {
          for (const bid of botIds) {
            await db
              .insert(reposts)
              .values({ postId: batch.targetPostId, userId: bid, isBotInteraction: true })
              .onConflictDoNothing();
          }
        } else {
          await db
            .delete(reposts)
            .where(and(eq(reposts.postId, batch.targetPostId), inArray(reposts.userId, botIds)));
        }
      }
    }

    if (boostDelta > 0) {
      if (batch.actionType === 'follow' && batch.targetUserId) {
        await db
          .update(users)
          .set({
            botFollowerBoost: reverseAdd
              ? sql`GREATEST(0, COALESCE(bot_follower_boost, 0) + ${boostDelta})`
              : sql`GREATEST(0, COALESCE(bot_follower_boost, 0) - ${boostDelta})`,
          })
          .where(eq(users.id, batch.targetUserId));
      } else if (batch.actionType === 'like' && batch.targetPostId) {
        await db
          .update(posts)
          .set({
            botLikesBoost: reverseAdd
              ? sql`GREATEST(0, COALESCE(bot_likes_boost, 0) + ${boostDelta})`
              : sql`GREATEST(0, COALESCE(bot_likes_boost, 0) - ${boostDelta})`,
          })
          .where(eq(posts.id, batch.targetPostId));
      } else if (batch.actionType === 'repost' && batch.targetPostId) {
        await db
          .update(posts)
          .set({
            botRepostsBoost: reverseAdd
              ? sql`GREATEST(0, COALESCE(bot_reposts_boost, 0) + ${boostDelta})`
              : sql`GREATEST(0, COALESCE(bot_reposts_boost, 0) - ${boostDelta})`,
          })
          .where(eq(posts.id, batch.targetPostId));
      }
    }

    if ((batch.actionType === 'like' || batch.actionType === 'repost') && batch.targetPostId) {
      await recalculatePostCounts(batch.targetPostId);
    }

    const [updated] = await db
      .update(botInteractionBatches)
      .set({ revertedAt: new Date() })
      .where(eq(botInteractionBatches.id, batchId))
      .returning();

    await logAdminAction(
      me.id,
      'bot_batch_reverted',
      batch.targetPostId ? 'post' : 'user',
      String(batch.targetPostId || batch.targetUserId || batchId),
      `Lote #${batchId} revertido (${batch.count} interacciones)`
    );

    res.json({ batch: updated });
  } catch (err) {
    console.error('Revert bot batch error:', err);
    res.status(500).json({ error: 'No se pudo revertir la interacción.' });
  }
});

// --- Reports ---
adminRouter.get('/reports', async (_req, res) => {
  try {
    const rows = await db.select().from(reports).orderBy(desc(reports.createdAt)).limit(100);
    const reporterIds = [...new Set(rows.map((r) => r.reporterId).filter((id): id is number => id !== null))];
    const reporterRows = reporterIds.length ? await db.select().from(users).where(inArray(users.id, reporterIds)) : [];
    const map = new Map(reporterRows.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      reports: rows.map((r) => ({
        ...r,
        reporter: r.reporterId ? map.get(r.reporterId) || null : null,
      })),
    });
  } catch (err) {
    console.error('Admin reports error:', err);
    res.status(500).json({ error: 'Error al cargar reportes.' });
  }
});

adminRouter.patch('/reports/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const id = Number(req.params.id);
    const status = String(req.body?.status || '');
    if (!['pending', 'reviewed', 'resolved', 'dismissed'].includes(status)) {
      return res.status(400).json({ error: 'Estado de reporte inválido.' });
    }
    const [updated] = await db
      .update(reports)
      .set({ status, reviewedByUserId: me.id })
      .where(eq(reports.id, id))
      .returning();
    await logAdminAction(me.id, 'report_updated', 'report', String(id), status);
    res.json({ report: updated });
  } catch (err) {
    console.error('Update report error:', err);
    res.status(500).json({ error: 'Error al actualizar reporte.' });
  }
});

// --- Buzón CLOUW Admin Inbox ---
adminRouter.get('/mailbox', async (_req, res) => {
  try {
    const rows = await db.select().from(mailboxMessages).orderBy(desc(mailboxMessages.createdAt)).limit(150);

    // Collect ONLY senderIds where isAnonymous === false
    const nonAnonSenderIds = [
      ...new Set(
        rows
          .filter((r) => !r.isAnonymous && r.senderId !== null)
          .map((r) => r.senderId as number)
      ),
    ];
    const senderRows = nonAnonSenderIds.length
      ? await db.select().from(users).where(inArray(users.id, nonAnonSenderIds))
      : [];
    const senderMap = new Map(senderRows.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      messages: rows.map((r) => ({
        id: r.id,
        isAnonymous: r.isAnonymous,
        category: r.category,
        content: r.content,
        status: r.status,
        adminReply: r.adminReply,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
        // Strictly omit sender identity for anonymous submissions
        sender: r.isAnonymous ? null : r.senderId ? senderMap.get(r.senderId) || null : null,
      })),
    });
  } catch (err) {
    console.error('Admin mailbox error:', err);
    res.status(500).json({ error: 'Error al cargar Buzón CLOUW.' });
  }
});

adminRouter.patch('/mailbox/:id', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const id = Number(req.params.id);
    const [existing] = await db.select().from(mailboxMessages).where(eq(mailboxMessages.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Mensaje no encontrado.' });

    const { status, adminReply } = req.body || {};
    const updates: Partial<typeof mailboxMessages.$inferInsert> = { updatedAt: new Date() };
    if (status && ['pending', 'reviewed', 'attended', 'archived'].includes(String(status))) {
      updates.status = String(status);
    }
    if (adminReply !== undefined) {
      if (existing.isAnonymous) {
        return res.status(400).json({ error: 'Los mensajes anónimos no admiten respuesta directa porque no conservan remitente en el buzón.' });
      }
      updates.adminReply = String(adminReply).trim().slice(0, 1500);
      updates.repliedByUserId = me.id;
      updates.status = 'attended';
    }

    const [updated] = await db
      .update(mailboxMessages)
      .set(updates)
      .where(eq(mailboxMessages.id, id))
      .returning();

    if (adminReply && !existing.isAnonymous && existing.senderId) {
      await createNotification({
        recipientId: existing.senderId,
        actorId: me.id,
        type: 'mailbox_reply',
        entityType: 'mailbox',
        entityId: id,
        message: 'La administración respondió a tu mensaje en Buzón CLOUW.',
      });
    }

    await logAdminAction(me.id, 'mailbox_updated', 'mailbox', String(id), updated.status);
    res.json({
      message: {
        ...updated,
        senderId: undefined,
      },
    });
  } catch (err) {
    console.error('Admin mailbox update error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el buzón.' });
  }
});

// --- Rules & Activity Logs ---
adminRouter.put('/rules', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const rules = String(req.body?.rules || '').trim();
    if (rules.length < 20) return res.status(400).json({ error: 'Las reglas son demasiado cortas.' });
    await db
      .insert(appSettings)
      .values({ key: 'clouw_rules', value: rules, updatedAt: new Date() })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: rules, updatedAt: new Date() },
      });
    await logAdminAction(me.id, 'rules_updated', 'app_settings', 'clouw_rules');
    res.json({ ok: true, rules });
  } catch (err) {
    console.error('Update rules error:', err);
    res.status(500).json({ error: 'No se pudieron guardar las reglas.' });
  }
});

adminRouter.put('/access-mode', async (req: AuthenticatedRequest, res) => {
  try {
    const me = req.authUser!;
    const allowPublicInviteRequests = Boolean(req.body?.allowPublicInviteRequests);
    await db
      .insert(appSettings)
      .values({
        key: 'allow_public_invite_requests',
        value: allowPublicInviteRequests ? 'true' : 'false',
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: {
          value: allowPublicInviteRequests ? 'true' : 'false',
          updatedAt: new Date(),
        },
      });
    await logAdminAction(
      me.id,
      'access_mode_updated',
      'app_settings',
      'allow_public_invite_requests',
      allowPublicInviteRequests ? 'Solicitudes públicas activadas' : 'Modo solo enlace/código directo'
    );
    res.json({ allowPublicInviteRequests });
  } catch (err) {
    console.error('Update access mode error:', err);
    res.status(500).json({ error: 'No se pudo actualizar el modo de acceso.' });
  }
});

adminRouter.get('/logs', async (_req, res) => {
  try {
    const logs = await db.select().from(adminLogs).orderBy(desc(adminLogs.createdAt)).limit(100);
    const adminIds = [...new Set(logs.map((l) => l.adminUserId).filter((id): id is number => id !== null))];
    const adminUsers = adminIds.length ? await db.select().from(users).where(inArray(users.id, adminIds)) : [];
    const map = new Map(adminUsers.map((u) => [u.id, toPublicUser(u)]));

    res.json({
      logs: logs.map((l) => ({
        ...l,
        admin: l.adminUserId ? map.get(l.adminUserId) || null : null,
      })),
    });
  } catch (err) {
    console.error('Admin logs error:', err);
    res.status(500).json({ error: 'Error al cargar registros.' });
  }
});
