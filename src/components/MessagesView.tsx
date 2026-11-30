import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Flag,
  ImagePlus,
  Music,
  Palette,
  Play,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import {
  ChatThemeConfig,
  ConversationItem,
  MessageItem,
  MusicTrack,
  NoteItem,
  PublicUser,
  SelfUser,
} from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';

const NOTE_BG_PRESETS: Record<string, { label: string; bg: string; defaultText: string }> = {
  lavender: { label: 'Lavanda', bg: 'bg-[#EFEBF9] border-[#D8CFF2]', defaultText: '#2A224A' },
  pink: { label: 'Rosa', bg: 'bg-[#FCEAF0] border-[#F4C8D6]', defaultText: '#4D1F30' },
  cloud: { label: 'Azul Nube', bg: 'bg-[#EAF3FD] border-[#C5DDF9]', defaultText: '#1C395E' },
  ivory: { label: 'Marfil', bg: 'bg-[#FAF8F2] border-[#E7E1D3]', defaultText: '#2B2823' },
  sage: { label: 'Salvia', bg: 'bg-[#ECF6F0] border-[#C6E3D2]', defaultText: '#1E3D2D' },
  charcoal: { label: 'Carbón', bg: 'bg-[#1F1D2B] border-[#38344C]', defaultText: '#F4F2FA' },
};

const BUBBLE_COLORS = ['#8B7EC8', '#5B8FD9', '#D97793', '#4E9A81', '#52526B', '#B86BA3'];

const WALLPAPERS: Record<string, string> = {
  none: '',
  clouds: 'bg-[radial-gradient(circle_at_20%_20%,rgba(168,200,240,0.22),transparent_45%),radial-gradient(circle_at_80%_75%,rgba(242,184,198,0.22),transparent_45%)]',
  aurora: 'bg-[linear-gradient(145deg,rgba(139,126,200,0.14),rgba(168,200,240,0.14),rgba(242,184,198,0.14))]',
  dots: 'bg-[radial-gradient(rgba(139,126,200,0.22)_1px,transparent_1px)] [background-size:18px_18px]',
};

