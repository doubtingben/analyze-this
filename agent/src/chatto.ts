import WebSocket from 'ws';
import type { JsonValue } from '@bufbuild/protobuf';
import {
    RealtimeClientFrame,
    RealtimeServerFrame,
} from './gen/chatto/realtime/v1/realtime_pb.js';
import {
    CreateMessageRequest,
    CreateMessageResponse,
    GetMessageRequest,
    GetMessageResponse,
} from './gen/chatto/api/v1/messages_pb.js';
import { GetViewerResponse } from './gen/chatto/api/v1/viewer_pb.js';
import {
    GetRoomEventsRequest,
    GetRoomEventsResponse,
} from './gen/chatto/api/v1/room_timeline_pb.js';
import { GetUserRequest, GetUserResponse } from './gen/chatto/api/v1/member_directory_pb.js';
import { JoinRoomRequest, JoinRoomResponse, RoomKind } from './gen/chatto/api/v1/rooms_pb.js';
import type { Room } from './gen/chatto/api/v1/rooms_pb.js';
import { GetRoomRequest, GetRoomResponse } from './gen/chatto/api/v1/room_directory_pb.js';
import { PresenceStatus, UpdatePresenceRequest } from './gen/chatto/api/v1/presence_pb.js';
import type { Message as ChattoMessage } from './gen/chatto/api/v1/message_types_pb.js';
import type { User } from './gen/chatto/api/v1/users_pb.js';

// Chatto's realtime protocol version this client speaks. Matches the vendored
// chatto.realtime.v1 types under src/gen (server 0.4.x).
const REALTIME_PROTOCOL_VERSION = 1;

const JSON_PARSE_OPTIONS = { ignoreUnknownFields: true };

export interface ChattoClientOptions {
    /** Base HTTP URL of the Chatto server, e.g. http://nixos-back-channel:4000 */
    baseUrl: string;
    /** Opaque bearer token for the bot account. */
    token: string;
}

export interface IncomingRoomMessage {
    message: ChattoMessage;
    authorName: string;
}

export type RoomMessageHandler = (incoming: IncomingRoomMessage) => void | Promise<void>;

export class ChattoClient {
    private readonly baseUrl: string;
    private readonly token: string;
    private readonly userCache = new Map<string, User>();
    private readonly roomCache = new Map<string, Room>();

    private ws: WebSocket | null = null;
    private stopped = false;
    private reconnectDelayMs = 2000;
    private heartbeatWatchdog: NodeJS.Timeout | null = null;
    private heartbeatIntervalSeconds = 30;
    private presenceTimer: NodeJS.Timeout | null = null;
    private onRoomMessage: RoomMessageHandler | null = null;

    constructor(options: ChattoClientOptions) {
        this.baseUrl = options.baseUrl.replace(/\/+$/, '');
        this.token = options.token;
    }

    // --- ConnectRPC (JSON over HTTP) ---

