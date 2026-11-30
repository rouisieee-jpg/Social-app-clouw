import crypto from 'crypto';
import { Router } from 'express';
import { and, desc, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  adminLogs,
  appSettings,
  follows,
  inviteCodes,
  inviteRequests,
  passwordResets,
  users,
} from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { sendPasswordResetEmail } from '../email.ts';
import {
  type AuthenticatedRequest,
  createNotification,
  getAdminUserIds,
  requireAuth,
  resolveAuthSession,
} from '../helpers.ts';
import {
  calculateAge,
  checkRateLimit,
  clearSessionCookie,
  hashPassword,
  hashSha256,
  OWNER_EMAIL,
  PERSISTENT_SESSION_TTL,
  setSessionCookie,
  signToken,
  toSelfUser,
  validateSafeMediaUrl,
  verifyPassword,
} from '../security.ts';
import { DEFAULT_CLOUW_RULES, ensureSeeded } from '../seed.ts';

export const authRouter = Router();

authRouter.get('/rules', async (_req, res) => {
  try {
    await ensureSeeded();
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, 'clouw_rules')).limit(1);
    res.json({ rules: row?.value || DEFAULT_CLOUW_RULES });
  } catch (err) {
    console.error('Failed to get rules:', err);
    res.status(500).json({ error: 'No se pudieron cargar las reglas de CLOUW.' });
  }
});

authRouter.get('/auth/me', async (req, res) => {
  try {
    await ensureSeeded();
    const session = await resolveAuthSession(req);
    const user = session?.user || null;
    let refreshedToken: string | null = null;
    if (session && user && user.accountStatus !== 'suspended' && user.accountStatus !== 'rejected') {
      const nowSec = Math.floor(Date.now() / 1000);
      if (session.exp - nowSec < 60 * 60 * 24 * 60) {
        refreshedToken = signToken(
          { userId: user.id, uid: user.uid, role: user.role },
          PERSISTENT_SESSION_TTL
        );
        setSessionCookie(req, res, refreshedToken, true);
      }
    }
    const [owner] = await db.select({ id: users.id, passwordHash: users.passwordHash }).from(users).where(eq(users.role, 'owner')).limit(1);
    const [accessSetting] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, 'allow_public_invite_requests'))
      .limit(1);
    const ownerClaimAvailable = !owner || !owner.passwordHash;
    const allowPublicInviteRequests = accessSetting ? accessSetting.value === 'true' : false;
    res.json({
      user: user ? toSelfUser(user) : null,
      refreshedToken,
      ownerClaimAvailable,
      allowPublicInviteRequests,
    });
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Error al verificar la sesión.' });
  }
});

