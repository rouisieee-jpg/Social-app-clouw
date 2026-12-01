import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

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

export const defaultNotificationPrefs: NotificationPrefs = {
  likes: true,
  comments: true,
  follows: true,
  messages: true,
  stories: true,
  official: true,
  invites: true,
};

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  username: text('username').notNull().unique(),
  alias: text('alias').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash'),
  dob: text('dob').notNull(),
  avatarUrl: text('avatar_url').default(''),
  coverUrl: text('cover_url').default('').notNull(),
  bio: text('bio').default('').notNull(),
  role: text('role').default('user').notNull(), // 'owner' | 'admin' | 'official' | 'bot' | 'user'
  accountStatus: text('account_status').default('active').notNull(), // 'active' | 'pending' | 'suspended' | 'rejected'
  approvalStatus: text('approval_status').default('approved').notNull(),
  isPrivate: boolean('is_private').default(false).notNull(),
  isVerified: boolean('is_verified').default(false).notNull(),
  verificationBadge: text('verification_badge').default('none').notNull(), // 'none' | 'verified' | 'official' | 'bot' | 'founder'
  verificationCategory: text('verification_category').default('').notNull(),
  isOfficial: boolean('is_official').default(false).notNull(),
  isBot: boolean('is_bot').default(false).notNull(),
  isTestAccount: boolean('is_test_account').default(false).notNull(),
  themePreference: text('theme_preference').default('auto').notNull(), // 'light' | 'dark' | 'auto'
  allowMessagesFrom: text('allow_messages_from').default('everyone').notNull(), // 'everyone' | 'followers'
  allowNotesReplies: boolean('allow_notes_replies').default(true).notNull(),
  inviteCodeUsed: text('invite_code_used'),
  acceptedRulesAt: timestamp('accepted_rules_at'),
  notificationPrefs: jsonb('notification_prefs').$type<NotificationPrefs>().default(defaultNotificationPrefs).notNull(),
  links: jsonb('links').$type<ProfileLink[]>().default([]).notNull(),
  closeFriendsRingColor: text('close_friends_ring_color').default('#34D399').notNull(),
  profileAccentColor: text('profile_accent_color').default('#8B7EC8').notNull(),
  profileTheme: text('profile_theme').default('default').notNull(),
  botFollowerBoost: integer('bot_follower_boost').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inviteCodes = pgTable('invite_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  status: text('status').default('available').notNull(), // 'available' | 'used' | 'expired' | 'revoked'
  createdByUserId: integer('created_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  usedByUserId: integer('used_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  assignedEmail: text('assigned_email'),
  expiresAt: timestamp('expires_at'),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const inviteRequests = pgTable('invite_requests', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  desiredUsername: text('desired_username').notNull(),
  message: text('message').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'approved' | 'rejected'
  generatedCodeId: integer('generated_code_id').references(() => inviteCodes.id, { onDelete: 'set null' }),
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const passwordResets = pgTable('password_resets', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  usedAt: timestamp('used_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const posts = pgTable('posts', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  mediaUrl: text('media_url').notNull(),
  mediaType: text('media_type').default('image').notNull(), // 'image' | 'video'
  mediaItems: jsonb('media_items').$type<PostMediaItem[]>().default([]).notNull(),
  photoTags: jsonb('photo_tags').$type<PostPhotoTag[]>().default([]).notNull(),
  caption: text('caption').default('').notNull(),
  location: text('location').default('').notNull(),
  hashtags: jsonb('hashtags').$type<string[]>().default([]).notNull(),
  mentions: jsonb('mentions').$type<string[]>().default([]).notNull(),
  visibility: text('visibility').default('everyone').notNull(), // 'everyone' | 'followers' | 'close_friends'
  allowComments: boolean('allow_comments').default(true).notNull(),
  allowReposts: boolean('allow_reposts').default(true).notNull(),
  musicTitle: text('music_title'),
  musicArtist: text('music_artist'),
  musicPreviewUrl: text('music_preview_url'),
  musicCoverUrl: text('music_cover_url'),
  musicStartSec: integer('music_start_sec').default(0).notNull(),
  musicDurationSec: integer('music_duration_sec').default(15).notNull(),
  status: text('status').default('published').notNull(), // 'published' | 'draft' | 'scheduled' | 'archived'
  scheduledFor: timestamp('scheduled_for'),
  isBotGenerated: boolean('is_bot_generated').default(false).notNull(),
  likesCount: integer('likes_count').default(0).notNull(),
  commentsCount: integer('comments_count').default(0).notNull(),
  repostsCount: integer('reposts_count').default(0).notNull(),
  botLikesBoost: integer('bot_likes_boost').default(0).notNull(),
  botRepostsBoost: integer('bot_reposts_boost').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const reposts = pgTable(
  'reposts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    isBotInteraction: boolean('is_bot_interaction').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reposts_unique_idx').on(table.postId, table.userId)]
);

export const postLikes = pgTable(
  'post_likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    isBotInteraction: boolean('is_bot_interaction').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('post_likes_unique_idx').on(table.postId, table.userId)]
);

export const savedPosts = pgTable(
  'saved_posts',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_posts_unique_idx').on(table.postId, table.userId)]
);

export const comments = pgTable('comments', {
  id: serial('id').primaryKey(),
  postId: integer('post_id').references(() => posts.id, { onDelete: 'cascade' }).notNull(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  parentCommentId: integer('parent_comment_id'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const follows = pgTable(
  'follows',
  {
    id: serial('id').primaryKey(),
    followerId: integer('follower_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    followingId: integer('following_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    status: text('status').default('accepted').notNull(), // 'accepted' | 'pending'
    isBotInteraction: boolean('is_bot_interaction').default(false).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('follows_unique_idx').on(table.followerId, table.followingId)]
);

export const blocks = pgTable(
  'blocks',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    blockedId: integer('blocked_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('blocks_unique_idx').on(table.blockerId, table.blockedId)]
);

export const stories = pgTable('stories', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  mediaUrl: text('media_url').notNull(),
  mediaType: text('media_type').default('image').notNull(), // 'image' | 'video'
  caption: text('caption').default('').notNull(),
  likesCount: integer('likes_count').default(0).notNull(),
  location: text('location').default('').notNull(),
  hashtags: text('hashtags').default('').notNull(),
  mentions: jsonb('mentions').$type<string[]>().default([]).notNull(),
  visibility: text('visibility').default('followers').notNull(), // 'followers' | 'close_friends'
  musicTitle: text('music_title'),
  musicArtist: text('music_artist'),
  musicPreviewUrl: text('music_preview_url'),
  musicCoverUrl: text('music_cover_url'),
  musicStartSec: integer('music_start_sec').default(0).notNull(),
  musicDurationSec: integer('music_duration_sec').default(15).notNull(),
  bgStyle: text('bg_style').default('').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const storyLikes = pgTable(
  'story_likes',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id').references(() => stories.id, { onDelete: 'cascade' }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('story_likes_unique_idx').on(table.storyId, table.userId)]
);

export const storyViews = pgTable(
  'story_views',
  {
    id: serial('id').primaryKey(),
    storyId: integer('story_id').references(() => stories.id, { onDelete: 'cascade' }).notNull(),
    viewerId: integer('viewer_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    viewedAt: timestamp('viewed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('story_views_unique_idx').on(table.storyId, table.viewerId)]
);

export const highlights = pgTable('highlights', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  title: text('title').notNull(),
  coverUrl: text('cover_url').notNull(),
  visibility: text('visibility').default('public').notNull(), // 'public' | 'close_friends' | 'custom'
  allowedUserIds: jsonb('allowed_user_ids').$type<number[]>().default([]).notNull(),
  musicTitle: text('music_title'),
  musicArtist: text('music_artist'),
  musicPreviewUrl: text('music_preview_url'),
  musicCoverUrl: text('music_cover_url'),
  musicStartSec: integer('music_start_sec').default(0).notNull(),
  musicDurationSec: integer('music_duration_sec').default(15).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const highlightItems = pgTable(
  'highlight_items',
  {
    id: serial('id').primaryKey(),
    highlightId: integer('highlight_id').references(() => highlights.id, { onDelete: 'cascade' }).notNull(),
    storyId: integer('story_id').references(() => stories.id, { onDelete: 'cascade' }).notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
  },
  (table) => [uniqueIndex('highlight_items_unique_idx').on(table.highlightId, table.storyId)]
);

export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    userAId: integer('user_a_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    userBId: integer('user_b_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('conversations_pair_idx').on(table.userAId, table.userBId)]
);

export const conversationThemes = pgTable(
  'conversation_themes',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    chatTheme: text('chat_theme').default('default').notNull(), // 'default' | 'light' | 'dark'
    accentColor: text('accent_color').default('#8B7EC8').notNull(),
    bubbleColor: text('bubble_color').default('#8B7EC8').notNull(),
    wallpaper: text('wallpaper').default('none').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('conversation_themes_unique_idx').on(table.conversationId, table.userId)]
);

export const messages = pgTable('messages', {
  id: serial('id').primaryKey(),
  conversationId: integer('conversation_id').references(() => conversations.id, { onDelete: 'cascade' }).notNull(),
  senderId: integer('sender_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').default('').notNull(),
  mediaUrl: text('media_url'),
  mediaType: text('media_type').default('text').notNull(), // 'text' | 'image' | 'gif'
  replyToMessageId: integer('reply_to_message_id'),
  storyReplyId: integer('story_reply_id'),
  isRead: boolean('is_read').default(false).notNull(),
  deliveredAt: timestamp('delivered_at'),
  readAt: timestamp('read_at'),
  editedAt: timestamp('edited_at'),
  isDeleted: boolean('is_deleted').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notes = pgTable('notes', {
  id: serial('id').primaryKey(),
  authorId: integer('author_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  content: text('content').default('').notNull(),
  bgColor: text('bg_color').default('lavender').notNull(),
  textColor: text('text_color').default('#1E1B2E').notNull(),
  fontStyle: text('font_style').default('sans').notNull(), // 'sans' | 'serif' | 'mono' | 'script'
  gifUrl: text('gif_url'),
  mediaType: text('media_type').default('gif').notNull(), // 'image' | 'gif'
  musicTitle: text('music_title'),
  musicArtist: text('music_artist'),
  musicPreviewUrl: text('music_preview_url'),
  musicCoverUrl: text('music_cover_url'),
  musicStartSec: integer('music_start_sec').default(0).notNull(),
  musicDurationSec: integer('music_duration_sec').default(15).notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const closeFriends = pgTable(
  'close_friends',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    friendUserId: integer('friend_user_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('close_friends_unique_idx').on(table.userId, table.friendUserId)]
);

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  recipientId: integer('recipient_id').references(() => users.id, { onDelete: 'cascade' }).notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  type: text('type').notNull(),
  entityType: text('entity_type'),
  entityId: integer('entity_id'),
  message: text('message').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const botsConfig = pgTable('bots_config', {
  id: serial('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }).notNull().unique(),
  category: text('category').notNull(),
  purpose: text('purpose').notNull(),
  behavior: text('behavior').notNull(),
  autoReplyEnabled: boolean('auto_reply_enabled').default(false).notNull(),
  autoReplyTemplate: text('auto_reply_template').default('').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id').references(() => users.id, { onDelete: 'set null' }),
  targetType: text('target_type').notNull(), // 'user' | 'post' | 'comment' | 'message'
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').default('').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'reviewed' | 'resolved' | 'dismissed'
  reviewedByUserId: integer('reviewed_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const mailboxMessages = pgTable('mailbox_messages', {
  id: serial('id').primaryKey(),
  isAnonymous: boolean('is_anonymous').default(false).notNull(),
  senderId: integer('sender_id').references(() => users.id, { onDelete: 'set null' }),
  category: text('category').notNull(), // 'opinion' | 'suggestion' | 'complaint' | 'comment' | 'report' | 'idea'
  content: text('content').notNull(),
  status: text('status').default('pending').notNull(), // 'pending' | 'reviewed' | 'attended' | 'archived'
  adminReply: text('admin_reply'),
  repliedByUserId: integer('replied_by_user_id').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mailboxAuditRefs = pgTable('mailbox_audit_refs', {
  id: serial('id').primaryKey(),
  mailboxId: integer('mailbox_id').references(() => mailboxMessages.id, { onDelete: 'cascade' }).notNull(),
  senderHash: text('sender_hash').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminLogs = pgTable('admin_logs', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: text('target_id'),
  details: text('details'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const uploadedMedia = pgTable('uploaded_media', {
  filename: text('filename').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  sizeBytes: integer('size_bytes').default(0).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const botInteractionBatches = pgTable('bot_interaction_batches', {
  id: serial('id').primaryKey(),
  adminUserId: integer('admin_user_id').references(() => users.id, { onDelete: 'set null' }),
  actionType: text('action_type').notNull(), // 'follow' | 'like' | 'repost'
  mode: text('mode').notNull(), // 'add' | 'remove'
  targetUserId: integer('target_user_id').references(() => users.id, { onDelete: 'set null' }),
  targetPostId: integer('target_post_id').references(() => posts.id, { onDelete: 'set null' }),
  botIds: jsonb('bot_ids').$type<number[]>().default([]).notNull(),
  affectedBotIds: jsonb('affected_bot_ids').$type<number[]>().default([]).notNull(),
  count: integer('count').default(0).notNull(),
  boostDelta: integer('boost_delta').default(0).notNull(),
  revertedAt: timestamp('reverted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many, one }) => ({
  posts: many(posts),
  stories: many(stories),
  highlights: many(highlights),
  notes: many(notes),
  botConfig: one(botsConfig, {
    fields: [users.id],
    references: [botsConfig.userId],
  }),
}));

export const postsRelations = relations(posts, ({ one, many }) => ({
  author: one(users, {
    fields: [posts.authorId],
    references: [users.id],
  }),
  comments: many(comments),
  likes: many(postLikes),
}));

export const commentsRelations = relations(comments, ({ one }) => ({
  post: one(posts, {
    fields: [comments.postId],
    references: [posts.id],
  }),
  author: one(users, {
    fields: [comments.authorId],
    references: [users.id],
  }),
}));
