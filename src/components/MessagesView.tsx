import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Flag,
  ImagePlus,
  MoreHorizontal,
  Music,
  Palette,
  Pencil,
  Plus,
  Reply,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { apiFetch, formatRelativeTime, resolveMediaUrl, uploadMediaFile } from '../lib/api';
import {
  ChatThemeConfig,
  ConversationItem,
  MessageItem,
  NoteItem,
  PublicUser,
  SelfUser,
} from '../types/clouw';
import { UserAvatar, VerificationBadge } from './BrandMark';
import { ConfirmModal } from './ConfirmModal';
import { formatSec, MusicBadgePlayer, MusicFragmentPicker, MusicSelection } from './MusicFragmentPicker';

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
  onChatOpenChange?: (isOpen: boolean) => void;
}> = ({ me, initialConversationId, wsLastEvent, onSendTyping, onOpenProfile, onChatOpenChange }) => {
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
  const [editingMsg, setEditingMsg] = useState<MessageItem | null>(null);
  const [msgMenuId, setMsgMenuId] = useState<number | null>(null);
  const [confirmDeleteMsg, setConfirmDeleteMsg] = useState<MessageItem | null>(null);
  const [confirmBlockUser, setConfirmBlockUser] = useState(false);
  const [confirmDeleteNote, setConfirmDeleteNote] = useState<NoteItem | null>(null);
  const [chatFeedback, setChatFeedback] = useState('');
  const [uploadingMedia, setUploadingMedia] = useState(false);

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
  const [noteMediaType, setNoteMediaType] = useState<'image' | 'gif'>('gif');
  const [showNoteGifPicker, setShowNoteGifPicker] = useState(false);
  const [noteGifQuery, setNoteGifQuery] = useState('');
  const [noteGifResults, setNoteGifResults] = useState<{ id: string; url: string; previewUrl: string }[]>([]);
  const [noteGifMsg, setNoteGifMsg] = useState('');
  const [uploadingNoteMedia, setUploadingNoteMedia] = useState(false);
  const [noteHours, setNoteHours] = useState(24);
  const [noteMusic, setNoteMusic] = useState<MusicSelection | null>(null);
  const [viewingNote, setViewingNote] = useState<NoteItem | null>(null);
  const [noteReplyText, setNoteReplyText] = useState('');

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const showTempFeedback = (msg: string) => {
    setChatFeedback(msg);
    setTimeout(() => setChatFeedback(''), 2600);
  };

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

  useEffect(() => {
    onChatOpenChange?.(Boolean(activeConvId));
    setMsgMenuId(null);
    setEditingMsg(null);
    setReplyToMsg(null);
    setTypingFromOther(false);
  }, [activeConvId]);

  useEffect(() => {
    if (!activeConvId) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showThemeDrawer && !confirmDeleteMsg && !confirmBlockUser) {
        setActiveConvId(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [activeConvId, showThemeDrawer, confirmDeleteMsg, confirmBlockUser]);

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
        apiFetch(`/api/conversations/${data.conversationId}/messages`).catch(() => {});
      }
      loadInbox();
    } else if (event === 'message:delivered' && data.conversationId === activeConvId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === me.id && !m.deliveredAt ? { ...m, deliveredAt: data.deliveredAt } : m
        )
      );
    } else if (event === 'message:read' && data.conversationId === activeConvId) {
      setMessages((prev) =>
        prev.map((m) =>
          m.senderId === me.id
            ? { ...m, isRead: true, readAt: data.readAt, deliveredAt: m.deliveredAt || data.readAt }
            : m
        )
      );
    } else if ((event === 'message:updated' || event === 'message:deleted') && data.message) {
      if (data.conversationId === activeConvId) {
        setMessages((prev) => prev.map((m) => (m.id === data.message.id ? data.message : m)));
      }
      loadInbox();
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

    // Handle editing an existing message
    if (editingMsg && !overrideMedia) {
      const clean = msgText.trim();
      if (!clean && !editingMsg.mediaUrl) {
        showTempFeedback('El mensaje no puede quedar vacío.');
        return;
      }
      try {
        const res = await apiFetch<{ message: MessageItem }>(`/api/messages/${editingMsg.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ content: clean }),
        });
        setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
        setEditingMsg(null);
        setMsgText('');
        loadInbox();
      } catch (err: any) {
        showTempFeedback(err.message || 'No se pudo editar el mensaje.');
      }
      return;
    }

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
      setMessages((prev) => (prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]));
      setMsgText('');
      setReplyToMsg(null);
      if (activeOtherUser) onSendTyping(activeOtherUser.id, activeConvId, false);
      setTimeout(() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      loadInbox();
    } catch (err: any) {
      showTempFeedback(err.message || 'No se pudo enviar el mensaje.');
    }
  };

  const handleDeleteMessage = async () => {
    if (!confirmDeleteMsg) return;
    try {
      const res = await apiFetch<{ message: MessageItem }>(`/api/messages/${confirmDeleteMsg.id}`, {
        method: 'DELETE',
      });
      setMessages((prev) => prev.map((m) => (m.id === res.message.id ? res.message : m)));
      if (editingMsg?.id === confirmDeleteMsg.id) {
        setEditingMsg(null);
        setMsgText('');
      }
      setConfirmDeleteMsg(null);
      loadInbox();
    } catch (err: any) {
      showTempFeedback(err.message || 'No se pudo eliminar el mensaje.');
      setConfirmDeleteMsg(null);
    }
  };

  const handleUploadChatMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    try {
      const res = await uploadMediaFile(file);
      await handleSendMessage(undefined, {
        url: res.url,
        type: res.mediaType === 'gif' ? 'gif' : 'image',
      });
    } catch (err: any) {
      showTempFeedback(err.message || 'No se pudo subir la imagen.');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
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
    } catch (err: any) {
      showTempFeedback(err.message || 'No se pudo iniciar la conversación.');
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
          mediaType: noteGif ? noteMediaType : null,
          musicTitle: noteMusic?.musicTitle || null,
          musicArtist: noteMusic?.musicArtist || null,
          musicPreviewUrl: noteMusic?.musicPreviewUrl || null,
          musicCoverUrl: noteMusic?.musicCoverUrl || null,
          musicStartSec: noteMusic?.musicStartSec ?? 0,
          musicDurationSec: noteMusic?.musicDurationSec ?? 15,
          hours: noteHours,
        }),
      });
      setShowNoteComposer(false);
      setNoteContent('');
      setNoteGif('');
      setNoteMediaType('gif');
      setShowNoteGifPicker(false);
      setNoteMusic(null);
      loadInbox();
    } catch {
      // Ignore
    }
  };

  const handleSearchNoteGifs = async (q: string) => {
    setNoteGifQuery(q);
    try {
      const res = await apiFetch<{ configured: boolean; gifs: any[]; message?: string }>(
        `/api/gifs/search?q=${encodeURIComponent(q || 'happy')}`
      );
      setNoteGifResults(res.gifs || []);
      setNoteGifMsg(res.message || '');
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
    ? 'bg-[#0E0D15] text-[#F4F2FA]'
    : chatForceLight
      ? 'bg-white text-[#191625]'
      : 'bg-white dark:bg-[#0B0B10] text-[#191625] dark:text-[#F4F2FA]';

  const getLastMessagePreview = (m: MessageItem | null) => {
    if (!m) return 'Conversación iniciada';
    if (m.isDeleted) return 'Mensaje eliminado';
    const prefix = m.senderId === me.id ? 'Tú: ' : '';
    if (m.content) return `${prefix}${m.content}`;
    return `${prefix}${m.mediaType === 'gif' ? 'GIF' : 'Foto'}`;
  };

  return (
    <div className="space-y-4">

      {/* Top Notes Strip (Inbox view) */}
      <div>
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
              className={`px-2.5 py-1.5 rounded-2xl border text-[10px] leading-tight text-center max-w-[92px] flex items-center justify-center gap-1 ${
                myNote
                  ? NOTE_BG_PRESETS[myNote.bgColor]?.bg || NOTE_BG_PRESETS.lavender.bg
                  : 'bg-[#F7F5FC] dark:bg-[#191724] border-[#E6E0F4] dark:border-[#2A2738] text-[#68617F]'
              }`}
              style={myNote ? { color: myNote.textColor } : undefined}
            >
              {myNote?.gifUrl && (
                <img
                  src={resolveMediaUrl(myNote.gifUrl)}
                  alt=""
                  className="w-4 h-4 rounded object-cover shrink-0"
                />
              )}
              <span className="truncate">
                {myNote
                  ? myNote.content ||
                    (myNote.musicTitle
                      ? `🎵 ${myNote.musicTitle}`
                      : myNote.gifUrl
                        ? myNote.mediaType === 'gif'
                          ? '🎞️ GIF'
                          : '📷 Foto'
                        : 'Nota')
                  : 'Tu nota...'}
              </span>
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
                    className={`px-2.5 py-1.5 rounded-2xl border text-[10px] leading-tight text-center max-w-[92px] flex items-center justify-center gap-1 ${preset.bg}`}
                    style={{ color: note.textColor }}
                  >
                    {note.gifUrl && (
                      <img
                        src={resolveMediaUrl(note.gifUrl)}
                        alt=""
                        className="w-4 h-4 rounded object-cover shrink-0"
                      />
                    )}
                    <span className="truncate">
                      {note.content ||
                        (note.musicTitle
                          ? `🎵 ${note.musicTitle}`
                          : note.gifUrl
                            ? note.mediaType === 'gif'
                              ? '🎞️ GIF'
                              : '📷 Foto'
                            : 'Nota')}
                    </span>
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

      {/* Inbox Conversation List */}
      <div className="space-y-3">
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
                  className={`w-full flex items-center justify-between gap-3 py-3 px-3 rounded-2xl text-left transition-colors ${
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
                        {getLastMessagePreview(c.lastMessage)}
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

      {/* FULLSCREEN Instagram-Style Conversation View */}
      {activeConvId && (
        <div
          className={`fixed inset-0 z-50 flex flex-col ${chatSurfaceClass} ${
            WALLPAPERS[chatTheme.wallpaper] || ''
          }`}
          onClick={() => setMsgMenuId(null)}
        >
          {/* Sticky Fullscreen Chat Header */}
          <div
            className={`shrink-0 px-4 pb-3 pt-3 safe-pt flex items-center justify-between border-b ${
              chatForceDark
                ? 'bg-[#0E0D15] border-white/10'
                : chatForceLight
                  ? 'bg-white border-black/10'
                  : 'bg-white dark:bg-[#0B0B10] border-black/10 dark:border-white/10'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setActiveConvId(null)}
                className="p-2 -ml-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
                aria-label="Volver a conversaciones"
              >
                <ArrowLeft size={20} />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (activeOtherUser) {
                    const uname = activeOtherUser.username;
                    setActiveConvId(null);
                    onOpenProfile(uname);
                  }
                }}
                className="flex items-center gap-2.5 text-left min-w-0 hover:opacity-85"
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
                    {typingFromOther ? 'Escribiendo...' : `@${activeOtherUser?.username || ''} · Toca para ver perfil`}
                  </p>
                </div>
              </button>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowThemeDrawer(true)}
                className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
                title="Personalizar chat"
                aria-label="Personalizar chat"
              >
                <Palette size={18} style={{ color: chatTheme.accentColor }} />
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
                      showTempFeedback('Conversación reportada al equipo administrativo.');
                    }}
                    className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 min-h-[40px] min-w-[40px] flex items-center justify-center"
                    title="Reportar chat"
                    aria-label="Reportar chat"
                  >
                    <Flag size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBlockUser(true)}
                    className="p-2 rounded-xl hover:bg-red-500/10 text-[#D95B7B] min-h-[40px] min-w-[40px] flex items-center justify-center"
                    title="Bloquear usuario"
                    aria-label="Bloquear usuario"
                  >
                    <ShieldAlert size={17} />
                  </button>
                </>
              )}
            </div>
          </div>

          {chatFeedback && (
            <div className="px-4 py-2 text-xs text-center bg-[#8B7EC8]/15 text-[#8B7EC8] font-medium">
              {chatFeedback}
            </div>
          )}

          {/* Scrollable Messages Area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
            {messages.length === 0 && (
              <div className="py-12 text-center space-y-2 opacity-75">
                <UserAvatar user={activeOtherUser} size="lg" className="mx-auto" />
                <p className="text-sm font-semibold">{activeOtherUser?.alias}</p>
                <p className="text-xs">@{activeOtherUser?.username} · Envía el primer mensaje</p>
              </div>
            )}

            {messages.map((m) => {
              const mine = m.senderId === me.id;
              const replied = m.replyToMessageId
                ? messages.find((x) => x.id === m.replyToMessageId)
                : null;
              const menuOpen = msgMenuId === m.id;

              return (
                <div key={m.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                  {replied && !m.isDeleted && (
                    <div className="text-[10px] opacity-75 mb-1 px-2.5 py-1 rounded-xl bg-black/5 dark:bg-white/10 max-w-[75%] truncate">
                      Respondiendo: {replied.isDeleted ? 'Mensaje eliminado' : replied.content || '[Archivo]'}
                    </div>
                  )}
                  <div className={`relative group flex items-end gap-1.5 max-w-[82%] sm:max-w-[68%]`}>
                    {mine && !m.isDeleted && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMsgMenuId(menuOpen ? null : m.id);
                          }}
                          className="p-1.5 rounded-full opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                          aria-label="Opciones del mensaje"
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {menuOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 bottom-8 z-30 w-36 rounded-2xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[#191625] dark:text-[#F4F2FA] shadow-xl py-1 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setMsgMenuId(null);
                                setEditingMsg(null);
                                setReplyToMsg(m);
                                inputRef.current?.focus();
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                            >
                              <Reply size={13} />
                              <span>Responder</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMsgMenuId(null);
                                setReplyToMsg(null);
                                setEditingMsg(m);
                                setMsgText(m.content || '');
                                inputRef.current?.focus();
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                            >
                              <Pencil size={13} />
                              <span>Editar</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMsgMenuId(null);
                                setConfirmDeleteMsg(m);
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 text-[#C84361] hover:bg-[#FFF1F4] dark:hover:bg-[#2C161E]"
                            >
                              <Trash2 size={13} />
                              <span>Eliminar</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    <div
                      className={`rounded-2xl px-3.5 py-2 text-sm break-words ${
                        m.isDeleted
                          ? 'border border-black/10 dark:border-white/15 opacity-70 italic text-xs'
                          : mine
                            ? 'text-white'
                            : chatForceDark
                              ? 'bg-[#1E1C2B] text-[#F4F2FA]'
                              : chatForceLight
                                ? 'bg-[#F3F0FA] text-[#191625]'
                                : 'bg-[#F7F5FC] dark:bg-[#1E1C2B]'
                      }`}
                      style={mine && !m.isDeleted ? { backgroundColor: chatTheme.bubbleColor } : undefined}
                    >
                      {m.isDeleted ? (
                        <p>Mensaje eliminado</p>
                      ) : (
                        <>
                          {m.mediaUrl && (
                            <img
                              src={resolveMediaUrl(m.mediaUrl)}
                              alt="Adjunto"
                              referrerPolicy="no-referrer"
                              className="rounded-xl max-h-64 object-cover mb-1.5"
                            />
                          )}
                          {m.content && <p className="whitespace-pre-line">{m.content}</p>}
                          <div className="flex items-center justify-end gap-1 mt-1 text-[10px] opacity-80">
                            {m.editedAt && <span>Editado ·</span>}
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString('es-ES', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {mine &&
                              (m.isRead ? (
                                <CheckCheck size={13} className="text-[#7DD3FC]" aria-label="Leído" />
                              ) : m.deliveredAt ? (
                                <CheckCheck size={13} className="opacity-75" aria-label="Recibido" />
                              ) : (
                                <Check size={13} className="opacity-70" aria-label="Enviado" />
                              ))}
                          </div>
                        </>
                      )}
                    </div>

                    {!mine && !m.isDeleted && (
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMsgMenuId(menuOpen ? null : m.id);
                          }}
                          className="p-1.5 rounded-full opacity-70 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                          aria-label="Opciones del mensaje"
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {menuOpen && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute left-0 bottom-8 z-30 w-36 rounded-2xl bg-white dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[#191625] dark:text-[#F4F2FA] shadow-xl py-1 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setMsgMenuId(null);
                                setEditingMsg(null);
                                setReplyToMsg(m);
                                inputRef.current?.focus();
                              }}
                              className="w-full px-3 py-2 text-left flex items-center gap-2 hover:bg-[#F7F5FC] dark:hover:bg-[#242133]"
                            >
                              <Reply size={13} />
                              <span>Responder</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <div ref={messagesEndRef} />
          </div>

          {/* Reply / Edit Banner */}
          {replyToMsg && (
            <div className="shrink-0 px-4 py-2 bg-black/5 dark:bg-white/5 flex items-center justify-between text-xs border-t border-black/5 dark:border-white/5">
              <span className="truncate">
                Respondiendo: {replyToMsg.content || '[Multimedia]'}
              </span>
              <button type="button" onClick={() => setReplyToMsg(null)} className="p-1">
                <X size={14} />
              </button>
            </div>
          )}

          {editingMsg && (
            <div className="shrink-0 px-4 py-2 bg-[#8B7EC8]/15 flex items-center justify-between text-xs border-t border-[#8B7EC8]/25">
              <span className="truncate font-medium text-[#8B7EC8]">
                Editando mensaje: {editingMsg.content || '[Multimedia]'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setEditingMsg(null);
                  setMsgText('');
                }}
                className="p-1"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* GIF Picker Drawer */}
          {showChatGif && (
            <div
              className={`shrink-0 p-3 border-t space-y-2 max-h-56 overflow-y-auto ${
                chatForceDark
                  ? 'bg-[#14131C] border-white/10'
                  : chatForceLight
                    ? 'bg-[#F9F8FD] border-black/10'
                    : 'bg-white dark:bg-[#14131C] border-black/10 dark:border-white/10'
              }`}
            >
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

          {/* Sticky Bottom Composer */}
          <form
            onSubmit={(e) => handleSendMessage(e)}
            className={`shrink-0 px-3 pt-3 pb-3 safe-pb-keyboard border-t flex items-center gap-2 ${
              chatForceDark
                ? 'bg-[#0E0D15] border-white/10'
                : chatForceLight
                  ? 'bg-white border-black/10'
                  : 'bg-white dark:bg-[#0B0B10] border-black/10 dark:border-white/10'
            }`}
          >
            {!editingMsg && (
              <>
                <label
                  className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer min-h-[40px] min-w-[40px] flex items-center justify-center"
                  title="Enviar imagen"
                >
                  <ImagePlus size={19} className={uploadingMedia ? 'animate-pulse text-[#8B7EC8]' : ''} />
                  <input type="file" accept="image/*" onChange={handleUploadChatMedia} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setShowChatGif(!showChatGif);
                    if (!showChatGif) handleSearchGifs('clouds');
                  }}
                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-bold border border-current/25"
                >
                  GIF
                </button>
              </>
            )}
            <input
              ref={inputRef}
              type="text"
              value={msgText}
              onChange={(e) => {
                setMsgText(e.target.value);
                if (!editingMsg && activeOtherUser && activeConvId) {
                  onSendTyping(activeOtherUser.id, activeConvId, e.target.value.length > 0);
                }
              }}
              placeholder={editingMsg ? 'Edita tu mensaje...' : 'Escribe un mensaje...'}
              className="flex-1 rounded-2xl bg-black/5 dark:bg-white/10 px-4 py-2.5 text-sm outline-none min-h-[44px]"
            />
            <button
              type="submit"
              className="p-2.5 rounded-2xl text-white min-h-[44px] min-w-[44px] flex items-center justify-center"
              style={{ backgroundColor: chatTheme.accentColor }}
              aria-label={editingMsg ? 'Guardar edición' : 'Enviar mensaje'}
            >
              {editingMsg ? <Check size={17} /> : <Send size={17} />}
            </button>
          </form>
        </div>
      )}

      {/* Chat Theme Customization Modal */}
      {showThemeDrawer && activeConvId && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 safe-pt safe-pb-keyboard overflow-y-auto">
          <form
            onSubmit={handleCreateNote}
            className="w-full max-w-md rounded-3xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] p-5 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">Compartir nota</h3>
              <button type="button" onClick={() => setShowNoteComposer(false)}>
                <X size={18} />
              </button>
            </div>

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
              {noteMusic && (
                <div className="inline-flex items-center gap-2 text-xs font-medium opacity-90">
                  <Music size={13} />
                  <span>
                    {noteMusic.musicTitle} · {noteMusic.musicArtist} ({formatSec(noteMusic.musicStartSec)}–{formatSec(noteMusic.musicStartSec + noteMusic.musicDurationSec)})
                  </span>
                </div>
              )}
              {noteGif && (
                <img
                  src={resolveMediaUrl(noteGif)}
                  alt={noteMediaType === 'gif' ? 'GIF animado' : 'Foto de nota'}
                  className="mx-auto max-h-28 rounded-xl object-contain"
                />
              )}
            </div>

            <textarea
              rows={2}
              maxLength={140}
              value={noteContent}
              onChange={(e) => setNoteContent(e.target.value)}
              placeholder="Comparte lo que estás pensando o escuchando..."
              className="w-full rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] px-3.5 py-2.5 text-sm"
            />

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

            <div className="pt-2 border-t border-[#E6E0F4] dark:border-[#2A2738]">
              <MusicFragmentPicker
                value={noteMusic}
                onChange={setNoteMusic}
                allowedDurations={[5, 10, 15, 30]}
                compact
              />
            </div>

            <div className="space-y-2 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-[#4A3F7A] dark:text-[#C7BCF7] font-medium">
                    <ImagePlus size={14} />
                    <span>
                      {uploadingNoteMedia
                        ? 'Subiendo...'
                        : noteGif
                          ? 'Cambiar foto / GIF'
                          : 'Subir foto o GIF'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,image/gif"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setUploadingNoteMedia(true);
                        try {
                          const up = await uploadMediaFile(f);
                          setNoteGif(up.url);
                          setNoteMediaType(up.mediaType === 'gif' ? 'gif' : 'image');
                        } finally {
                          setUploadingNoteMedia(false);
                          e.target.value = '';
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !showNoteGifPicker;
                      setShowNoteGifPicker(next);
                      if (next) handleSearchNoteGifs(noteGifQuery || 'clouds');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] text-xs font-bold"
                  >
                    Buscar GIF animado
                  </button>
                </div>
                {noteGif && (
                  <button
                    type="button"
                    onClick={() => {
                      setNoteGif('');
                      setNoteMediaType('gif');
                    }}
                    className="text-[#D95B7B] font-medium"
                  >
                    Quitar {noteMediaType === 'gif' ? 'GIF' : 'foto'}
                  </button>
                )}
              </div>

              {showNoteGifPicker && (
                <div className="rounded-2xl bg-[#F7F5FC] dark:bg-[#191724] border border-[#E6E0F4] dark:border-[#2A2738] p-2.5 space-y-2">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={noteGifQuery}
                      onChange={(e) => setNoteGifQuery(e.target.value)}
                      placeholder="Buscar GIF animado..."
                      className="flex-1 rounded-xl bg-white dark:bg-[#14131C] border border-[#E6E0F4] dark:border-[#2A2738] px-2.5 py-1.5 text-xs outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSearchNoteGifs(noteGifQuery)}
                      className="px-3 py-1.5 rounded-xl bg-[#8B7EC8] text-white text-xs font-semibold"
                    >
                      Buscar
                    </button>
                  </div>
                  {noteGifMsg && <p className="text-[11px] text-[#68617F]">{noteGifMsg}</p>}
                  <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto">
                    {noteGifResults.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          setNoteGif(g.url);
                          setNoteMediaType('gif');
                          setShowNoteGifPicker(false);
                        }}
                        className="aspect-square rounded-lg overflow-hidden border border-transparent hover:border-[#8B7EC8]"
                      >
                        <img src={g.previewUrl} alt="GIF animado" className="w-full h-full object-cover" />
                      </button>
                    ))}
                  </div>
                </div>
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 safe-pt safe-pb-keyboard">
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
                <div className="flex justify-center pt-1 text-[#191625] dark:text-[#F4F2FA]">
                  <MusicBadgePlayer
                    title={viewingNote.musicTitle}
                    artist={viewingNote.musicArtist}
                    previewUrl={viewingNote.musicPreviewUrl}
                    coverUrl={viewingNote.musicCoverUrl}
                    startSec={viewingNote.musicStartSec ?? 0}
                    durationSec={viewingNote.musicDurationSec ?? 15}
                  />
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
                  onClick={() => setConfirmDeleteNote(viewingNote)}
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

      {/* Confirmation Modals */}
      <ConfirmModal
        open={Boolean(confirmDeleteMsg)}
        title="Eliminar mensaje"
        message="¿Seguro que quieres eliminar este mensaje? Desaparecerá para ambos participantes."
        confirmLabel="Eliminar mensaje"
        onCancel={() => setConfirmDeleteMsg(null)}
        onConfirm={handleDeleteMessage}
      />

      <ConfirmModal
        open={confirmBlockUser}
        title={`Bloquear a @${activeOtherUser?.username || 'usuario'}`}
        message="Al bloquear a esta persona no podrá enviarte mensajes ni ver tu contenido."
        confirmLabel="Bloquear"
        onCancel={() => setConfirmBlockUser(false)}
        onConfirm={async () => {
          if (!activeOtherUser) return;
          await apiFetch(`/api/users/${activeOtherUser.id}/block`, { method: 'POST' });
          setConfirmBlockUser(false);
          setActiveConvId(null);
          loadInbox();
        }}
      />

      <ConfirmModal
        open={Boolean(confirmDeleteNote)}
        title="Eliminar tu nota"
        message="¿Deseas eliminar tu nota actual?"
        confirmLabel="Eliminar"
        onCancel={() => setConfirmDeleteNote(null)}
        onConfirm={async () => {
          if (!confirmDeleteNote) return;
          await apiFetch(`/api/notes/${confirmDeleteNote.id}`, { method: 'DELETE' });
          setConfirmDeleteNote(null);
          setViewingNote(null);
          loadInbox();
        }}
      />
    </div>
  );
};