authRouter.post('/auth/claim-owner', async (req, res) => {
  try {
    await ensureSeeded();
    const { username, alias, password, dob, passcode } = req.body || {};

    const configuredPasscode = process.env.ADMIN_PASSCODE;
    const [existingOwner] = await db.select().from(users).where(eq(users.role, 'owner')).limit(1);

    if (configuredPasscode) {
      if (!passcode || passcode !== configuredPasscode) {
        return res.status(403).json({ error: 'Código maestro de administración inválido.' });
      }
    } else if (existingOwner && existingOwner.passwordHash) {
      return res.status(409).json({ error: 'La cuenta de propietaria ya fue reclamada. Inicia sesión normalmente.' });
    }

    const cleanUsername = String(username || 'renata').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3 || cleanUsername.length > 24) {
      return res.status(400).json({ error: 'El nombre de usuario debe tener entre 3 y 24 caracteres válidos.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    }

    const passwordHash = hashPassword(String(password));
    let ownerUser: typeof users.$inferSelect;

    if (existingOwner) {
      const [updated] = await db
        .update(users)
        .set({
          passwordHash,
          alias: alias ? String(alias).trim() : existingOwner.alias,
          acceptedRulesAt: existingOwner.acceptedRulesAt || new Date(),
        })
        .where(eq(users.id, existingOwner.id))
        .returning();
      ownerUser = updated;
    } else {
      const [dupUser] = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
      const finalUsername = dupUser ? `${cleanUsername}_owner` : cleanUsername;

      const [inserted] = await db
        .insert(users)
        .values({
          uid: `owner_${crypto.randomUUID()}`,
          username: finalUsername,
          alias: String(alias || 'Renata').trim().slice(0, 40),
          email: OWNER_EMAIL,
          passwordHash,
          dob: dob && calculateAge(String(dob)) !== null ? String(dob) : '2000-01-01',
          bio: 'Propietaria y administradora de CLOUW.',
          role: 'owner',
          accountStatus: 'active',
          approvalStatus: 'approved',
          isVerified: true,
          verificationBadge: 'founder',
          verificationCategory: 'Fundadora',
          themePreference: 'auto',
          acceptedRulesAt: new Date(),
        })
        .returning();
      ownerUser = inserted;
    }

    const token = signToken({ userId: ownerUser.id, uid: ownerUser.uid, role: ownerUser.role });
    setSessionCookie(req, res, token, true);
    res.json({ token, user: toSelfUser(ownerUser) });
  } catch (err) {
    console.error('Claim owner error:', err);
    res.status(500).json({ error: 'No se pudo configurar la cuenta de propietaria.' });
  }
});

authRouter.post('/auth/register', async (req, res) => {
  try {
    await ensureSeeded();
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`reg:${ip}`, 15, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Demasiados intentos de registro. Intenta más tarde.' });
    }

    const {
      username,
      alias,
      dob,
      email,
      password,
      confirmPassword,
      avatarUrl,
      inviteCode,
      acceptedRules,
    } = req.body || {};

    const cleanUsername = String(username || '').trim().toLowerCase();
    const cleanAlias = String(alias || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(inviteCode || '').trim().toUpperCase();

    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'El usuario debe tener 3–24 caracteres (solo letras minúsculas, números o guion bajo).' });
    }
    if (cleanAlias.length < 2 || cleanAlias.length > 40) {
      return res.status(400).json({ error: 'El alias debe tener entre 2 y 40 caracteres.' });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    const age = calculateAge(String(dob || ''));
    if (age === null) {
      return res.status(400).json({ error: 'Fecha de nacimiento inválida.' });
    }
    if (age < 13) {
      return res.status(403).json({ error: 'Debes tener al menos 13 años para crear una cuenta en CLOUW.' });
    }
    if (!password || String(password).length < 8) {
      return res.status(400).json({ error: 'La contraseña debe tener al menos 8 caracteres.' });
    }
    if (password !== confirmPassword) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }
    if (!acceptedRules) {
      return res.status(400).json({ error: 'Debes aceptar las reglas de CLOUW antes de continuar.' });
    }
    if (!cleanCode) {
      return res.status(400).json({ error: 'Se requiere un código de invitación válido para registrarse.' });
    }
    if (avatarUrl && !validateSafeMediaUrl(String(avatarUrl))) {
      return res.status(400).json({ error: 'URL de fotografía de perfil inválida.' });
    }

    const existingUser = await db
      .select({ id: users.id, username: users.username, email: users.email })
      .from(users)
      .where(or(eq(users.username, cleanUsername), eq(users.email, cleanEmail)))
      .limit(1);

    if (existingUser.length > 0) {
      if (existingUser[0].username === cleanUsername) {
        return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
      }
      return res.status(409).json({ error: 'Ya existe una cuenta registrada con ese correo electrónico.' });
    }

    const result = await db.transaction(async (tx) => {
      const [codeRow] = await tx
        .select()
        .from(inviteCodes)
        .where(eq(inviteCodes.code, cleanCode))
        .limit(1);

      if (!codeRow) {
        return { error: 'El código de invitación no existe.', status: 400 as const };
      }
      if (codeRow.status === 'used') {
        return { error: 'Este código de invitación ya fue utilizado.', status: 400 as const };
      }
      if (codeRow.status === 'revoked') {
        return { error: 'Este código de invitación fue revocado.', status: 400 as const };
      }
      if (codeRow.status === 'expired' || (codeRow.expiresAt && new Date(codeRow.expiresAt) < new Date())) {
        await tx.update(inviteCodes).set({ status: 'expired' }).where(eq(inviteCodes.id, codeRow.id));
        return { error: 'Este código de invitación está vencido.', status: 400 as const };
      }
      if (codeRow.assignedEmail && codeRow.assignedEmail.toLowerCase() !== cleanEmail) {
        return { error: 'Este código de invitación está asignado a otro correo electrónico.', status: 403 as const };
      }

      const [newUser] = await tx
        .insert(users)
        .values({
          uid: `clouw_${crypto.randomUUID()}`,
          username: cleanUsername,
          alias: cleanAlias,
          email: cleanEmail,
          passwordHash: hashPassword(String(password)),
          dob: String(dob),
          avatarUrl: avatarUrl ? String(avatarUrl).trim() : '',
          bio: '',
          role: 'user',
          accountStatus: 'active',
          approvalStatus: 'approved',
          themePreference: 'auto',
          inviteCodeUsed: cleanCode,
          acceptedRulesAt: new Date(),
        })
        .returning();

      await tx
        .update(inviteCodes)
        .set({
          status: 'used',
          usedByUserId: newUser.id,
          usedAt: new Date(),
        })
        .where(eq(inviteCodes.id, codeRow.id));

      return { user: newUser };
    });

    if ('error' in result && result.error) {
      return res.status(result.status ?? 400).json({ error: result.error });
    }
    if (!('user' in result) || !result.user) {
      return res.status(500).json({ error: 'No se pudo crear la cuenta.' });
    }

    // Auto-follow DISPATCH & CLOUWNEWS so new feed is immediately rich
    const officialAccounts = await db.select({ id: users.id }).from(users).where(eq(users.isOfficial, true));
    for (const off of officialAccounts) {
      await db
        .insert(follows)
        .values({ followerId: result.user.id, followingId: off.id, status: 'accepted' })
        .onConflictDoNothing();
    }

    const token = signToken({ userId: result.user.id, uid: result.user.uid, role: result.user.role });
    setSessionCookie(req, res, token, true);
    res.status(201).json({ token, user: toSelfUser(result.user) });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'No se pudo completar el registro.' });
  }
});

