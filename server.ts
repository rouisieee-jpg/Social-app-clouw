import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import { createServer } from 'http';
import multer from 'multer';
import path from 'path';
import { requireAuth } from './src/server/helpers.ts';
import { adminRouter } from './src/server/routes/admin.ts';
import { authRouter } from './src/server/routes/auth.ts';
import { messagingRouter } from './src/server/routes/messaging.ts';
import { socialRouter } from './src/server/routes/social.ts';
import { checkRateLimit } from './src/server/security.ts';
import { ensureSeeded } from './src/server/seed.ts';
import { setupWebSocketServer } from './src/server/ws.ts';

const PORT = Number(process.env.PORT || 3000);
const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const DOWNLOAD_DIR = path.resolve(process.cwd(), 'downloads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
fs.mkdirSync(DOWNLOAD_DIR, { recursive: true });

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
};

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = ALLOWED_MIME_EXT[file.mimetype] || '.bin';
    cb(null, `${Date.now()}_${crypto.randomBytes(8).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 18 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME_EXT[file.mimetype]) {
      cb(null, true);
    } else {
      cb(new Error('Formato de archivo no permitido. Usa JPG, PNG, WebP, GIF, MP4 o WebM.'));
    }
  },
});

async function startServer() {
  await ensureSeeded();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // CORS & Origin protection for Web + Capacitor Android APK
  const extraCorsOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = new Set<string>([
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
    ...(process.env.APP_URL ? [process.env.APP_URL.replace(/\/+$/, '')] : []),
    ...extraCorsOrigins,
  ]);

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    let isSameHost = false;
    if (origin && host) {
      try {
        isSameHost = new URL(origin).host === host;
      } catch {
        isSameHost = false;
      }
    }
    const isAllowedCrossOrigin = Boolean(origin && (allowedOrigins.has(origin) || isSameHost));
    if (isAllowedCrossOrigin && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    next();
  });

  // Origin / CSRF protection on cookie-authenticated mutations
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const hasAuthHeader = Boolean(req.headers.authorization);
      const hasCustomHeader = req.headers['x-requested-with'] === 'XMLHttpRequest';
      const origin = req.headers.origin;
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      if (!hasAuthHeader && !hasCustomHeader && origin && host && !allowedOrigins.has(origin)) {
        try {
          const originHost = new URL(origin).host;
          if (originHost !== host) {
            return res.status(403).json({ error: 'Solicitud bloqueada por verificación de origen.' });
          }
        } catch {
          return res.status(403).json({ error: 'Origen inválido.' });
        }
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'clouw' });
  });

  // Android APK distribution endpoint (serves real compiled downloads/clouw.apk or redirects to APK_DOWNLOAD_URL)
  app.get('/api/app/apk-info', (_req, res) => {
    const localApkPath = path.join(DOWNLOAD_DIR, 'clouw.apk');
    const localExists = fs.existsSync(localApkPath);
    const externalUrl = (process.env.APK_DOWNLOAD_URL || '').trim();
    res.json({
      available: localExists || Boolean(externalUrl),
      downloadUrl: localExists ? '/download/clouw.apk' : externalUrl || null,
    });
  });

  app.get('/download/clouw.apk', (_req, res) => {
    const localApkPath = path.join(DOWNLOAD_DIR, 'clouw.apk');
    if (fs.existsSync(localApkPath)) {
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="CLOUW.apk"');
      return res.sendFile(localApkPath);
    }
    const externalUrl = (process.env.APK_DOWNLOAD_URL || '').trim();
    if (externalUrl) {
      return res.redirect(302, externalUrl);
    }
    return res.status(404).json({
      error: 'Aún no se ha subido un archivo APK compilado a downloads/clouw.apk ni configurado APK_DOWNLOAD_URL.',
    });
  });

  // Safe authenticated media upload endpoint
  app.post('/api/upload', requireAuth, (req, res) => {
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'No se pudo subir el archivo.' });
      }
      if (!req.file) {
        return res.status(400).json({ error: 'No se recibió ningún archivo.' });
      }
      const mediaType = req.file.mimetype.startsWith('video/') ? 'video' : req.file.mimetype === 'image/gif' ? 'gif' : 'image';
      res.status(201).json({
        url: `/uploads/${req.file.filename}`,
        mediaType,
      });
    });
  });

  // Safe image-only avatar upload during registration
  app.post('/api/upload/avatar-preauth', (req, res) => {
    const ipKey = req.ip || 'unknown';
    if (!checkRateLimit(`preauth-avatar:${ipKey}`, 15, 15 * 60 * 1000)) {
      return res.status(429).json({ error: 'Demasiadas subidas de imagen. Intenta de nuevo en unos minutos.' });
    }
    upload.single('file')(req, res, (err: any) => {
      if (err) {
        return res.status(400).json({ error: err.message || 'No se pudo subir la imagen.' });
      }
      if (!req.file || !req.file.mimetype.startsWith('image/')) {
        return res.status(400).json({ error: 'Solo se permiten imágenes para la foto de perfil.' });
      }
      res.status(201).json({
        url: `/uploads/${req.file.filename}`,
        mediaType: 'image',
      });
    });
  });

  // Serve uploaded media safely
  app.use(
    '/uploads',
    express.static(UPLOAD_DIR, {
      fallthrough: false,
      setHeaders: (res) => {
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      },
    })
  );

  // API Routers
  app.use('/api', authRouter);
  app.use('/api', socialRouter);
  app.use('/api', messagingRouter);
  app.use('/api/admin', adminRouter);

  const server = createServer(app);
  setupWebSocketServer(server);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`CLOUW server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CLOUW server:', err);
  process.exit(1);
});