    private async callConnect(service: string, method: string, request: JsonValue): Promise<JsonValue> {
        const url = `${this.baseUrl}/api/connect/${service}/${method}`;
        const response = await fetch(url, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${this.token}`,
                'Content-Type': 'application/json',
                'Connect-Protocol-Version': '1',
            },
            body: JSON.stringify(request),
        });

        const text = await response.text();
        if (!response.ok) {
            let detail = text;
            try {
                const parsed = JSON.parse(text);
                detail = `${parsed.code || 'error'}: ${parsed.message || text}`;
            } catch {
                // keep raw body
            }
            throw new Error(`Chatto ${service}/${method} failed (HTTP ${response.status}): ${detail}`);
        }
        return JSON.parse(text) as JsonValue;
    }

    async getViewer(): Promise<User> {
        const json = await this.callConnect('chatto.api.v1.ViewerService', 'GetViewer', {});
        const viewer = GetViewerResponse.fromJson(json, JSON_PARSE_OPTIONS);
        const profile = viewer.user?.profile;
        if (!profile) {
            throw new Error('Chatto GetViewer returned no user profile');
        }
        this.userCache.set(profile.id, profile);
        return profile;
    }

    async getUser(userId: string): Promise<User | null> {
        const cached = this.userCache.get(userId);
        if (cached) {
            return cached;
        }
        try {
            const request = new GetUserRequest({ target: { case: 'userId', value: userId } });
            const json = await this.callConnect('chatto.api.v1.UserService', 'GetUser', request.toJson());
            const response = GetUserResponse.fromJson(json, JSON_PARSE_OPTIONS);
            const user = response.user?.user;
            if (user) {
                this.userCache.set(user.id, user);
                return user;
            }
        } catch (error) {
            console.error(`Failed to look up Chatto user ${userId}:`, error);
        }
        return null;
    }

    async getUserName(userId: string): Promise<string> {
        const user = await this.getUser(userId);
        return user?.displayName || user?.login || userId;
    }

    /** Join a room. Idempotent when already a member. */
    async joinRoom(roomId: string): Promise<void> {
        const request = new JoinRoomRequest({ roomId });
        const json = await this.callConnect('chatto.api.v1.RoomService', 'JoinRoom', request.toJson());
        const response = JoinRoomResponse.fromJson(json, JSON_PARSE_OPTIONS);
        console.log(`Joined Chatto room ${response.room?.name ?? roomId} (${roomId}).`);
    }

    async getRoom(roomId: string): Promise<Room | null> {
        const cached = this.roomCache.get(roomId);
        if (cached) {
            return cached;
        }
        try {
            const request = new GetRoomRequest({ roomId });
            const json = await this.callConnect('chatto.api.v1.RoomDirectoryService', 'GetRoom', request.toJson());
            const response = GetRoomResponse.fromJson(json, JSON_PARSE_OPTIONS);
            const room = response.room?.room;
            if (room) {
                this.roomCache.set(room.id, room);
                return room;
            }
        } catch (error) {
            console.error(`Failed to look up Chatto room ${roomId}:`, error);
        }
        return null;
    }

    async isDmRoom(roomId: string): Promise<boolean> {
        const room = await this.getRoom(roomId);
        return room?.kind === RoomKind.DM;
    }

    async getMessage(roomId: string, eventId: string): Promise<ChattoMessage | null> {
        const request = new GetMessageRequest({ roomId, eventId });
        const json = await this.callConnect('chatto.api.v1.MessageService', 'GetMessage', request.toJson());
        const response = GetMessageResponse.fromJson(json, JSON_PARSE_OPTIONS);
        return response.message ?? null;
    }

    async sendMessage(
        roomId: string,
        body: string,
        options: { inReplyTo?: string; threadRootEventId?: string } = {},
    ): Promise<ChattoMessage | null> {
        const request = new CreateMessageRequest({
            roomId,
            body,
            inReplyTo: options.inReplyTo ?? '',
            threadRootEventId: options.threadRootEventId ?? '',
        });
        const json = await this.callConnect('chatto.api.v1.MessageService', 'CreateMessage', request.toJson());
        const response = CreateMessageResponse.fromJson(json, JSON_PARSE_OPTIONS);
        return response.message ?? null;
    }

    /**
     * Fetch the most recent messages in a room, oldest first. Also warms the
     * user cache from the response's included users.
     */
    async getRecentRoomMessages(roomId: string, limit: number): Promise<IncomingRoomMessage[]> {
        const request = new GetRoomEventsRequest({ roomId, limit });
        const json = await this.callConnect('chatto.api.v1.RoomService', 'GetRoomEvents', request.toJson());
        const response = GetRoomEventsResponse.fromJson(json, JSON_PARSE_OPTIONS);
        const page = response.page;
        if (!page) {
            return [];
        }

        for (const [id, user] of Object.entries(page.includes?.users ?? {})) {
            this.userCache.set(id, user);
        }

        const messages: IncomingRoomMessage[] = [];
        for (const event of page.events) {
            if (event.event.case !== 'messagePosted') {
                continue;
            }
            const message = event.event.value.message;
            if (!message || message.body === undefined) {
                continue;
            }
            const author = this.userCache.get(message.actorId);
            messages.push({
                message,
                authorName: author?.displayName || author?.login || message.actorId,
            });
        }
        return messages;
    }

    // --- Realtime WebSocket ---

    start(onRoomMessage: RoomMessageHandler): void {
        this.onRoomMessage = onRoomMessage;
        this.stopped = false;
        this.connectRealtime();
    }

    stop(): void {
        this.stopped = true;
        this.clearWatchdog();
        this.stopPresenceRefresh();
        this.ws?.terminate();
        this.ws = null;
    }

    /**
     * Chatto presence is a server-side record that expires unless refreshed,
     * so send ONLINE periodically while the realtime stream is connected.
     */
    private startPresenceRefresh(): void {
        this.stopPresenceRefresh();
        const refresh = async () => {
            try {
                const request = new UpdatePresenceRequest({
                    status: PresenceStatus.ONLINE,
                    userSelected: false,
                });
                await this.callConnect('chatto.api.v1.MyAccountService', 'UpdatePresence', request.toJson());
            } catch (error) {
                console.error('Failed to refresh Chatto presence:', error);
            }
        };
        void refresh();
        this.presenceTimer = setInterval(refresh, 60_000);
    }

    private stopPresenceRefresh(): void {
        if (this.presenceTimer) {
            clearInterval(this.presenceTimer);
            this.presenceTimer = null;
        }
    }

    private realtimeUrl(): string {
        return this.baseUrl.replace(/^http/, 'ws') + '/api/realtime';
    }

    private connectRealtime(): void {
        if (this.stopped) {
            return;
        }

        const ws = new WebSocket(this.realtimeUrl());
        ws.binaryType = 'nodebuffer';
        this.ws = ws;

        ws.on('open', () => {
            const hello = new RealtimeClientFrame({
                frame: {
                    case: 'hello',
                    value: {
                        protocolVersion: REALTIME_PROTOCOL_VERSION,
                        bearerToken: this.token,
                    },
                },
            });
            ws.send(hello.toBinary());
        });

        ws.on('message', (data: Buffer) => {
            let frame: RealtimeServerFrame;
            try {
                frame = RealtimeServerFrame.fromBinary(new Uint8Array(data));
            } catch (error) {
                console.error('Failed to decode Chatto realtime frame:', error);
                return;
            }
            this.handleServerFrame(ws, frame);
        });

        ws.on('error', (error) => {
            console.error('Chatto realtime socket error:', error.message);
        });

        ws.on('close', () => {
            this.clearWatchdog();
            this.stopPresenceRefresh();
            if (this.ws === ws) {
                this.ws = null;
            }
            this.scheduleReconnect();
        });
    }

    private handleServerFrame(ws: WebSocket, serverFrame: RealtimeServerFrame): void {
        this.resetWatchdog(ws);
        const frame = serverFrame.frame;

        switch (frame.case) {
            case 'hello': {
                if (frame.value.heartbeatIntervalSeconds > 0) {
                    this.heartbeatIntervalSeconds = frame.value.heartbeatIntervalSeconds;
                }
                console.log(
                    `Chatto realtime hello: server ${frame.value.serverVersion}, ` +
                    `protocol v${frame.value.protocolVersion}, heartbeat every ${this.heartbeatIntervalSeconds}s`,
                );
                const subscribe = new RealtimeClientFrame({
                    frame: { case: 'subscribeEvents', value: {} },
                });
                ws.send(subscribe.toBinary());
                break;
            }
            case 'subscribed':
                console.log('Chatto realtime event stream subscribed.');
                this.reconnectDelayMs = 2000;
                this.startPresenceRefresh();
                break;
            case 'event': {
                const event = frame.value.event;
                if (event.case === 'messagePosted') {
                    void this.deliverRoomMessage(event.value.roomId, event.value.messageEventId);
                }
                break;
            }
            case 'heartbeat':
            case 'pong':
                break;
            case 'error':
                console.error(
                    `Chatto realtime error (${frame.value.fatal ? 'fatal' : 'non-fatal'}): ` +
                    `${frame.value.code}: ${frame.value.message}`,
                );
                break;
            case 'close':
                console.error(`Chatto realtime close: ${frame.value.code}: ${frame.value.message}`);
                if (!frame.value.reconnect) {
                    // Credentials rejected or protocol retired; let systemd restart us
                    // rather than hammering the server with a doomed reconnect loop.
                    console.error('Server asked us not to reconnect. Exiting.');
                    process.exit(1);
                }
                if (frame.value.retryAfterMs > 0) {
                    this.reconnectDelayMs = frame.value.retryAfterMs;
                }
                break;
            default:
                break;
        }
    }

    private async deliverRoomMessage(roomId: string, messageEventId: string): Promise<void> {
        if (!this.onRoomMessage) {
            return;
        }
        try {
            const message = await this.getMessage(roomId, messageEventId);
            if (!message || message.body === undefined || message.deletedAt) {
                return;
            }
            const authorName = await this.getUserName(message.actorId);
            await this.onRoomMessage({ message, authorName });
        } catch (error) {
            console.error(`Failed to handle Chatto message ${messageEventId} in ${roomId}:`, error);
        }
    }

    private resetWatchdog(ws: WebSocket): void {
        this.clearWatchdog();
        const timeoutMs = Math.max(this.heartbeatIntervalSeconds, 5) * 2500;
        this.heartbeatWatchdog = setTimeout(() => {
            console.error(`No Chatto realtime traffic for ${timeoutMs}ms; reconnecting.`);
            ws.terminate();
        }, timeoutMs);
    }

    private clearWatchdog(): void {
        if (this.heartbeatWatchdog) {
            clearTimeout(this.heartbeatWatchdog);
            this.heartbeatWatchdog = null;
        }
    }

    private scheduleReconnect(): void {
        if (this.stopped) {
            return;
        }
        const delay = this.reconnectDelayMs;
        console.log(`Chatto realtime disconnected; reconnecting in ${Math.round(delay / 1000)}s.`);
        this.reconnectDelayMs = Math.min(delay * 2, 60000);
        setTimeout(() => this.connectRealtime(), delay);
    }
}