authRouter.post('/auth/login', async (req, res) => {
  try {
    await ensureSeeded();
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`login:${ip}`, 30, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Demasiados intentos de inicio de sesión. Espera unos minutos.' });
    }

    const { identifier, password, remember } = req.body || {};
    const cleanId = String(identifier || '').trim().toLowerCase();
    if (!cleanId || !password) {
      return res.status(400).json({ error: 'Ingresa tu correo o usuario y tu contraseña.' });
    }

    const [user] = await db
      .select()
      .from(users)
      .where(or(eq(users.email, cleanId), eq(users.username, cleanId)))
      .limit(1);

    if (!user || !user.passwordHash || !verifyPassword(String(password), user.passwordHash)) {
      return res.status(401).json({ error: 'Credenciales incorrectas. Verifica tu usuario/correo y contraseña.' });
    }
    if (user.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Esta cuenta se encuentra suspendida.' });
    }
    if (user.accountStatus === 'rejected' || user.approvalStatus === 'rejected') {
      return res.status(403).json({ error: 'Esta cuenta fue rechazada.' });
    }

    const rememberBool = remember === undefined ? true : Boolean(remember);
    const token = signToken(
      { userId: user.id, uid: user.uid, role: user.role },
      rememberBool ? PERSISTENT_SESSION_TTL : 60 * 60 * 24 * 7
    );
    setSessionCookie(req, res, token, rememberBool);
    res.json({ token, user: toSelfUser(user) });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Error al iniciar sesión.' });
  }
});

