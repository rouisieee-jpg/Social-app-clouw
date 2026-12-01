import { Capacitor } from '@capacitor/core';
import { Preferences } from '@capacitor/preferences';
import { useEffect, useState } from 'react';
import type { PublicUser } from '../types/clouw';

const NATIVE_TOKEN_KEY = 'clouw_auth_token';
const ACTING_BOT_KEY = 'clouw_acting_bot';
const DEFAULT_CAPACITOR_API_BASE = 'https://1clouw11.ai.studio';

let memoryBearerToken: string | null = null;
let memoryActingBot: PublicUser | null = (() => {
  try {
    const raw = typeof window !== 'undefined' ? window.localStorage.getItem(ACTING_BOT_KEY) : null;
    return raw ? (JSON.parse(raw) as PublicUser) : null;
  } catch {
    return null;
  }
})();
const actingBotListeners = new Set<(bot: PublicUser | null) => void>();

export function getActingBot(): PublicUser | null {
  return memoryActingBot;
}

export function setActingBot(bot: PublicUser | null): void {
  memoryActingBot = bot;
  try {
    if (typeof window !== 'undefined') {
      if (bot) {
        window.localStorage.setItem(ACTING_BOT_KEY, JSON.stringify(bot));
      } else {
        window.localStorage.removeItem(ACTING_BOT_KEY);
      }
    }
  } catch {
    // Ignore storage error
  }
  for (const listener of actingBotListeners) {
    listener(bot);
  }
}

export function subscribeActingBot(listener: (bot: PublicUser | null) => void): () => void {
  actingBotListeners.add(listener);
  return () => {
    actingBotListeners.delete(listener);
  };
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform();
}

export function getApiBaseUrl(): string {
  const envUrl = String(import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  if (Capacitor.isNativePlatform()) {
    return DEFAULT_CAPACITOR_API_BASE;
  }
  return '';
}

export function getPublicShareOrigin(): string {
  return getApiBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : DEFAULT_CAPACITOR_API_BASE);
}

export function resolveMediaUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('/uploads/')) {
    const base = getApiBaseUrl();
    return base ? `${base}${trimmed}` : trimmed;
  }
  return trimmed;
}

export function buildWsUrl(ticket: string): string {
  const base = getApiBaseUrl();
  if (base) {
    try {
      const parsed = new URL(base);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws?ticket=${encodeURIComponent(ticket)}`;
    } catch {
      // fallback below
    }
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws?ticket=${encodeURIComponent(ticket)}`;
}

export function setMemoryToken(token: string | null) {
  memoryBearerToken = token;
}

export function getMemoryToken(): string | null {
  return memoryBearerToken;
}

export async function initNativeSession(): Promise<void> {
  try {
    const { value } = await Preferences.get({ key: NATIVE_TOKEN_KEY });
    if (value) {
      memoryBearerToken = value;
    }
  } catch {
    // Ignore storage read error
  }
}

export async function persistSessionToken(token: string | null, remember = true): Promise<void> {
  memoryBearerToken = token;
  try {
    if (token && remember) {
      await Preferences.set({ key: NATIVE_TOKEN_KEY, value: token });
    } else if (!token) {
      await Preferences.remove({ key: NATIVE_TOKEN_KEY });
    }
  } catch {
    // Ignore storage write error
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (memoryBearerToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryBearerToken}`);
  }
  if (
    memoryActingBot &&
    !path.startsWith('/api/admin') &&
    !path.startsWith('/api/auth') &&
    !headers.has('X-Act-As-Bot')
  ) {
    headers.set('X-Act-As-Bot', String(memoryActingBot.id));
  }

  const base = getApiBaseUrl();
  const targetUrl = path.startsWith('http://') || path.startsWith('https://') ? path : `${base}${path}`;

  const res = await fetch(targetUrl, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Respuesta inesperada del servidor.' };
  }

  if (!res.ok) {
    const err = new Error(data?.error || `Error ${res.status}`);
    (err as any).status = res.status;
    (err as any).data = data;
    throw err;
  }

  return data as T;
}

export async function uploadMediaFile(
  file: File,
  preAuthAvatar = false
): Promise<{ url: string; mediaType: 'image' | 'video' | 'gif' }> {
  const formData = new FormData();
  formData.append('file', file);
  const endpoint = preAuthAvatar ? '/api/upload/avatar-preauth' : '/api/upload';
  return apiFetch(endpoint, {
    method: 'POST',
    body: formData,
  });
}

export function formatRelativeTime(dateInput: string | Date): string {
  const date = new Date(dateInput);
  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return 'ahora';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return date.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const isStandalone =
      Capacitor.isNativePlatform() ||
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return { isInstallable: !!deferredPrompt, isInstalled, isIOS, install };
}

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  useEffect(() => {
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return isOnline;
}
