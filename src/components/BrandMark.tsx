import React, { useState } from 'react';
import { BadgeCheck, Bot, Crown, Download, ShieldCheck, WifiOff } from 'lucide-react';
import { resolveMediaUrl, useOnlineStatus, usePWAInstall } from '../lib/api';
import { PublicUser, VerificationBadgeType } from '../types/clouw';

export const ClouwLogo: React.FC<{ size?: 'sm' | 'md' | 'lg' | 'xl'; className?: string }> = ({
  size = 'md',
  className = '',
}) => {
  const sizes = {
    sm: 'text-2xl',
    md: 'text-3xl',
    lg: 'text-5xl',
    xl: 'text-6xl sm:text-7xl',
  };
  return (
    <span
      className={`font-script italic font-bold tracking-tight select-none bg-gradient-to-r from-[#5D4FA3] via-[#5B8FD9] to-[#D97793] dark:from-[#C7BCF7] dark:via-[#93C0F7] dark:to-[#F2A6B8] bg-clip-text text-transparent ${sizes[size]} ${className}`}
    >
      CLOUW
    </span>
  );
};

export const VerificationBadge: React.FC<{
  badge?: VerificationBadgeType;
  isVerified?: boolean;
  isBot?: boolean;
  isOfficial?: boolean;
  category?: string;
  size?: number;
}> = ({ badge, isVerified, isBot, isOfficial, category, size = 15 }) => {
  if (!isVerified && !isBot && !isOfficial && (!badge || badge === 'none')) {
    return null;
  }

  const resolved: VerificationBadgeType =
    badge && badge !== 'none'
      ? badge
      : isOfficial
        ? 'official'
        : isBot
          ? 'bot'
          : isVerified
            ? 'verified'
            : 'none';

  if (resolved === 'none') return null;

  const title = category
    ? `${resolved === 'official' ? 'Cuenta Oficial' : resolved === 'bot' ? 'Bot Automatizado' : resolved === 'founder' ? 'Fundadora CLOUW' : 'Verificado'} · ${category}`
    : resolved === 'official'
      ? 'Cuenta Oficial CLOUW'
      : resolved === 'bot'
        ? 'Cuenta Automatizada (Bot)'
        : resolved === 'founder'
          ? 'Fundadora de CLOUW'
          : 'Cuenta Verificada';

  if (resolved === 'founder') {
    return (
      <span title={title} className="inline-flex items-center text-[#D97793] dark:text-[#F2A6B8] shrink-0">
        <Crown size={size} strokeWidth={2.2} />
      </span>
    );
  }
  if (resolved === 'official') {
    return (
      <span title={title} className="inline-flex items-center text-[#5B8FD9] dark:text-[#8CB9F2] shrink-0">
        <ShieldCheck size={size} strokeWidth={2.2} />
      </span>
    );
  }
  if (resolved === 'bot') {
    return (
      <span title={title} className="inline-flex items-center text-[#8B7EC8] dark:text-[#A799EA] shrink-0">
        <Bot size={size} strokeWidth={2.2} />
      </span>
    );
  }
  return (
    <span title={title} className="inline-flex items-center text-[#8B7EC8] dark:text-[#A799EA] shrink-0">
      <BadgeCheck size={size} strokeWidth={2.2} />
    </span>
  );
};

export const UserAvatar: React.FC<{
  user?: Pick<PublicUser, 'alias' | 'username' | 'avatarUrl'> | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  storyRing?: 'unviewed' | 'viewed' | 'close_friends' | 'none';
  storyRingColor?: string;
  className?: string;
}> = ({ user, size = 'md', storyRing = 'none', storyRingColor, className = '' }) => {
  const [imgError, setImgError] = useState(false);

  const dims = {
    xs: 'w-7 h-7 text-[11px]',
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-16 h-16 text-lg',
    xl: 'w-22 h-22 text-2xl',
  };

  const ringClass =
    storyRing === 'close_friends'
      ? 'p-[2.5px]'
      : storyRing === 'unviewed'
        ? 'p-[2.5px] bg-gradient-to-tr from-[#8B7EC8] via-[#68A0E8] to-[#F2B8C6]'
        : storyRing === 'viewed'
          ? 'p-[2px] bg-[#D6CFE9] dark:bg-[#343047]'
          : '';

  const initials = (user?.alias || user?.username || 'C').slice(0, 2).toUpperCase();
  const hasUrl = Boolean(user?.avatarUrl) && !imgError;

  const inner = (
    <div
      className={`${dims[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold bg-gradient-to-br from-[#EFEBF9] via-[#E5F0FD] to-[#FCEAF0] dark:from-[#262335] dark:via-[#1E293B] dark:to-[#32222C] text-[#4A3F7A] dark:text-[#DDD6FA] select-none shrink-0 ${
        storyRing !== 'none' ? 'ring-2 ring-white dark:ring-[#0B0B10]' : 'border border-[#E6E0F4] dark:border-[#2A2738]'
      }`}
    >
      {hasUrl ? (
        <img
          src={resolveMediaUrl(user!.avatarUrl)}
          alt={user?.alias || user?.username || 'Perfil'}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{initials}</span>
      )}
    </div>
  );

  if (storyRing === 'none') {
    return <div className={`inline-flex shrink-0 ${className}`}>{inner}</div>;
  }

  return (
    <div
      className={`inline-flex rounded-full shrink-0 ${ringClass} ${className}`}
      style={storyRing === 'close_friends' ? { backgroundColor: storyRingColor || '#34D399' } : undefined}
    >
      {inner}
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 rounded-xl bg-[#8B7EC8] hover:bg-[#7A6CB8] text-white font-medium transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-2 text-xs min-h-[40px]' : 'px-4 py-2.5 text-sm min-h-[44px]'
        }`}
      >
        <Download size={16} />
        <span>Instalar CLOUW</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#DCD5F2] dark:border-[#322E45] px-3 py-2 text-xs font-medium text-[#4A3F7A] dark:text-[#D5CDF5] hover:bg-[#F7F5FC] dark:hover:bg-[#1D1B28] transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
        >
          <Download size={15} />
          <span>Instalar en iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-6">
              <h3 className="text-lg font-semibold">Instalar CLOUW en iPhone / iPad</h3>
              <p className="mt-2 text-sm text-[#68617F] dark:text-[#A29BB8] leading-relaxed">
                1. Toca el botón <strong>Compartir</strong> en la barra inferior de Safari.<br />
                2. Desliza y selecciona <strong>Agregar a inicio</strong> para usar CLOUW como app independiente.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-xl bg-[#8B7EC8] text-white py-2.5 text-sm font-medium min-h-[44px]"
              >
                Entendido
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 rounded-full bg-[#191625] dark:bg-[#242133] text-white px-4 py-2 text-xs font-medium border border-white/15">
      <WifiOff size={14} className="text-[#F2B8C6]" />
      <span>Sin conexión — Mostrando contenido en caché</span>
    </div>
  );
};
