import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import { parseCookies, SESSION_COOKIE_NAME, verifyToken } from './security.ts';

const userSockets = new Map<number, Set<WebSocket>>();

export function setupWebSocketServer(server: HttpServer) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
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
