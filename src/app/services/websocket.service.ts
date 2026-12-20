import { logger } from '../core/logging/logger';
import { Injectable, InjectionToken, OnDestroy, DestroyRef, inject } from '@angular/core';
import { BehaviorSubject, Observable, Subject, Subscription, filter, skip } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Client, IMessage, StompConfig, StompSubscription } from '@stomp/stompjs';
import { getBrokerUrl } from '../config/runtime.config';
import { ChatMessage, TypingIndicator } from '../models/chat.model';
import { ChatService } from './chat.service';
import { AuthService } from './auth.service';

/** Creates the STOMP client; tests provide a fake. */
export const STOMP_CLIENT_FACTORY = new InjectionToken<(config: StompConfig) => Client>('STOMP_CLIENT_FACTORY', {
  providedIn: 'root',
  factory: () => (config: StompConfig) => new Client(config),
});

@Injectable({
  providedIn: 'root',
})
export class WebSocketService implements OnDestroy {
  private clientFactory = inject(STOMP_CLIENT_FACTORY);
  private chatService = inject(ChatService);
  private authService = inject(AuthService);

  private stompClient: Client | null = null;
  private connectionStatus = new BehaviorSubject<boolean>(false);
  private readonly destroyRef = inject(DestroyRef);
  private tokenSubscription?: Subscription;

  /** Conversations the user has open; subscribed again on every connect. */
  private wanted = new Set<string>();
  /** Live subscriptions of the current connection, by conversation. */
  private handles = new Map<string, StompSubscription[]>();
  private hasConnected = false;
  private reconnectedSubject = new Subject<void>();

  /** Emits on every connect after the first: messages sent meanwhile never arrive over the socket. */
  readonly reconnected$: Observable<void> = this.reconnectedSubject.asObservable();

  /**
   * Connect to WebSocket server
   */
  connect(): void {
    // A client that is connecting or reconnecting is kept: a second one would deliver every message twice
    if (this.stompClient) {
      return;
    }

    this.watchTokenForReconnect();

    try {
      const client = this.clientFactory({
        brokerURL: getBrokerUrl(),
        // Refresh the token on every (re)connect attempt, not just the first.
        // STOMP debug output includes CONNECT frames with authorization headers.
        beforeConnect: () => {
          client.connectHeaders = this.getAuthHeaders();
        },
      });
      this.stompClient = client;

      // STOMP subscriptions end with their connection, so every connect subscribes afresh
      this.stompClient.onConnect = () => {
        if (this.stompClient !== client) {
          return;
        }
        this.handles.clear();
        this.connectionStatus.next(true);
        this.subscribeToChannels(client);
        this.wanted.forEach((conversationId) => this.subscribeConversation(client, conversationId));
        if (this.hasConnected) {
          this.reconnectedSubject.next();
        }
        this.hasConnected = true;
      };

      // Log errors without the frame/error object: CONNECT frames can carry
      // authorization headers, so logging them would leak credentials.
      this.stompClient.onStompError = () => {
        logger.error('WebSocket STOMP error');
        this.connectionStatus.next(false);
      };

      this.stompClient.onWebSocketError = () => {
        logger.error('WebSocket connection error');
        this.connectionStatus.next(false);
      };

      this.stompClient.onWebSocketClose = () => {
        if (this.stompClient !== client) {
          return;
        }
        this.handles.clear();
        this.connectionStatus.next(false);
      };

      this.stompClient.activate();
    } catch {
      logger.error('WebSocket connection could not be established');
      this.stompClient = null;
      this.connectionStatus.next(false);
    }
  }

  /**
   * Disconnect from WebSocket server and forget every conversation
   */
  disconnect(): void {
    this.wanted.clear();
    this.hasConnected = false;
    this.stopClient();
  }

  /**
   * Subscribe to conversation: now if connected, otherwise on the next connect
   */
  subscribeToConversation(conversationId: string): void {
    this.wanted.add(conversationId);
    if (this.stompClient?.connected && !this.handles.has(conversationId)) {
      this.subscribeConversation(this.stompClient, conversationId);
    }
  }

  /**
   * Unsubscribe from conversation
   */
  unsubscribeFromConversation(conversationId: string): void {
    this.wanted.delete(conversationId);
    const handles = this.handles.get(conversationId) ?? [];
    this.handles.delete(conversationId);
    if (this.stompClient?.connected) {
      handles.forEach((handle) => handle.unsubscribe());
    }
  }

  /**
   * Send message via WebSocket
   */
  sendMessage(request: any): void {
    if (!this.stompClient || !this.stompClient.connected) {
      return;
    }

    this.stompClient.publish({
      destination: '/app/chat.sendMessage',
      body: JSON.stringify(request),
    });
  }

  /**
   * Send typing indicator
   */
  sendTypingIndicator(conversationId: string, isTyping: boolean): void {
    if (!this.stompClient || !this.stompClient.connected) {
      return;
    }

    const typingIndicator = {
      conversationId,
      isTyping,
      timestamp: Date.now(),
    };

    this.stompClient.publish({
      destination: '/app/chat.typing',
      body: JSON.stringify(typingIndicator),
    });
  }

  /**
   * Get connection status
   */
  getConnectionStatus(): Observable<boolean> {
    return this.connectionStatus.asObservable();
  }

  /**
   * Check if connected
   */
  isConnected(): boolean {
    return this.stompClient?.connected || false;
  }

  private subscribeToChannels(client: Client): void {
    // Subscribe to user-specific message notifications
    client.subscribe('/user/queue/messages', () => {
      // Message delivery is handled through the conversation subscriptions.
    });
  }

  private subscribeConversation(client: Client, conversationId: string): void {
    const messages = client.subscribe(`/topic/conversation/${conversationId}`, (message: IMessage) => {
      const chatMessage: ChatMessage = JSON.parse(message.body);
      this.chatService.addMessageToCache(chatMessage);
    });
    const typing = client.subscribe(`/topic/conversation/${conversationId}/typing`, (message: IMessage) => {
      const typingIndicator: TypingIndicator = JSON.parse(message.body);
      this.chatService.updateTypingIndicator(conversationId, typingIndicator.userId, typingIndicator.isTyping);
    });
    this.handles.set(conversationId, [messages, typing]);
  }

  private stopClient(): void {
    this.handles.clear();
    if (this.stompClient) {
      this.stompClient.deactivate();
      this.stompClient = null;
    }
    this.connectionStatus.next(false);
  }

  /** Replaces the client (for a new access token) and keeps the conversations the user has open. */
  private restart(): void {
    this.stopClient();
    this.connect();
  }

  private getAuthHeaders(): Record<string, string> {
    const token = this.authService.getAccessToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  /** A refreshed access token requires a fresh STOMP CONNECT frame. */
  private watchTokenForReconnect(): void {
    if (this.tokenSubscription) {
      return;
    }
    this.tokenSubscription = this.authService.accessToken$
      .pipe(
        skip(1),
        filter((token): token is string => !!token),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        if (this.stompClient) {
          this.restart();
        }
      });
  }

  ngOnDestroy(): void {
    this.tokenSubscription?.unsubscribe();
    this.disconnect();
  }
}
