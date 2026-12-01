export type ThemePreference = 'light' | 'dark' | 'auto';
export type VerificationBadgeType = 'none' | 'verified' | 'official' | 'bot' | 'founder';

export interface NotificationPrefs {
  likes: boolean;
  comments: boolean;
  follows: boolean;
  messages: boolean;
  stories: boolean;
  official: boolean;
  invites: boolean;
}

export interface ProfileLink {
  label: string;
  url: string;
}

export interface PostMediaItem {
  url: string;
  mediaType: 'image' | 'video';
  altText?: string;
}

export interface PostPhotoTag {
  mediaIndex: number;
  username: string;
  x: number;
  y: number;
}

export interface PublicUser {
  id: number;
  uid: string;
  username: string;
  alias: string;
  avatarUrl: string;
  coverUrl: string;
  bio: string;
  role: 'owner' | 'admin' | 'official' | 'bot' | 'user';
  accountStatus: 'active' | 'pending' | 'suspended' | 'rejected';
  isPrivate: boolean;
  isVerified: boolean;
  verificationBadge: VerificationBadgeType;
  verificationCategory: string;
  isOfficial: boolean;
  isBot: boolean;
  isTestAccount: boolean;
  allowMessagesFrom: 'everyone' | 'followers';
  allowNotesReplies: boolean;
  links?: ProfileLink[];
  closeFriendsRingColor?: string;
  profileAccentColor?: string;
  profileTheme?: string;
  createdAt: string;
}

export interface SelfUser extends PublicUser {
  email: string;
  dob: string;
  approvalStatus: string;
  themePreference: ThemePreference;
  notificationPrefs: NotificationPrefs;
  inviteCodeUsed: string | null;
  acceptedRulesAt: string | null;
}

export interface PostItem {
  id: number;
  authorId: number;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  mediaItems?: PostMediaItem[];
  photoTags?: PostPhotoTag[];
  caption: string;
  location?: string;
  hashtags?: string[];
  mentions?: string[];
  visibility?: 'everyone' | 'followers' | 'close_friends';
  allowComments?: boolean;
  allowReposts?: boolean;
  musicTitle?: string | null;
  musicArtist?: string | null;
  musicPreviewUrl?: string | null;
  musicCoverUrl?: string | null;
  musicStartSec?: number;
  musicDurationSec?: number;
  status: string;
  isBotGenerated: boolean;
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  createdAt: string;
  updatedAt: string;
  author: PublicUser | null;
  isLiked: boolean;
  isSaved: boolean;
  isReposted?: boolean;
  repostedBy?: PublicUser | null;
  repostedAt?: string | null;
  feedEntryId?: string;
}

export interface CommentItem {
  id: number;
  postId: number;
  authorId: number;
  parentCommentId: number | null;
  content: string;
  createdAt: string;
  author: PublicUser | null;
}

export interface StoryItem {
  id: number;
  authorId: number;
  mediaUrl: string;
  mediaType: 'image' | 'video';
  caption: string;
  likesCount?: number;
  isLiked?: boolean;
  location?: string;
  hashtags?: string;
  mentions?: string[];
  visibility?: 'followers' | 'close_friends';
  musicTitle?: string | null;
  musicArtist?: string | null;
  musicPreviewUrl?: string | null;
  musicCoverUrl?: string | null;
  musicStartSec?: number;
  musicDurationSec?: number;
  bgStyle?: string;
  expiresAt: string;
  createdAt: string;
  viewed?: boolean;
  viewsCount?: number;
}

export interface StoryGroup {
  author: PublicUser;
  stories: StoryItem[];
  hasUnviewed: boolean;
  hasCloseFriends?: boolean;
  hasCloseFriendsUnviewed?: boolean;
}

export interface HighlightItem {
  id: number;
  userId: number;
  title: string;
  coverUrl: string;
  visibility?: 'public' | 'close_friends' | 'custom';
  allowedUserIds?: number[];
  musicTitle?: string | null;
  musicArtist?: string | null;
  musicPreviewUrl?: string | null;
  musicCoverUrl?: string | null;
  musicStartSec?: number;
  musicDurationSec?: number;
  createdAt: string;
  stories: StoryItem[];
}

export interface ChatThemeConfig {
  chatTheme: 'default' | 'light' | 'dark';
  accentColor: string;
  bubbleColor: string;
  wallpaper: string;
}

export interface MessageItem {
  id: number;
  conversationId: number;
  senderId: number;
  content: string;
  mediaUrl: string | null;
  mediaType: 'text' | 'image' | 'gif';
  replyToMessageId: number | null;
  storyReplyId: number | null;
  isRead: boolean;
  deliveredAt?: string | null;
  readAt: string | null;
  editedAt?: string | null;
  isDeleted?: boolean;
  createdAt: string;
}

export interface ConversationItem {
  id: number;
  lastMessageAt: string;
  otherUser: PublicUser | null;
  lastMessage: MessageItem | null;
  unreadCount: number;
  theme: ChatThemeConfig;
}

export interface NoteItem {
  id: number;
  authorId: number;
  content: string;
  bgColor: string;
  textColor: string;
  fontStyle: 'sans' | 'serif' | 'mono' | 'script';
  gifUrl: string | null;
  mediaType?: 'image' | 'gif';
  musicTitle: string | null;
  musicArtist: string | null;
  musicPreviewUrl: string | null;
  musicCoverUrl: string | null;
  musicStartSec?: number;
  musicDurationSec?: number;
  expiresAt: string;
  createdAt: string;
  author: PublicUser | null;
}

export interface NotificationItem {
  id: number;
  recipientId: number;
  actorId: number | null;
  type: string;
  entityType: string | null;
  entityId: number | null;
  message: string;
  isRead: boolean;
  createdAt: string;
  actor: PublicUser | null;
}

export interface MusicTrack {
  trackId: number;
  title: string;
  artist: string;
  album: string;
  coverUrl: string;
  previewUrl: string;
  durationSec?: number;
  previewDurationSec?: number;
}

export interface InviteCodeItem {
  id: number;
  code: string;
  status: 'available' | 'used' | 'expired' | 'revoked';
  assignedEmail: string | null;
  expiresAt: string | null;
  usedAt: string | null;
  createdAt: string;
  usedBy: { id: number; username: string; alias: string } | null;
}

export interface InviteRequestItem {
  id: number;
  email: string;
  desiredUsername: string;
  message: string;
  status: 'pending' | 'approved' | 'rejected';
  generatedCode: string | null;
  createdAt: string;
}

export interface MailboxAdminItem {
  id: number;
  isAnonymous: boolean;
  category: string;
  content: string;
  status: 'pending' | 'reviewed' | 'attended' | 'archived';
  adminReply: string | null;
  createdAt: string;
  updatedAt: string;
  sender: PublicUser | null;
}

export interface BotInteractionBatchItem {
  id: number;
  adminUserId: number | null;
  actionType: 'follow' | 'like' | 'repost';
  mode: 'add' | 'remove';
  targetUserId: number | null;
  targetPostId: number | null;
  botIds: number[];
  affectedBotIds: number[];
  count: number;
  boostDelta?: number;
  revertedAt: string | null;
  createdAt: string;
  targetUser?: PublicUser | null;
  targetPost?: { id: number; caption: string; mediaUrl: string } | null;
  bots?: PublicUser[];
}