authRouter.post('/auth/google', async (req, res) => {
  try {
    await ensureSeeded();
    const { idToken, inviteCode, username, alias, dob, acceptedRules } = req.body || {};
    if (!idToken) {
      return res.status(400).json({ error: 'Token de Google faltante.' });
    }

    const decoded = await adminAuth.verifyIdToken(String(idToken));
    const email = (decoded.email || '').toLowerCase();
    if (!email || !decoded.email_verified) {
      return res.status(403).json({ error: 'Se requiere un correo de Google verificado.' });
    }

    let [user] = await db
      .select()
      .from(users)
      .where(or(eq(users.uid, decoded.uid), eq(users.email, email)))
      .limit(1);

    if (!user) {
      const isOwner = email === OWNER_EMAIL.toLowerCase();
      if (!isOwner && !inviteCode) {
        return res.status(200).json({
          needsInviteRegistration: true,
          email,
          suggestedAlias: decoded.name || email.split('@')[0],
          suggestedAvatar: decoded.picture || '',
        });
      }

      if (isOwner) {
        const baseUsername = (email.split('@')[0] || 'renata').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 18) || 'renata';
        const [dup] = await db.select({ id: users.id }).from(users).where(eq(users.username, baseUsername)).limit(1);
        const [created] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            username: dup ? `${baseUsername}_owner` : baseUsername,
            alias: decoded.name || 'Renata',
            email,
            dob: '2000-01-01',
            avatarUrl: decoded.picture || '',
            bio: 'Propietaria y administradora de CLOUW.',
            role: 'owner',
            accountStatus: 'active',
            approvalStatus: 'approved',
            isVerified: true,
            verificationBadge: 'founder',
            verificationCategory: 'Fundadora',
            themePreference: 'auto',
            acceptedRulesAt: new Date(),
          })
          .returning();
        user = created;
      } else {
        const cleanCode = String(inviteCode || '').trim().toUpperCase();
        const cleanUsername = String(username || '').trim().toLowerCase();
        if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
          return res.status(400).json({ error: 'El usuario debe tener 3–24 caracteres alfanuméricos.' });
        }
        const age = calculateAge(String(dob || ''));
        if (age === null || age < 13) {
          return res.status(403).json({ error: 'Debes tener al menos 13 años para usar CLOUW.' });
        }
        if (!acceptedRules) {
          return res.status(400).json({ error: 'Debes aceptar las reglas de CLOUW.' });
        }

        const [codeRow] = await db.select().from(inviteCodes).where(eq(inviteCodes.code, cleanCode)).limit(1);
        if (!codeRow || codeRow.status !== 'available' || (codeRow.expiresAt && new Date(codeRow.expiresAt) < new Date())) {
          return res.status(400).json({ error: 'Código de invitación inválido, utilizado o vencido.' });
        }
        const [dupUser] = await db.select({ id: users.id }).from(users).where(eq(users.username, cleanUsername)).limit(1);
        if (dupUser) {
          return res.status(409).json({ error: 'Ese nombre de usuario ya está en uso.' });
        }

        const [created] = await db
          .insert(users)
          .values({
            uid: decoded.uid,
            username: cleanUsername,
            alias: String(alias || decoded.name || cleanUsername).trim().slice(0, 40),
            email,
            dob: String(dob),
            avatarUrl: decoded.picture || '',
            role: 'user',
            accountStatus: 'active',
            approvalStatus: 'approved',
            themePreference: 'auto',
            inviteCodeUsed: cleanCode,
            acceptedRulesAt: new Date(),
          })
          .returning();
        await db
          .update(inviteCodes)
          .set({ status: 'used', usedByUserId: created.id, usedAt: new Date() })
          .where(eq(inviteCodes.id, codeRow.id));
        user = created;
      }
    } else if (email === OWNER_EMAIL.toLowerCase() && user.role !== 'owner') {
      const [promoted] = await db
        .update(users)
        .set({ role: 'owner', isVerified: true, verificationBadge: 'founder' })
        .where(eq(users.id, user.id))
        .returning();
      user = promoted;
    }

    if (user.accountStatus === 'suspended') {
      return res.status(403).json({ error: 'Esta cuenta está suspendida.' });
    }

    const token = signToken({ userId: user.id, uid: user.uid, role: user.role });
    setSessionCookie(req, res, token, true);
    res.json({ token, user: toSelfUser(user) });
  } catch (err) {
    console.error('Google sign-in error:', err);
    res.status(401).json({ error: 'No se pudo verificar la autenticación con Google.' });
  }
});

authRouter.post('/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

authRouter.post('/auth/ws-ticket', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.authUser!;
  const ticket = signToken({ userId: user.id, uid: user.uid, role: user.role }, 120);
  res.json({ ticket });
});

authRouter.post('/auth/forgot-password', async (req, res) => {
  try {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`fp:${ip}`, 10, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Demasiadas solicitudes de recuperación. Intenta más tarde.' });
    }
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ error: 'Ingresa tu correo electrónico.' });
    }

    const [user] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    if (!user) {
      return res.json({
        ok: true,
        message: 'Si el correo está registrado, recibirás instrucciones para restablecer tu contraseña.',
      });
    }

    const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    await db.insert(passwordResets).values({
      userId: user.id,
      tokenHash: hashSha256(rawCode),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });

    const mailResult = await sendPasswordResetEmail(user.email, rawCode, user.username);
    if (!mailResult.sent) {
      return res.status(503).json({
        error: mailResult.error || 'No se pudo enviar el correo de recuperación.',
        providerConfigured: mailResult.configured,
      });
    }

    res.json({
      ok: true,
      message: 'Enviamos un código de recuperación a tu correo electrónico.',
    });
  } catch (err) {
    console.error('Forgot password error:', err);
    res.status(500).json({ error: 'Error al procesar la recuperación de contraseña.' });
  }
});

