import type { Server as HttpServer } from 'http';
import { and, isNull, ne } from 'drizzle-orm';
import { WebSocketServer, WebSocket } from 'ws';
import { db } from '../db/index.ts';
import { messages } from '../db/schema.ts';
import { ensureSeeded } from './seed.ts';
import { parseCookies, SESSION_COOKIE_NAME, verifyToken } from './security.ts';

const userSockets = new Map<number, Set<WebSocket>>();

export function setupWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', async (ws, req) => {
    await ensureSeeded();
    const reqUrl = new URL(req.url || '/ws', 'http://localhost');
    const ticket = reqUrl.searchParams.get('ticket');
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME];

    const payload = verifyToken(ticket || cookieToken || '');
    if (!payload) {
      ws.close(4001, 'Unauthorized');
      return;
    }

    const userId = payload.userId;
    if (!userSockets.has(userId)) {
      userSockets.set(userId, new Set());
    }
    userSockets.get(userId)!.add(ws);

    ws.send(JSON.stringify({ event: 'ws:ready', data: { userId } }));

    // Mark undelivered messages in conversations involving this user as delivered
    try {
      const now = new Date();
      const updated = await db
        .update(messages)
        .set({ deliveredAt: now })
        .where(and(ne(messages.senderId, userId), isNull(messages.deliveredAt)))
        .returning({
          id: messages.id,
          conversationId: messages.conversationId,
          senderId: messages.senderId,
        });
      if (updated.length > 0) {
        const bySender = new Map<string, { senderId: number; conversationId: number }>();
        for (const row of updated) {
          bySender.set(`${row.senderId}:${row.conversationId}`, {
            senderId: row.senderId,
            conversationId: row.conversationId,
          });
        }
        for (const item of bySender.values()) {
          sendToUser(item.senderId, 'message:delivered', {
            conversationId: item.conversationId,
            deliveredAt: now.toISOString(),
          });
        }
      }
    } catch {
      // Non-critical delivery update
    }

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg?.event === 'chat:typing' && typeof msg.recipientId === 'number' && typeof msg.conversationId === 'number') {
          sendToUser(msg.recipientId, 'chat:typing', {
            conversationId: msg.conversationId,
            userId,
            isTyping: Boolean(msg.isTyping),
          });
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      const set = userSockets.get(userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) {
          userSockets.delete(userId);
        }
      }
    });
  });

  return wss;
}

export function sendToUser(userId: number, event: string, data: unknown): void {
  const sockets = userSockets.get(userId);
  if (!sockets || sockets.size === 0) return;
  const payload = JSON.stringify({ event, data });
  for (const sock of sockets) {
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(payload);
    }
  }
}

export function isUserOnline(userId: number): boolean {
  const sockets = userSockets.get(userId);
  return Boolean(sockets && sockets.size > 0);
}
