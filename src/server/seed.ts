import crypto from 'crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { appSettings, posts, stories, users } from '../db/schema.ts';
import { setRuntimeSecret } from './security.ts';

export const CLOSE_FRIENDS_RULE_CLAUSE =
  '7. Mejores Amigos y moderación de seguridad: Tu lista de Mejores Amigos es privada y nadie más puede verla. Para proteger la seguridad de la comunidad, la administración autorizada de CLOUW puede revisar contenido reportado o de Mejores Amigos únicamente con fines de moderación; cada acceso queda registrado en la auditoría interna.';

export const DEFAULT_CLOUW_RULES = `1. Respeto y autenticidad: Trata a cada miembro de CLOUW con dignidad. No se tolera acoso, discurso de odio, suplantación ni difamación.
2. Seguridad y privacidad: Nunca compartas información privada de otras personas, contraseñas, correos o ubicaciones sensibles sin consentimiento.
3. Edad mínima: Debes tener al menos 13 años para crear y mantener una cuenta en CLOUW.
4. Contenido responsable: Publica contenido original o autorizado. Queda prohibido el spam, la automatización engañosa no identificada y el material ilegal.
5. Transparencia en cuentas automatizadas: Los bots oficiales están claramente identificados y supervisados por la administración de CLOUW.
6. Reportes y Buzón CLOUW: Si detectas un problema, usa las herramientas de reporte o el Buzón CLOUW; la modalidad anónima protege tu identidad en el panel, aunque se conservan medidas técnicas contra abuso.
${CLOSE_FRIENDS_RULE_CLAUSE}`;

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (!seedPromise) {
    seedPromise = runSeed().catch((err) => {
      seedPromise = null;
      console.error('Seed error:', err);
    });
  }
  return seedPromise;
}

async function runSeed(): Promise<void> {
  if (!process.env.SESSION_SECRET) {
    const generated = crypto.randomBytes(32).toString('hex');
    await db
      .insert(appSettings)
      .values({ key: 'clouw_session_secret', value: generated })
      .onConflictDoNothing();
    const [secretRow] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, 'clouw_session_secret'))
      .limit(1);
    if (secretRow?.value) {
      setRuntimeSecret(secretRow.value);
    }
  }

  await db
    .insert(appSettings)
    .values({ key: 'clouw_rules', value: DEFAULT_CLOUW_RULES })
    .onConflictDoNothing();

  const [existingRules] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'clouw_rules'))
    .limit(1);
  if (existingRules && !existingRules.value.includes('Mejores Amigos y moderación de seguridad')) {
    await db
      .update(appSettings)
      .set({ value: `${existingRules.value.trim()}\n${CLOSE_FRIENDS_RULE_CLAUSE}`, updatedAt: new Date() })
      .where(eq(appSettings.key, 'clouw_rules'));
  }

  await db
    .insert(users)
    .values({
      uid: 'official_dispatch',
      username: 'dispatch',
      alias: 'DISPATCH',
      email: 'dispatch@clouw.app',
      dob: '2024-01-01',
      avatarUrl: '/src/assets/images/official_dispatch_avatar_1796004648140.jpg',
      bio: 'Canal oficial de anuncios, lanzamientos y actualizaciones de plataforma en CLOUW.',
      role: 'official',
      accountStatus: 'active',
      approvalStatus: 'approved',
      isPrivate: false,
      isVerified: true,
      verificationBadge: 'official',
      verificationCategory: 'Comunicados Oficiales',
      isOfficial: true,
      isBot: false,
      themePreference: 'auto',
    })
    .onConflictDoNothing();

  await db
    .insert(users)
    .values({
      uid: 'official_clouwnews',
      username: 'clouwnews',
      alias: 'CLOUWNEWS',
      email: 'news@clouw.app',
      dob: '2024-01-01',
      avatarUrl: '/src/assets/images/official_clouwnews_avatar_1796004648347.jpg',
      bio: 'Curaduría visual, historias destacadas y pulso cultural de la comunidad CLOUW.',
      role: 'official',
      accountStatus: 'active',
      approvalStatus: 'approved',
      isPrivate: false,
      isVerified: true,
      verificationBadge: 'official',
      verificationCategory: 'Medio Oficial',
      isOfficial: true,
      isBot: false,
      themePreference: 'auto',
    })
    .onConflictDoNothing();

  const [dispatchUser] = await db.select().from(users).where(eq(users.username, 'dispatch')).limit(1);
  const [newsUser] = await db.select().from(users).where(eq(users.username, 'clouwnews')).limit(1);

  if (dispatchUser) {
    const existingDispatchPosts = await db.select().from(posts).where(eq(posts.authorId, dispatchUser.id)).limit(1);
    if (existingDispatchPosts.length === 0) {
      await db.insert(posts).values([
        {
          authorId: dispatchUser.id,
          mediaUrl: '/src/assets/images/feed_editorial_clouds_1796004650109.jpg',
          mediaType: 'image',
          caption: 'Bienvenidos a CLOUW — YOUR WORLD, YOUR SPACE. Un espacio luminoso diseñado para compartir fotografía, notas musicales, historias y conversaciones reales.',
          status: 'published',
        },
        {
          authorId: dispatchUser.id,
          mediaUrl: '/src/assets/images/feed_editorial_lavender_1796004649182.jpg',
          mediaType: 'image',
          caption: 'Personaliza tu experiencia en Ajustes: elige tema Blanco, Negro o Automático y configura colores únicos por cada conversación.',
          status: 'published',
        },
      ]);
    }

    const existingStories = await db.select().from(stories).where(eq(stories.authorId, dispatchUser.id)).limit(1);
    if (existingStories.length === 0) {
      await db.insert(stories).values({
        authorId: dispatchUser.id,
        mediaUrl: '/src/assets/images/clouw_welcome_sky_1796004648674.jpg',
        mediaType: 'image',
        caption: 'YOUR WORLD, YOUR SPACE · Nueva edición CLOUW',
        expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 7),
      });
    }
  }

  if (newsUser) {
    const existingNewsPosts = await db.select().from(posts).where(eq(posts.authorId, newsUser.id)).limit(1);
    if (existingNewsPosts.length === 0) {
      await db.insert(posts).values({
        authorId: newsUser.id,
        mediaUrl: '/src/assets/images/feed_editorial_cafe_1796004650076.jpg',
        mediaType: 'image',
        caption: 'Mañanas lentas, matcha y fotografía en 35mm. Comparte tus notas de música y tus historias favoritas con tus seguidores.',
        status: 'published',
      });
    }
  }
}