export const MessagesView: React.FC<{
  me: SelfUser;
  initialConversationId: number | null;
  wsLastEvent: { event: string; data: any } | null;
  onSendTyping: (recipientId: number, conversationId: number, isTyping: boolean) => void;
  onOpenProfile: (username: string) => void;
}> = ({ me, initialConversationId, wsLastEvent, onSendTyping, onOpenProfile }) => {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [notes, setNotes] = useState<NoteItem[]>([]);
  const [searchConv, setSearchConv] = useState('');
  const [activeConvId, setActiveConvId] = useState<number | null>(initialConversationId);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [activeOtherUser, setActiveOtherUser] = useState<PublicUser | null>(null);
  const [chatTheme, setChatTheme] = useState<ChatThemeConfig>({
    chatTheme: 'default',
    accentColor: '#8B7EC8',
    bubbleColor: '#8B7EC8',
    wallpaper: 'none',
  });

  const [msgText, setMsgText] = useState('');
  const [replyToMsg, setReplyToMsg] = useState<MessageItem | null>(null);
  const [typingFromOther, setTypingFromOther] = useState(false);
  const [showThemeDrawer, setShowThemeDrawer] = useState(false);
  const [showNewChat, setShowNewChat] = useState(false);
  const [userSearchQ, setUserSearchQ] = useState('');
  const [userSearchResults, setUserSearchResults] = useState<PublicUser[]>([]);

  // GIF picker inside chat
  const [showChatGif, setShowChatGif] = useState(false);
  const [gifQuery, setGifQuery] = useState('');
  const [gifResults, setGifResults] = useState<{ id: string; url: string; previewUrl: string }[]>([]);
  const [gifMessage, setGifMessage] = useState('');

  // Note composer & viewer
  const [showNoteComposer, setShowNoteComposer] = useState(false);
  const [noteContent, setNoteContent] = useState('');
  const [noteBg, setNoteBg] = useState('lavender');
  const [noteTextColor, setNoteTextColor] = useState('#2A224A');
  const [noteFont, setNoteFont] = useState<'sans' | 'serif' | 'mono' | 'script'>('sans');
  const [noteGif, setNoteGif] = useState('');
  const [noteHours, setNoteHours] = useState(24);
  const [musicSearchQ, setMusicSearchQ] = useState('');
  const [musicTracks, setMusicTracks] = useState<MusicTrack[]>([]);
  const [selectedMusic, setSelectedMusic] = useState<MusicTrack | null>(null);
  const [viewingNote, setViewingNote] = useState<NoteItem | null>(null);
  const [noteReplyText, setNoteReplyText] = useState('');
  const [playingAudioUrl, setPlayingAudioUrl] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const loadInbox = async () => {
    try {
      const [convRes, notesRes] = await Promise.all([
        apiFetch<{ conversations: ConversationItem[] }>('/api/conversations'),
        apiFetch<{ notes: NoteItem[] }>('/api/notes'),
      ]);
      setConversations(convRes.conversations || []);
      setNotes(notesRes.notes || []);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    loadInbox();
  }, []);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
    }
  }, [initialConversationId]);

  const loadConversationMessages = async (convId: number) => {
    try {
      const res = await apiFetch<{
        messages: MessageItem[];
        otherUser: PublicUser | null;
        theme: ChatThemeConfig;
      }>(`/api/conversations/${convId}/messages`);
      setMessages(res.messages || []);
      setActiveOtherUser(res.otherUser);
      setChatTheme(res.theme);
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
      );
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (activeConvId) {
      loadConversationMessages(activeConvId);
    }
  }, [activeConvId]);

  // Real-time WebSocket event handling
  useEffect(() => {
    if (!wsLastEvent) return;
    const { event, data } = wsLastEvent;
    if (event === 'message:new') {
      if (data.conversationId === activeConvId) {
        setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
        setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
        // Mark read immediately if open
        apiFetch(`/api/conversations/${data.conversationId}/messages`).catch(() => {});
      }
      loadInbox();
    } else if (event === 'message:read' && data.conversationId === activeConvId) {
      setMessages((prev) => prev.map((m) => (m.senderId === me.id ? { ...m, isRead: true, readAt: data.readAt } : m)));
    } else if (event === 'chat:typing' && data.conversationId === activeConvId) {
      setTypingFromOther(Boolean(data.isTyping));
    }
  }, [wsLastEvent]);

  useEffect(() => {
    if (!showNewChat) return;
    const timer = setTimeout(() => {
      apiFetch<{ users: PublicUser[] }>(`/api/users/search?q=${encodeURIComponent(userSearchQ)}`)
        .then((res) => setUserSearchResults(res.users.filter((u) => u.id !== me.id)))
        .catch(() => {});
    }, 200);
    return () => clearTimeout(timer);
  }, [showNewChat, userSearchQ]);

  const handleSendMessage = async (
    e?: React.FormEvent,
    overrideMedia?: { url: string; type: 'image' | 'gif' }
  ) => {
    e?.preventDefault();
    if (!activeConvId) return;
    if (!overrideMedia && !msgText.trim()) return;

    try {
      const res = await apiFetch<{ message: MessageItem }>(`/api/conversations/${activeConvId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: overrideMedia ? '' : msgText.trim(),
          mediaUrl: overrideMedia?.url || null,
          mediaType: overrideMedia?.type || 'text',
          replyToMessageId: replyToMsg?.id || null,
        }),
      });
      setMessages((prev) => [...prev, res.message]);
      setMsgText('');
      setReplyToMsg(null);
      if (activeOtherUser) onSendTyping(activeOtherUser.id, activeConvId, false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      loadInbox();
    } catch {
      // Ignore
    }
  };

  const handleUploadChatMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const res = await uploadMediaFile(file);
      await handleSendMessage(undefined, {
        url: res.url,
        type: res.mediaType === 'gif' ? 'gif' : 'image',
      });
    } catch {
      // Ignore
    }
  };

  const handleSearchGifs = async (q: string) => {
    setGifQuery(q);
    try {
      const res = await apiFetch<{ configured: boolean; gifs: any[]; message?: string }>(
        `/api/gifs/search?q=${encodeURIComponent(q || 'clouds')}`
      );
      setGifResults(res.gifs || []);
      setGifMessage(res.message || '');
    } catch {
      // Ignore
    }
  };

  const handleSaveChatTheme = async (next: ChatThemeConfig, reset = false) => {
    if (!activeConvId) return;
    try {
      const res = await apiFetch<{ theme: ChatThemeConfig }>(`/api/conversations/${activeConvId}/theme`, {
        method: 'PUT',
        body: JSON.stringify({ ...next, reset }),
      });
      setChatTheme(res.theme);
      loadInbox();
    } catch {
      // Ignore
    }
  };

  const handleStartConversation = async (userId: number) => {
    try {
      const res = await apiFetch<{ conversationId: number }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ userId }),
      });
      setShowNewChat(false);
      await loadInbox();
      setActiveConvId(res.conversationId);
    } catch {
      // Ignore
    }
  };

  const handleSearchMusic = async () => {
    if (!musicSearchQ.trim()) return;
    try {
      const res = await apiFetch<{ tracks: MusicTrack[] }>(
        `/api/music/search?q=${encodeURIComponent(musicSearchQ.trim())}`
      );
      setMusicTracks(res.tracks || []);
    } catch {
      // Ignore
    }
  };

  const togglePlayAudio = (url: string) => {
    if (!url) return;
    if (playingAudioUrl === url) {
      audioRef.current?.pause();
      setPlayingAudioUrl(null);
    } else {
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.play().catch(() => {});
        setPlayingAudioUrl(url);
      }
    }
  };

  const handleCreateNote = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          content: noteContent,
          bgColor: noteBg,
          textColor: noteTextColor,
          fontStyle: noteFont,
          gifUrl: noteGif || null,
          musicTitle: selectedMusic?.title || null,
          musicArtist: selectedMusic?.artist || null,
          musicPreviewUrl: selectedMusic?.previewUrl || null,
          musicCoverUrl: selectedMusic?.coverUrl || null,
          hours: noteHours,
        }),
      });
      setShowNoteComposer(false);
      setNoteContent('');
      setNoteGif('');
      setSelectedMusic(null);
      loadInbox();
    } catch {
      // Ignore
    }
  };

  const handleReplyNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!viewingNote || !noteReplyText.trim()) return;
    try {
      const res = await apiFetch<{ conversationId: number }>(`/api/notes/${viewingNote.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ content: noteReplyText.trim() }),
      });
      setNoteReplyText('');
      setViewingNote(null);
      await loadInbox();
      setActiveConvId(res.conversationId);
    } catch {
      // Ignore
    }
  };

  const myNote = notes.find((n) => n.authorId === me.id) || null;
  const filteredConvs = conversations.filter((c) => {
    if (!searchConv.trim()) return true;
    const q = searchConv.toLowerCase();
    return (
      c.otherUser?.username.toLowerCase().includes(q) ||
      c.otherUser?.alias.toLowerCase().includes(q)
    );
  });

  const chatForceDark = chatTheme.chatTheme === 'dark';
  const chatForceLight = chatTheme.chatTheme === 'light';
  const chatSurfaceClass = chatForceDark
    ? 'bg-[#0E0D15] text-[#F4F2FA] border-[#292638]'
    : chatForceLight
      ? 'bg-white text-[#191625] border-[#E6E0F4]'
      : 'bg-white dark:bg-[#14131C] border-[#E6E0F4] dark:border-[#242133]';

  return (
    <div className="space-y-4">
      <audio ref={audioRef} onEnded={() => setPlayingAudioUrl(null)} className="hidden" />

      {/* Top Notes Strip (visible on inbox or desktop) */}
      <div className={`${activeConvId ? 'hidden lg:block' : 'block'}`}>
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-xs font-semibold text-[#68617F] dark:text-[#A29BB8]">Notas</h3>
          <button
            type="button"
            onClick={() => setShowNoteComposer(true)}
            className="text-xs font-semibold text-[#8B7EC8] hover:underline"
          >
            {myNote ? 'Reemplazar mi nota' : 'Nueva nota'}
          </button>
        </div>

        <div className="flex items-start gap-4 overflow-x-auto no-scrollbar py-2">
          {/* My Note Bubble */}
          <button
            type="button"
            onClick={() => (myNote ? setViewingNote(myNote) : setShowNoteComposer(true))}
            className="flex flex-col items-center gap-1.5 shrink-0 w-20"
          >
            <div
              className={`px-2.5 py-1.5 rounded-2xl border text-[10px] leading-tight text-center max-w-[84px] truncate ${
                myNote
                  ? NOTE_BG_PRESETS[myNote.bgColor]?.bg || NOTE_BG_PRESETS.lavender.bg
                  : 'bg-[#F7F5FC] dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738] text-[#68617F]'
              }`}
              style={myNote ? { color: myNote.textColor } : undefined}
            >
              {myNote ? (myNote.content || (myNote.musicTitle ? `🎵 ${myNote.musicTitle}` : 'GIF')) : 'Tu nota...'}
            </div>
            <div className="relative">
              <UserAvatar user={me} size="md" />
              {!myNote && (
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#8B7EC8] text-white flex items-center justify-center border-2 border-white dark:border-[#0B0B10]">
                  <Plus size={11} />
                </span>
              )}
            </div>
            <span className="text-[11px] font-medium truncate max-w-[76px]">Tu nota</span>
          </button>

          {/* Other Users' Notes */}
          {notes
            .filter((n) => n.authorId !== me.id)
            .map((note) => {
              const preset = NOTE_BG_PRESETS[note.bgColor] || NOTE_BG_PRESETS.lavender;
              return (
                <button
                  key={note.id}
                  type="button"
                  onClick={() => setViewingNote(note)}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-20"
                >
                  <div
                    className={`px-2.5 py-1.5 rounded-2xl border text-[10px] leading-tight text-center max-w-[84px] truncate ${preset.bg}`}
                    style={{ color: note.textColor }}
                  >
                    {note.content || (note.musicTitle ? `🎵 ${note.musicTitle}` : 'GIF')}
                  </div>
                  <UserAvatar user={note.author} size="md" />
                  <span className="text-[11px] font-medium truncate max-w-[76px]">
                    {note.author?.alias}
                  </span>
                </button>
              );
            })}
        </div>
      </div>

      {/* Inbox + Chat Split Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[62vh]">
        {/* Inbox List */}
        <div
          className={`lg:col-span-5 space-y-3 ${
            activeConvId ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#68617F]" />
              <input
                type="text"
                value={searchConv}
                onChange={(e) => setSearchConv(e.target.value)}
                placeholder="Buscar conversaciones..."
                className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] pl-9 pr-3 py-2 text-xs outline-none focus:border-[#8B7EC8] min-h-[42px]"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowNewChat(true)}
              className="p-2.5 rounded-xl bg-[#8B7EC8] text-white hover:bg-[#7A6CB8] min-h-[42px] min-w-[42px] flex items-center justify-center"
              aria-label="Nueva conversación"
            >
              <Plus size={18} />
            </button>
          </div>

          {filteredConvs.length === 0 ? (
            <div className="py-14 text-center rounded-3xl bg-[#F7F5FC] dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#242133] p-5">
              <p className="text-sm font-medium">Sin conversaciones aún</p>
              <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1">
                Toca el botón + para iniciar un chat privado.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#E6E0F4] dark:divide-[#242133]">
              {filteredConvs.map((c) => {
                const isSelected = c.id === activeConvId;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setActiveConvId(c.id)}
                    className={`w-full flex items-center justify-between gap-3 py-3 px-2.5 rounded-2xl text-left transition-colors ${
                      isSelected
                        ? 'bg-[#EFEBF9] dark:bg-[#1F1D2C]'
                        : 'hover:bg-[#F7F5FC] dark:hover:bg-[#14131C]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar user={c.otherUser} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="text-sm font-semibold truncate">{c.otherUser?.alias}</span>
                          <VerificationBadge
                            badge={c.otherUser?.verificationBadge}
                            isVerified={c.otherUser?.isVerified}
                            isBot={c.otherUser?.isBot}
                            isOfficial={c.otherUser?.isOfficial}
                            size={13}
                          />
                        </div>
                        <p className="text-xs text-[#68617F] dark:text-[#A29BB8] truncate">
                          {c.lastMessage
                            ? c.lastMessage.content || (c.lastMessage.mediaType === 'gif' ? 'GIF' : 'Foto')
                            : 'Conversación iniciada'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="text-[11px] text-[#68617F] dark:text-[#A29BB8]">
                        {formatRelativeTime(c.lastMessageAt)}
                      </span>
                      {c.unreadCount > 0 && (
                        <span className="px-2 py-0.5 rounded-full bg-[#8B7EC8] text-white text-[10px] font-bold tabular-nums">
                          {c.unreadCount}
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Active Conversation Thread */}
        <div
          className={`lg:col-span-7 rounded-3xl border overflow-hidden flex flex-col min-h-[60vh] max-h-[75vh] ${chatSurfaceClass} ${
            WALLPAPERS[chatTheme.wallpaper] || ''
          } ${!activeConvId ? 'hidden lg:flex items-center justify-center' : 'flex'}`}
        >
          {!activeConvId ? (
            <div className="p-8 text-center">
              <p className="text-sm font-semibold">Tus mensajes privados</p>
              <p className="text-xs text-[#68617F] dark:text-[#A29BB8] mt-1">
                Selecciona una conversación o inicia una nueva para chatear en tiempo real.
              </p>
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="flex items-center justify-between px-4 py-3 border-b border-black/10 dark:border-white/10 backdrop-blur-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setActiveConvId(null)}
                    className="lg:hidden p-2 -ml-2"
                    aria-label="Volver a bandeja"
                  >
                    <ArrowLeft size={18} />
                  </button>
                  <button
                    type="button"
                    onClick={() => activeOtherUser && onOpenProfile(activeOtherUser.username)}
                    className="flex items-center gap-2.5 text-left min-w-0"
                  >
                    <UserAvatar user={activeOtherUser} size="sm" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1">
                        <span className="text-sm font-semibold truncate">{activeOtherUser?.alias}</span>
                        <VerificationBadge
                          badge={activeOtherUser?.verificationBadge}
                          isVerified={activeOtherUser?.isVerified}
                          isBot={activeOtherUser?.isBot}
                          isOfficial={activeOtherUser?.isOfficial}
                          size={13}
                        />
                      </div>
                      <p className="text-[11px] opacity-70 truncate">
                        {typingFromOther ? 'Escribiendo...' : `@${activeOtherUser?.username || ''}`}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setShowThemeDrawer(true)}
                    className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                    title="Personalizar chat"
                  >
                    <Palette size={17} style={{ color: chatTheme.accentColor }} />
                  </button>
                  {activeOtherUser && (
                    <>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch('/api/reports', {
                            method: 'POST',
                            body: JSON.stringify({
                              targetType: 'user',
                              targetId: activeOtherUser.id,
                              reason: 'Reporte desde chat',
                            }),
                          });
                        }}
                        className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
                        title="Reportar chat"
                      >
                        <Flag size={16} />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/users/${activeOtherUser.id}/block`, { method: 'POST' });
                          setActiveConvId(null);
                          loadInbox();
                        }}
                        className="p-2 rounded-xl hover:bg-red-500/10 text-[#D95B7B]"
                        title="Bloquear usuario"
                      >
                        <ShieldAlert size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Messages Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  const mine = m.senderId === me.id;
                  const replied = m.replyToMessageId
                    ? messages.find((x) => x.id === m.replyToMessageId)
                    : null;
                  return (
                    <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                      {replied && (
                        <div className="text-[10px] opacity-75 mb-1 px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/10 max-w-[72%] truncate">
                          Respondiendo: {replied.content || '[Archivo]'}
                        </div>
                      )}
                      <div className="group flex items-end gap-1.5 max-w-[78%]">
                        {mine && (
                          <button
                            type="button"
                            onClick={() => setReplyToMsg(m)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-current/60"
                            aria-label="Responder"
                          >
                            <Reply size={13} />
                          </button>
                        )}
                        <div
                          className={`rounded-2xl px-3.5 py-2 text-sm break-words ${
                            mine
                              ? 'text-white'
                              : chatForceDark
                                ? 'bg-[#1E1C2B] text-[#F4F2FA]'
                                : chatForceLight
                                  ? 'bg-[#F3F0FA] text-[#191625]'
                                  : 'bg-[#F7F5FC] dark:bg-[#1E1C2B]'
                          }`}
                          style={mine ? { backgroundColor: chatTheme.bubbleColor } : undefined}
                        >
                          {m.mediaUrl && (
                            <img
                              src={resolveMediaUrl(m.mediaUrl)}
                              alt="Adjunto"
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-56 object-cover mb-1.5"
                            />
                          )}
                          {m.content && <p className="whitespace-pre-line">{m.content}</p>}
                          <div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-75">
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {mine && (m.isRead ? <CheckCheck size={12} /> : <Check size={12} />)}
                          </div>
                        </div>
                        {!mine && (
                          <button
                            type="button"
                            onClick={() => setReplyToMsg(m)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-current/60"
                            aria-label="Responder"
                          >
                            <Reply size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Reply preview & GIF Drawer */}
              {replyToMsg && (
                <div className="px-4 py-1.5 bg-black/5 dark:bg-white/5 flex items-center justify-between text-xs">
                  <span className="truncate">Respondiendo: {replyToMsg.content || '[Multimedia]'}</span>
                  <button type="button" onClick={() => setReplyToMsg(null)}>
                    <X size={14} />
                  </button>
                </div>
              )}

              {showChatGif && (
                <div className="p-3 border-t border-black/10 dark:border-white/10 space-y-2 max-h-52 overflow-y-auto">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={gifQuery}
                      onChange={(e) => setGifQuery(e.target.value)}
                      placeholder="Buscar GIFs..."
                      className="flex-1 rounded-xl bg-black/5 dark:bg-white/10 px-3 py-1.5 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSearchGifs(gifQuery)}
                      className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-medium"
                    >
                      Buscar
                    </button>
                    <button type="button" onClick={() => setShowChatGif(false)} className="p-1.5">
                      <X size={15} />
                    </button>
                  </div>
                  {gifMessage && <p className="text-[11px] opacity-75">{gifMessage}</p>}
                  <div className="grid grid-cols-4 gap-2">
                    {gifResults.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setShowChatGif(false);
                          handleSendMessage(undefined, { url: g.url, type: 'gif' });
                        }}
                        className="aspect-square rounded-lg overflow-hidden"
                      >
                        <img src={g.previewUrl} alt="GIF" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Message Composer */}
              <form
                onSubmit={(e) => handleSendMessage(e)}
                className="p-3 border-t border-black/10 dark:border-white/10 flex items-center gap-2"
              >
                <label className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer" title="Enviar foto">
                  <ImagePlus size={18} />
                  <input type="file" accept="image/*" onChange={handleUploadChatMedia} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowChatGif(!showChatGif);
                    if (!showChatGif) handleSearchGifs('clouds');
                  }}
                  className="px-2 py-1 rounded-lg text-[11px] font-bold border border-current/25"
                >
                  GIF
                </button>
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => {
                    setMsgText(e.target.value);
                    if (activeOtherUser && activeConvId) {
                      onSendTyping(activeOtherUser.id, activeConvId, e.target.value.length > 0);
                    }
                  }}
                  placeholder="Escribe un mensaje..."
                  className="flex-1 rounded-xl bg-black/5 dark:bg-white/10 px-3.5 py-2 text-sm outline-none min-h-[42px]"
                />
                <button
                  type="submit"
                  className="p-2.5 rounded-xl text-white min-h-[42px] min-w-[42px] flex items-center justify-center"
                  style={{ backgroundColor: chatTheme.accentColor }}
                  aria-label="Enviar mensaje"
                >
                  <Send size={16} />
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Chat Theme Customization Modal */}
      {showThemeDrawer && activeConvId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Personalizar este chat</h3>
              <button type="button" onClick={() => setShowThemeDrawer(false)}>
                <X size={18} />
              </button>
            </div>

            <div>
              <p className="text-xs font-semibold mb-2">Tema de la conversación</p>
              <div className="grid grid-cols-3 gap-2">
                {(['default', 'light', 'dark'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => handleSaveChatTheme({ ...chatTheme, chatTheme: mode })}
                    className={`py-2 rounded-xl text-xs font-medium border ${
                      chatTheme.chatTheme === mode
                        ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133]'
                        : 'border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    {mode === 'default' ? 'General' : mode === 'light' ? 'Blanco' : 'Negro'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-2">Color de burbujas y acentos</p>
              <div className="flex items-center gap-2.5 flex-wrap">
                {BUBBLE_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => handleSaveChatTheme({ ...chatTheme, bubbleColor: hex, accentColor: hex })}
                    className={`w-8 h-8 rounded-full border-2 ${
                      chatTheme.bubbleColor === hex ? 'border-[#191625] dark:border-white scale-110' : 'border-transparent'
                    }`}
                    style={{ backgroundColor: hex }}
                    aria-label={hex}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="text-xs font-semibold mb-2">Papel tapiz</p>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'none', label: 'Ninguno' },
                  { id: 'clouds', label: 'Nubes suaves' },
                  { id: 'aurora', label: 'Aurora lavanda' },
                  { id: 'dots', label: 'Puntos celestes' },
                ].map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() => handleSaveChatTheme({ ...chatTheme, wallpaper: wp.id })}
                    className={`py-2 px-3 rounded-xl text-xs font-medium border text-left ${
                      chatTheme.wallpaper === wp.id
                        ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133]'
                        : 'border-[#E6E0F4] dark:border-[#2A2738]'
                    }`}
                  >
                    {wp.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => handleSaveChatTheme(chatTheme, true)}
              className="w-full py-2.5 rounded-xl border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <RotateCcw size={14} />
              <span>Restaurar apariencia predeterminada</span>
            </button>
          </div>
        </div>
      )}

      {/* New Conversation Modal */}
      {showNewChat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-3 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Nueva conversación</h3>
              <button type="button" onClick={() => setShowNewChat(false)}>
                <X size={18} />
              </button>
            </div>
            <input
              type="text"
              value={userSearchQ}
              onChange={(e) => setUserSearchQ(e.target.value)}
              placeholder="Buscar por usuario o alias..."
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
            />
            <div className="overflow-y-auto space-y-2">
              {userSearchResults.map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => handleStartConversation(u.id)}
                  className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[#F7F5FC] dark:hover:bg-[#191724] text-left"
                >
                  <UserAvatar user={u} size="sm" />
                  <div>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-semibold">{u.alias}</span>
                      <VerificationBadge
                        badge={u.verificationBadge}
                        isVerified={u.isVerified}
                        isBot={u.isBot}
                        isOfficial={u.isOfficial}
                        size={12}
                      />
                    </div>
                    <p className="text-[11px] text-[#68617F]">@{u.username}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Note Composer Modal */}
      {showNoteComposer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <form
            onSubmit={handleCreateNote}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Compartir nota</h3>
              <button type="button" onClick={() => setShowNoteComposer(false)}>
                <X size={18} />
              </button>
            </div>

            {/* Live Preview Card */}
            <div
              className={`rounded-2xl border p-4 text-center space-y-2 ${NOTE_BG_PRESETS[noteBg]?.bg}`}
              style={{ color: noteTextColor }}
            >
              <p
                className={`text-sm ${
                  noteFont === 'serif'
                    ? 'font-serif'
                    : noteFont === 'mono'
                      ? 'font-mono'
                      : noteFont === 'script'
                        ? 'font-script italic text-lg'
                        : ''
                }`}
              >
                {noteContent || 'Escribe un pensamiento breve...'}
              </p>
              {selectedMusic && (
                <div className="inline-flex items-center gap-2 text-xs font-medium opacity-90">
                  <Music size={13} />
                  <span>
                    {selectedMusic.title} · {selectedMusic.artist}
                  </span>
                </div>
              )}
              {noteGif && <img src={resolveMediaUrl(noteGif)} alt="GIF" className="mx-auto max-h-24 rounded-xl" />}
            </div>

            <textarea
              rows={2}
              maxLength={140}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Comparte lo que estás pensando o escuchando..."
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
            />

            {/* Colors & Font */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs font-semibold mb-1.5">Fondo</p>
                <div className="flex flex-wrap gap-1.5">
                  {Object.entries(NOTE_BG_PRESETS).map(([key, val]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setNoteBg(key);
                        setNoteTextColor(val.defaultText);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border ${
                        noteBg === key ? 'border-[#8B7EC8] font-semibold' : 'border-[#E6E0F4] dark:border-[#2A2738]'
                      }`}
                    >
                      {val.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold mb-1.5">Tipografía y expiración</p>
                <div className="flex gap-1.5">
                  <select
                    value={noteFont}
                    onChange={(e) => setNoteFont(e.target.value as any)}
                    className="flex-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2 py-1.5 text-xs"
                  >
                    <option value="sans">Moderna</option>
                    <option value="serif">Editorial</option>
                    <option value="script">Manuscrita</option>
                    <option value="mono">Mono</option>
                  </select>
                  <select
                    value={noteHours}
                    onChange={(e) => setNoteHours(Number(e.target.value))}
                    className="rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-2 py-1.5 text-xs"
                  >
                    <option value={1}>1h</option>
                    <option value={6}>6h</option>
                    <option value={12}>12h</option>
                    <option value={24}>24h</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Real Music Search */}
            <div className="space-y-2 pt-2 border-t border-[#E6E0F4] dark:border-[#2A2738]">
              <p className="text-xs font-semibold flex items-center gap-1.5">
                <Music size={14} className="text-[#8B7EC8]" />
                <span>Agregar canción (catálogo musical real)</span>
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={musicSearchQ}
                  onChange={(e) => setMusicSearchQ(e.target.value)}
                  placeholder="Buscar canción o artista..."
                  className="flex-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleSearchMusic}
                  className="px-3.5 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-medium"
                >
                  Buscar
                </button>
              </div>
              {musicTracks.length > 0 && (
                <div className="max-h-36 overflow-y-auto space-y-1.5">
                  {musicTracks.map((t) => (
                    <div
                      key={t.trackId}
                      className={`flex items-center justify-between p-2 rounded-xl border text-xs ${
                        selectedMusic?.trackId === t.trackId
                          ? 'border-[#8B7EC8] bg-[#EFEBF9] dark:bg-[#242133]'
                          : 'border-[#E6E0F4] dark:border-[#2A2738]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedMusic(t)}
                        className="flex items-center gap-2 text-left min-w-0 flex-1"
                      >
                        <img src={t.coverUrl} alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" />
                        <div className="min-w-0">
                          <p className="font-semibold truncate">{t.title}</p>
                          <p className="text-[11px] text-[#68617F] truncate">{t.artist}</p>
                        </div>
                      </button>
                      {t.previewUrl && (
                        <button
                          type="button"
                          onClick={() => togglePlayAudio(t.previewUrl)}
                          className="p-1.5 text-[#8B7EC8]"
                        >
                          {playingAudioUrl === t.previewUrl ? <Square size={14} /> : <Play size={14} />}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Optional GIF upload for Note */}
            <div className="flex items-center justify-between text-xs">
              <label className="cursor-pointer text-[#5B8FD9] hover:underline">
                <span>{noteGif ? 'Cambiar GIF adjunto' : 'Adjuntar GIF desde galería'}</span>
                <input
                  type="file"
                  accept="image/gif,image/webp,image/png,image/jpeg"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const up = await uploadMediaFile(f);
                    setNoteGif(up.url);
                  }}
                  className="hidden"
                />
              </label>
              {noteGif && (
                <button type="button" onClick={() => setNoteGif('')} className="text-[#D95B7B]">
                  Quitar GIF
                </button>
              )}
            </div>

            <button
              type="submit"
              className="w-full rounded-2xl bg-[#8B7EC8] text-white py-3 text-sm font-semibold min-h-[44px]"
            >
              Publicar nota
            </button>
          </form>
        </div>
      )}

      {/* Note Viewer Modal */}
      {viewingNote && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <UserAvatar user={viewingNote.author} size="sm" />
                <div>
                  <p className="text-xs font-semibold">{viewingNote.author?.alias}</p>
                  <p className="text-[11px] text-[#68617F]">@{viewingNote.author?.username}</p>
                </div>
              </div>
              <button type="button" onClick={() => setViewingNote(null)}>
                <X size={18} />
              </button>
            </div>

            <div
              className={`rounded-2xl border p-5 text-center space-y-3 ${
                NOTE_BG_PRESETS[viewingNote.bgColor]?.bg || NOTE_BG_PRESETS.lavender.bg
              }`}
              style={{ color: viewingNote.textColor }}
            >
              {viewingNote.content && (
                <p
                  className={`text-base ${
                    viewingNote.fontStyle === 'serif'
                      ? 'font-serif'
                      : viewingNote.fontStyle === 'mono'
                        ? 'font-mono'
                        : viewingNote.fontStyle === 'script'
                          ? 'font-script italic text-2xl'
                          : ''
                  }`}
                >
                  {viewingNote.content}
                </p>
              )}
              {viewingNote.gifUrl && (
                <img src={resolveMediaUrl(viewingNote.gifUrl)} alt="GIF" className="mx-auto max-h-40 rounded-xl" />
              )}
              {viewingNote.musicTitle && (
                <div className="flex items-center justify-center gap-3 pt-1">
                  {viewingNote.musicCoverUrl && (
                    <img src={viewingNote.musicCoverUrl} alt="" className="w-10 h-10 rounded-lg object-cover" />
                  )}
                  <div className="text-left text-xs">
                    <p className="font-semibold">{viewingNote.musicTitle}</p>
                    <p className="opacity-80">{viewingNote.musicArtist}</p>
                  </div>
                  {viewingNote.musicPreviewUrl && (
                    <button
                      type="button"
                      onClick={() => togglePlayAudio(viewingNote.musicPreviewUrl!)}
                      className="p-2 rounded-full bg-black/10"
                    >
                      {playingAudioUrl === viewingNote.musicPreviewUrl ? <Square size={14} /> : <Play size={14} />}
                    </button>
                  )}
                </div>
              )}
            </div>

            {viewingNote.authorId === me.id ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setViewingNote(null);
                    setShowNoteComposer(true);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] text-xs font-semibold"
                >
                  Reemplazar
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await apiFetch(`/api/notes/${viewingNote.id}`, { method: 'DELETE' });
                    setViewingNote(null);
                    loadInbox();
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#FFF1F4] text-[#C84361] text-xs font-semibold flex items-center gap-1"
                >
                  <Trash2 size={14} />
                  <span>Eliminar</span>
                </button>
              </div>
            ) : (
              <form onSubmit={handleReplyNote} className="flex gap-2">
                <input
                  type="text"
                  value={noteReplyText}
                  onChange={(e) => setNoteReplyText(e.target.value)}
                  placeholder="Responder a esta nota..."
                  className="flex-1 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2 text-xs"
                />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold">
                  Enviar
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
