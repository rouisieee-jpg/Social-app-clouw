import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Compass,
  Home,
  Inbox,
  MessageCircle,
  PlusSquare,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { AdminPanelView } from './components/AdminPanelView';
import { ClouwLogo, OfflineIndicator, PWAInstallButton, UserAvatar } from './components/BrandMark';
import { CreatePostModal } from './components/CreatePostModal';
import { ExploreView } from './components/ExploreView';
import { HashtagFeedModal } from './components/HashtagFeedModal';
import { MessagesView } from './components/MessagesView';
import { PostCard } from './components/PostCard';
import { ProfileView } from './components/ProfileView';
import { SettingsAndMailboxModal } from './components/SettingsAndMailboxModal';
import { StoriesSection } from './components/StoriesSection';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { WelcomeAuth } from './components/WelcomeAuth';
import {
  apiFetch,
  buildWsUrl,
  formatRelativeTime,
  getActingBot,
  getMemoryToken,
  initNativeSession,
  persistSessionToken,
  setActingBot,
  subscribeActingBot,
} from './lib/api';
import {
  NotificationItem,
  PostItem,
  PublicUser,
  SelfUser,
  StoryGroup,
  ThemePreference,
} from './types/clouw';

type MainTab = 'home' | 'explore' | 'messages' | 'profile' | 'admin';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [me, setMe] = useState<SelfUser | null>(null);
  const [ownerClaimAvailable, setOwnerClaimAvailable] = useState(false);
  const [allowPublicInviteRequests, setAllowPublicInviteRequests] = useState(false);
  const [initialInviteCode, setInitialInviteCode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('invite') || '').trim().toUpperCase();
    } catch {
      return '';
    }
  });

  const [activeTab, setActiveTab] = useState<MainTab>('home');
  const [viewedUsername, setViewedUsername] = useState<string>('');
  const [initialConvId, setInitialConvId] = useState<number | null>(null);
  const [actingBot, setActingBotState] = useState<PublicUser | null>(() => getActingBot());

  // Feed & Stories
  const [feedPosts, setFeedPosts] = useState<PostItem[]>([]);
  const [storyGroups, setStoryGroups] = useState<StoryGroup[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(false);

  // Modals
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [draftToEdit, setDraftToEdit] = useState<PostItem | null>(null);
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [settingsModal, setSettingsModal] = useState<{ open: boolean; tab: 'settings' | 'mailbox' }>({
    open: false,
    tab: 'settings',
  });
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Real-time WebSocket
  const wsRef = useRef<WebSocket | null>(null);
  const [wsLastEvent, setWsLastEvent] = useState<{ event: string; data: any } | null>(null);

  // Subscribe to acting-as-bot mode changes & auto-clear if user is not admin
  useEffect(() => {
    return subscribeActingBot((bot) => setActingBotState(bot));
  }, []);

  useEffect(() => {
    if (me && me.role !== 'owner' && me.role !== 'admin' && actingBot) {
      setActingBot(null);
    }
  }, [me?.id, me?.role, actingBot]);

  // Dynamic Keyboard Avoidance (Web only — Android native relies on adjustResize)
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      document.documentElement.style.setProperty('--keyboard-offset', '0px');
      return;
    }
    const setKeyboardOffset = (px: number) => {
      document.documentElement.style.setProperty('--keyboard-offset', `${Math.max(0, Math.round(px))}px`);
    };

    const handleViewportChange = () => {
      if (!window.visualViewport) return;
      const offset = Math.max(0, window.innerHeight - window.visualViewport.height - window.visualViewport.offsetTop);
      setKeyboardOffset(offset > 48 ? offset : 0);
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleViewportChange);
      window.visualViewport.addEventListener('scroll', handleViewportChange);
    }

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleViewportChange);
        window.visualViewport.removeEventListener('scroll', handleViewportChange);
      }
      setKeyboardOffset(0);
    };
  }, []);

  // Apply Global Theme (BLANCO, NEGRO, AUTOMÁTICO) & Android StatusBar
  useEffect(() => {
    const pref: ThemePreference = me?.themePreference || 'auto';
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const shouldBeDark = pref === 'dark' || (pref === 'auto' && mediaQuery.matches);
      document.documentElement.classList.toggle('dark', shouldBeDark);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute('content', shouldBeDark ? '#0B0B10' : '#8B7EC8');
      }
      if (Capacitor.isNativePlatform()) {
        StatusBar.setStyle({ style: shouldBeDark ? Style.Dark : Style.Light }).catch(() => {});
        StatusBar.setBackgroundColor({ color: shouldBeDark ? '#0B0B10' : '#FFFFFF' }).catch(() => {});
      }
    };

    applyTheme();
    mediaQuery.addEventListener('change', applyTheme);
    return () => mediaQuery.removeEventListener('change', applyTheme);
  }, [me?.themePreference]);

  // Initial Session Restore (supports Web HttpOnly cookie + Capacitor native Preferences token)
  useEffect(() => {
    let mounted = true;
    (async () => {
      await initNativeSession();
      try {
        const res = await apiFetch<{
          user: SelfUser | null;
          ownerClaimAvailable: boolean;
          allowPublicInviteRequests?: boolean;
          refreshedToken?: string;
        }>('/api/auth/me');
        if (!mounted) return;
        if (res.user) {
          if (res.refreshedToken) {
            await persistSessionToken(res.refreshedToken, true);
          }
          try {
            localStorage.setItem('clouw_cached_user', JSON.stringify(res.user));
          } catch {}
          setMe(res.user);
          setViewedUsername(res.user.username);
        } else {
          try {
            localStorage.removeItem('clouw_cached_user');
          } catch {}
          await persistSessionToken(null);
          setMe(null);
        }
        setOwnerClaimAvailable(res.ownerClaimAvailable);
        setAllowPublicInviteRequests(Boolean(res.allowPublicInviteRequests));
      } catch (err: any) {
        if (!mounted) return;
        if (getMemoryToken() && (!err?.status || err.status >= 500)) {
          try {
            const cached = localStorage.getItem('clouw_cached_user');
            if (cached) {
              const parsedUser = JSON.parse(cached) as SelfUser;
              setMe(parsedUser);
              setViewedUsername(parsedUser.username);
            }
          } catch {}
        }
      } finally {
        if (mounted) {
          setBooting(false);
          if (Capacitor.isNativePlatform()) {
            SplashScreen.hide().catch(() => {});
          }
        }
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Native Android Deep Links (?invite=CODE) & Hardware Back Button
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const urlHandle = CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      try {
        const parsed = new URL(url);
        const code = (parsed.searchParams.get('invite') || '').trim().toUpperCase();
        if (code) setInitialInviteCode(code);
      } catch {
        // Ignore malformed deep link
      }
    });

    const backHandle = CapacitorApp.addListener('backButton', ({ canGoBack }) => {
      if (showCreatePost) {
        setShowCreatePost(false);
        setDraftToEdit(null);
      } else if (activeHashtag) {
        setActiveHashtag(null);
      } else if (settingsModal.open) {
        setSettingsModal((prev) => ({ ...prev, open: false }));
      } else if (showNotifications) {
        setShowNotifications(false);
      } else if (activeTab !== 'home') {
        setActiveTab('home');
      } else if (canGoBack) {
        window.history.back();
      } else {
        CapacitorApp.exitApp();
      }
    });

    return () => {
      urlHandle.then((h) => h.remove()).catch(() => {});
      backHandle.then((h) => h.remove()).catch(() => {});
    };
  }, [showCreatePost, activeHashtag, settingsModal.open, showNotifications, activeTab]);

  // Load Feed, Stories & Notifications when signed in
  const loadHomeData = async () => {
    if (!me) return;
    setLoadingFeed(true);
    try {
      const [feedRes, storiesRes, notifRes] = await Promise.all([
        apiFetch<{ posts: PostItem[] }>('/api/posts/feed'),
        apiFetch<{ storyGroups: StoryGroup[] }>('/api/stories'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/notifications'),
      ]);
      setFeedPosts(feedRes.posts || []);
      setStoryGroups(storiesRes.storyGroups || []);
      setNotifications(notifRes.notifications || []);
    } catch {
      // Ignore
    } finally {
      setLoadingFeed(false);
    }
  };

  useEffect(() => {
    if (me) {
      loadHomeData();
    }
  }, [me?.id, actingBot?.id]);

  // Real-time WebSocket connection & auto-reconnect
  useEffect(() => {
    if (!me) return;
    let closedByUser = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = async () => {
      try {
        const { ticket } = await apiFetch<{ ticket: string }>('/api/auth/ws-ticket', { method: 'POST' });
        const ws = new WebSocket(buildWsUrl(ticket));
        wsRef.current = ws;

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            setWsLastEvent(parsed);
            if (parsed.event === 'notification:new') {
              setNotifications((prev) => [parsed.data, ...prev]);
            }
          } catch {
            // Ignore malformed message
          }
        };

        ws.onclose = () => {
          if (!closedByUser) {
            reconnectTimer = setTimeout(connectWs, 3500);
          }
        };
      } catch {
        if (!closedByUser) {
          reconnectTimer = setTimeout(connectWs, 5000);
        }
      }
    };

    connectWs();
    return () => {
      closedByUser = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [me?.id]);

  const handleSendTyping = (recipientId: number, conversationId: number, isTyping: boolean) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({ event: 'chat:typing', recipientId, conversationId, isTyping })
      );
    }
  };

  const handleOpenProfile = (username: string) => {
    setViewedUsername(username);
    setActiveTab('profile');
  };

  const handleStartChatWithUser = async (userId: number) => {
    try {
      const res = await apiFetch<{ conversationId: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setInitialConvId(res.conversationId);
      setActiveTab('messages');
    } catch {
      // Ignore
    }
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore
    }
    await persistSessionToken(null);
    try {
      localStorage.removeItem('clouw_cached_user');
    } catch {}
    wsRef.current?.close();
    setActingBot(null);
    setMe(null);
    setSettingsModal({ open: false, tab: 'settings' });
    setActiveTab('home');
  };

  const unreadNotifCount = notifications.filter((n) => !n.isRead).length;
  const isAdmin = me?.role === 'owner' || me?.role === 'admin';
  const activeMe: SelfUser | null = me
    ? actingBot && isAdmin
      ? ({ ...me, ...actingBot, role: actingBot.role } as SelfUser)
      : me
    : null;

  if (booting) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F7F5FC] dark:bg-[#0B0B10] safe-pt safe-pb">
        <ClouwLogo size="xl" />
        <p className="mt-2 text-xs tracking-[0.26em] text-[#68617F] dark:text-[#A29BB8] uppercase">
          YOUR WORLD, YOUR SPACE
        </p>
      </div>
    );
  }

  if (!me) {
    return (
      <>
        <OfflineIndicator />
        <WelcomeAuth
          ownerClaimAvailable={ownerClaimAvailable}
          allowPublicInviteRequests={allowPublicInviteRequests}
          initialInviteCode={initialInviteCode}
          onAuthenticated={(user) => {
            setMe(user);
            setViewedUsername(user.username);
          }}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#0B0B10] text-[#191625] dark:text-[#F4F2FA] pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-8">
      <OfflineIndicator />

      {/* Top Sticky App Bar with Safe Area Top Inset */}
      <header className="sticky top-0 z-30 safe-pt bg-white dark:bg-[#0B0B10] border-b border-[#E6E0F4] dark:border-[#242133]">
        <div className="max-w-6xl mx-auto h-14 px-4 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2 focus:outline-none whitespace-nowrap shrink-0"
          >
            <ClouwLogo size="md" />
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setSettingsModal({ open: true, tab: 'mailbox' })}
              className="p-2.5 rounded-xl hover:bg-[#F7F5FC] dark:hover:bg-[#191724] text-[#68617F] dark:text-[#A29BB8] min-h-[40px] min-w-[40px] flex items-center justify-center"
              title="Buzón CLOUW"
              aria-label="Buzón CLOUW"
            >
              <Inbox size={19} />
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className={`p-2.5 rounded-xl transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center ${
                  activeTab === 'admin'
                    ? 'bg-[#8B7EC8] text-white'
                    : 'hover:bg-[#F7F5FC] dark:hover:bg-[#191724] text-[#8B7EC8]'
                }`}
                title="Panel Administrativo"
                aria-label="Panel Administrativo"
              >
                <ShieldCheck size={19} />
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setShowNotifications(true);
                if (unreadNotifCount > 0) {
                  apiFetch('/api/notifications/read-all', { method: 'POST' })
                    .then(() => setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true }))))
                    .catch(() => {});
                }
              }}
              className="relative p-2.5 rounded-xl hover:bg-[#F7F5FC] dark:hover:bg-[#191724] min-h-[40px] min-w-[40px] flex items-center justify-center"
              aria-label="Notificaciones"
            >
              <Bell size={19} />
              {unreadNotifCount > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-[#D97793] text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                </span>
              )}
            </button>
          </div>
        </div>
        {actingBot && isAdmin && activeTab !== 'admin' && (
          <div className="bg-[#4A3F7A] text-white px-4 py-2 border-t border-white/10">
            <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <UserAvatar user={actingBot} size="xs" />
                <span className="truncate font-medium">
                  Actuando como <strong>@{actingBot.username}</strong> ({actingBot.alias})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenProfile(actingBot.username)}
                  className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-medium"
                >
                  Perfil del bot
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActingBot(null);
                    setViewedUsername(me.username);
                    setActiveTab('admin');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-white text-[#4A3F7A] font-semibold"
                >
                  Volver al panel
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Main Responsive Layout: Desktop Sidebar + Content Canvas */}
      <div className="max-w-6xl mx-auto px-4 pt-4 grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Desktop Sidebar Navigation */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-2 sticky top-20 self-start">
          {[
            { id: 'home' as const, label: 'Inicio', icon: Home },
            { id: 'explore' as const, label: 'Explorar', icon: Compass },
            { id: 'create' as const, label: 'Crear publicación', icon: PlusSquare },
            { id: 'messages' as const, label: 'Mensajes', icon: MessageCircle },
            { id: 'profile' as const, label: 'Perfil', icon: User },
          ].map((item) => {
            const Icon = item.icon;
            const isActive =
              item.id === activeTab && (item.id !== 'profile' || viewedUsername === (activeMe?.username || me.username));
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'create') {
                    setDraftToEdit(null);
                    setShowCreatePost(true);
                  } else if (item.id === 'profile') {
                    setViewedUsername(activeMe?.username || me.username);
                    setActiveTab('profile');
                  } else {
                    setActiveTab(item.id);
                  }
                }}
                className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors min-h-[46px] ${
                  isActive
                    ? 'bg-[#EFEBF9] dark:bg-[#1F1D2C] text-[#4A3F7A] dark:text-[#DDD6FA] font-semibold'
                    : 'hover:bg-[#F7F5FC] dark:hover:bg-[#14131C] text-[#68617F] dark:text-[#A29BB8]'
                }`}
              >
                <Icon size={20} />
                <span>{item.label}</span>
              </button>
            );
          })}

          {isAdmin && (
            <button
              type="button"
              onClick={() => setActiveTab('admin')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors min-h-[46px] ${
                activeTab === 'admin'
                  ? 'bg-[#EFEBF9] dark:bg-[#1F1D2C] text-[#4A3F7A] dark:text-[#DDD6FA] font-semibold'
                  : 'hover:bg-[#F7F5FC] dark:hover:bg-[#14131C] text-[#68617F] dark:text-[#A29BB8]'
              }`}
            >
              <ShieldCheck size={20} className="text-[#8B7EC8]" />
              <span>Administración</span>
            </button>
          )}

          <div className="mt-4 pt-4 border-t border-[#E6E0F4] dark:border-[#242133] space-y-2">
            <button
              type="button"
              onClick={() => setSettingsModal({ open: true, tab: 'mailbox' })}
              className="w-full flex items-center gap-3 px-4 py-2.5 rounded-2xl text-xs font-medium text-[#68617F] dark:text-[#A29BB8] hover:bg-[#F7F5FC] dark:hover:bg-[#14131C]"
            >
              <Inbox size={17} />
              <span>Buzón CLOUW</span>
            </button>
            <button
              type="button"
              onClick={() => handleOpenProfile(activeMe?.username || me.username)}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-2xl hover:bg-[#F7F5FC] dark:hover:bg-[#14131C] text-left"
            >
              <UserAvatar user={activeMe || me} size="sm" />
              <div className="min-w-0">
                <p className="text-xs font-semibold truncate">{activeMe?.alias || me.alias}</p>
                <p className="text-[11px] text-[#68617F] dark:text-[#A29BB8] truncate">@{activeMe?.username || me.username}</p>
              </div>
            </button>
          </div>
        </aside>

        {/* Primary Content Column */}
        <main className={`${activeTab === 'messages' || activeTab === 'admin' ? 'lg:col-span-9' : 'lg:col-span-7'}`}>
          {activeTab === 'home' && activeMe && (
            <div className="space-y-4">
              {/* Stories Carousel */}
              <StoriesSection
                me={activeMe}
                storyGroups={storyGroups}
                onRefresh={loadHomeData}
                onOpenProfile={handleOpenProfile}
              />

              {/* Compact Quick Create Bar */}
              <button
                type="button"
                onClick={() => {
                  setDraftToEdit(null);
                  setShowCreatePost(true);
                }}
                className="w-full flex items-center gap-3 rounded-2xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] px-4 py-3 text-left hover:border-[#8B7EC8] transition-colors"
              >
                <UserAvatar user={activeMe} size="sm" />
                <span className="flex-1 text-xs text-[#68617F] dark:text-[#A29BB8]">
                  Comparte una foto o momento como @{activeMe.username}...
                </span>
                <span className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                  Publicar
                </span>
              </button>

              {/* Feed */}
              {loadingFeed && feedPosts.length === 0 ? (
                <div className="py-12 text-center text-sm text-[#68617F] dark:text-[#A29BB8]">
                  Cargando tu inicio...
                </div>
              ) : feedPosts.length === 0 ? (
                <div className="py-14 text-center rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-6 space-y-3">
                  <p className="text-sm font-semibold">Tu inicio está listo</p>
                  <p className="text-xs text-[#68617F] dark:text-[#A29BB8]">
                    Sigue a más personas en Explorar o crea tu primera publicación.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('explore')}
                    className="px-5 py-2.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
                  >
                    Ir a Explorar
                  </button>
                </div>
              ) : (
                <div className="pt-2">
                  {feedPosts.map((post) => (
                    <PostCard
                      key={post.feedEntryId || `post-${post.id}`}
                      post={post}
                      currentUserId={activeMe.id}
                      currentUserRole={activeMe.role}
                      onOpenProfile={handleOpenProfile}
                      onOpenHashtag={(tag) => setActiveHashtag(tag)}
                      onUpdated={(updated) =>
                        setFeedPosts((prev) =>
                          prev.map((x) =>
                            x.id === updated.id
                              ? {
                                  ...updated,
                                  repostedBy: x.repostedBy,
                                  repostedAt: x.repostedAt,
                                  feedEntryId: x.feedEntryId,
                                }
                              : x
                          )
                        )
                      }
                      onDeleted={(id) =>
                        setFeedPosts((prev) => prev.filter((x) => x.id !== id))
                      }
                      onRepostToggled={() => {
                        loadHomeData();
                      }}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'explore' && activeMe && (
            <ExploreView
              me={activeMe}
              onOpenProfile={handleOpenProfile}
              onOpenHashtag={(tag) => setActiveHashtag(tag)}
            />
          )}

          {activeTab === 'messages' && activeMe && (
            <MessagesView
              me={activeMe}
              initialConversationId={initialConvId}
              wsLastEvent={wsLastEvent}
              onSendTyping={handleSendTyping}
              onOpenProfile={handleOpenProfile}
            />
          )}

          {activeTab === 'profile' && activeMe && (
            <ProfileView
              me={activeMe}
              username={viewedUsername || activeMe.username}
              onUserUpdated={(updated) => {
                if (actingBot && isAdmin) {
                  setActingBot({ ...actingBot, ...updated });
                } else {
                  setMe(updated);
                }
              }}
              onOpenSettings={() => setSettingsModal({ open: true, tab: 'settings' })}
              onStartChat={handleStartChatWithUser}
              onOpenProfile={handleOpenProfile}
              onOpenHashtag={(tag) => setActiveHashtag(tag)}
              onEditDraft={(draft) => {
                setDraftToEdit(draft);
                setShowCreatePost(true);
              }}
            />
          )}

          {activeTab === 'admin' && isAdmin && (
            <AdminPanelView
              me={me}
              onClose={() => setActiveTab('home')}
              onOpenProfile={handleOpenProfile}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed 5-Destination Bottom Navigation Bar with Safe Area Bottom Inset */}
      <nav
        aria-label="Navegación principal"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 safe-pb bg-white dark:bg-[#0B0B10] border-t border-[#E6E0F4] dark:border-[#242133]"
      >
        <div className="h-16 grid grid-cols-5 items-center">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              activeTab === 'home' ? 'text-[#8B7EC8]' : 'text-[#68617F] dark:text-[#A29BB8]'
            }`}
          >
            <Home size={21} strokeWidth={activeTab === 'home' ? 2.4 : 1.9} />
            <span className="text-[10px] font-medium">Inicio</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('explore')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              activeTab === 'explore' ? 'text-[#8B7EC8]' : 'text-[#68617F] dark:text-[#A29BB8]'
            }`}
          >
            <Compass size={21} strokeWidth={activeTab === 'explore' ? 2.4 : 1.9} />
            <span className="text-[10px] font-medium">Explorar</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDraftToEdit(null);
              setShowCreatePost(true);
            }}
            className="flex flex-col items-center justify-center h-full gap-0.5 text-[#8B7EC8]"
            aria-label="Crear publicación"
          >
            <PlusSquare size={24} strokeWidth={2.2} />
            <span className="text-[10px] font-semibold">Crear</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              activeTab === 'messages' ? 'text-[#8B7EC8]' : 'text-[#68617F] dark:text-[#A29BB8]'
            }`}
          >
            <MessageCircle size={21} strokeWidth={activeTab === 'messages' ? 2.4 : 1.9} />
            <span className="text-[10px] font-medium">Mensajes</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setViewedUsername(activeMe?.username || me.username);
              setActiveTab('profile');
            }}
            className={`flex flex-col items-center justify-center h-full gap-0.5 ${
              activeTab === 'profile' ? 'text-[#8B7EC8]' : 'text-[#68617F] dark:text-[#A29BB8]'
            }`}
          >
            <UserAvatar user={activeMe || me} size="xs" />
            <span className="text-[10px] font-medium">Perfil</span>
          </button>
        </div>
      </nav>

      {/* Modals */}
      <CreatePostModal
        open={showCreatePost}
        initialDraft={draftToEdit}
        onClose={() => {
          setShowCreatePost(false);
          setDraftToEdit(null);
        }}
        onCreated={(post) => {
          if (post.status !== 'draft') {
            setFeedPosts((prev) => [post, ...prev.filter((x) => x.id !== post.id)]);
            setActiveTab('home');
          }
          setDraftToEdit(null);
        }}
      />

      {activeMe && (
        <HashtagFeedModal
          tag={activeHashtag}
          me={activeMe}
          onClose={() => setActiveHashtag(null)}
          onOpenProfile={handleOpenProfile}
          onSelectHashtag={(tag) => setActiveHashtag(tag)}
        />
      )}

      <SettingsAndMailboxModal
        open={settingsModal.open}
        initialTab={settingsModal.tab}
        me={me}
        onClose={() => setSettingsModal((prev) => ({ ...prev, open: false }))}
        onUserUpdated={(updated) => setMe(updated)}
        onLogout={handleLogout}
      />

      {/* Real-Time Notifications Drawer */}
      {showNotifications && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 safe-pt safe-pb-keyboard">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 max-h-[82vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-[#E6E0F4] dark:border-[#2A2738]">
              <h3 className="text-base font-semibold">Notificaciones</h3>
              <button type="button" onClick={() => setShowNotifications(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="mt-3 overflow-y-auto space-y-2.5">
              {notifications.length === 0 ? (
                <p className="text-xs text-center text-[#68617F] py-8">
                  No tienes notificaciones nuevas.
                </p>
              ) : (
                notifications.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => {
                      setShowNotifications(false);
                      if (n.type === 'invite_request' && isAdmin) {
                        setActiveTab('admin');
                      } else if (n.entityType === 'conversation' && n.entityId) {
                        setInitialConvId(n.entityId);
                        setActiveTab('messages');
                      } else if (n.actor?.username) {
                        handleOpenProfile(n.actor.username);
                      }
                    }}
                    className="w-full flex items-start gap-3 p-2.5 rounded-2xl hover:bg-[#F7F5FC] dark:hover:bg-[#191724] text-left"
                  >
                    <UserAvatar user={n.actor} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs leading-relaxed">{n.message}</p>
                      <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                        {formatRelativeTime(n.createdAt)}
                      </span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