authRouter.post('/auth/reset-password', async (req, res) => {
  try {
    const { email, code, newPassword, confirmPassword } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanCode = String(code || '').trim().toUpperCase();

    if (!cleanEmail || !cleanCode || !newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ error: 'Completa todos los campos (contraseña mínima de 8 caracteres).' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }

    const [user] = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    if (!user) {
      return res.status(400).json({ error: 'Código o correo inválido.' });
    }

    const [resetRow] = await db
      .select()
      .from(passwordResets)
      .where(
        and(
          eq(passwordResets.userId, user.id),
          eq(passwordResets.tokenHash, hashSha256(cleanCode)),
          isNull(passwordResets.usedAt),
          gt(passwordResets.expiresAt, new Date())
        )
      )
      .orderBy(desc(passwordResets.createdAt))
      .limit(1);

    if (!resetRow) {
      return res.status(400).json({ error: 'El código de recuperación es inválido o expiró.' });
    }

    await db.transaction(async (tx) => {
      await tx.update(users).set({ passwordHash: hashPassword(String(newPassword)) }).where(eq(users.id, user.id));
      await tx.update(passwordResets).set({ usedAt: new Date() }).where(eq(passwordResets.id, resetRow.id));
    });

    res.json({ ok: true, message: 'Contraseña actualizada correctamente.' });
  } catch (err) {
    console.error('Reset password error:', err);
    res.status(500).json({ error: 'No se pudo restablecer la contraseña.' });
  }
});

authRouter.post('/auth/change-password', requireAuth, async (req: AuthenticatedRequest, res) => {
  try {
    const user = req.authUser!;
    const { currentPassword, newPassword, confirmPassword } = req.body || {};

    if (!newPassword || String(newPassword).length < 8) {
      return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ error: 'Las contraseñas no coinciden.' });
    }
    if (user.passwordHash) {
      if (!currentPassword || !verifyPassword(String(currentPassword), user.passwordHash)) {
        return res.status(401).json({ error: 'Tu contraseña actual es incorrecta.' });
      }
    }

    await db.update(users).set({ passwordHash: hashPassword(String(newPassword)) }).where(eq(users.id, user.id));
    res.json({ ok: true, message: 'Contraseña actualizada.' });
  } catch (err) {
    console.error('Change password error:', err);
    res.status(500).json({ error: 'Error al cambiar la contraseña.' });
  }
});

authRouter.post('/invites/request', async (req, res) => {
  try {
    await ensureSeeded();
    const [accessSetting] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, 'allow_public_invite_requests'))
      .limit(1);
    if (!accessSetting || accessSetting.value !== 'true') {
      return res.status(403).json({
        error: 'Las solicitudes públicas están desactivadas. Solo puedes unirte con un enlace o código directo de invitación.',
      });
    }

    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`invreq:${ip}`, 10, 60 * 60 * 1000)) {
      return res.status(429).json({ error: 'Has enviado demasiadas solicitudes recientemente.' });
    }

    const { email, desiredUsername, message } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanUsername = String(desiredUsername || '').trim().toLowerCase();
    const cleanMessage = String(message || '').trim();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
    }
    if (!/^[a-z0-9_]{3,24}$/.test(cleanUsername)) {
      return res.status(400).json({ error: 'El usuario deseado debe tener 3–24 caracteres (letras, números o _).' });
    }
    if (cleanMessage.length < 10 || cleanMessage.length > 500) {
      return res.status(400).json({ error: 'Cuéntanos brevemente por qué deseas unirte (10–500 caracteres).' });
    }

    const [created] = await db
      .insert(inviteRequests)
      .values({
        email: cleanEmail,
        desiredUsername: cleanUsername,
        message: cleanMessage,
        status: 'pending',
      })
      .returning();

    const adminIds = await getAdminUserIds();
    for (const adminId of adminIds) {
      await createNotification({
        recipientId: adminId,
        actorId: null,
        type: 'invite_request',
        entityType: 'invite_request',
        entityId: created.id,
        message: `Nueva solicitud de invitación de @${cleanUsername} (${cleanEmail}).`,
      });
    }

    await db.insert(adminLogs).values({
      adminUserId: null,
      action: 'invite_request_received',
      targetType: 'invite_request',
      targetId: String(created.id),
      details: `Solicitud recibida para @${cleanUsername}`,
    });

    res.status(201).json({
      ok: true,
      requestId: created.id,
      message: 'Tu solicitud llegó al equipo administrador. Cuando sea aprobada, recibirás tu código.',
    });
  } catch (err) {
    console.error('Invite request error:', err);
    res.status(500).json({ error: 'No se pudo enviar la solicitud de invitación.' });
  }
});
