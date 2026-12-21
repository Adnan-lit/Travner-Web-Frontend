import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { BehaviorSubject, Observable, map, tap, catchError, of } from 'rxjs';
import {
  ChatMessage,
  ChatAttachment,
  ChatParticipant,
  ChatUser,
  SendMessageRequest,
  ConversationWithParticipants,
} from '../models/chat.model';

import { ApiResponse } from '../models/common.model';
import { getApiBaseUrl } from '../config/runtime.config';

/** Presence of a chat contact: online now, or when they were last connected. */
export interface UserPresence {
  userId: string;
  online: boolean;
  lastSeen?: string | null;
}

const byTime = (a: ChatMessage, b: ChatMessage): number =>
  new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();

/** The same id, or the same text from the same sender within a second. */
const isSameMessage = (a: ChatMessage, b: ChatMessage): boolean =>
  a.id === b.id || (a.content === b.content && a.senderId === b.senderId && Math.abs(byTime(a, b)) < 1000);

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private http = inject(HttpClient);

  private readonly API_BASE_URL = getApiBaseUrl();

  // BehaviorSubjects for real-time data
  private conversationsSubject = new BehaviorSubject<ConversationWithParticipants[]>([]);
  private messagesSubject = new BehaviorSubject<Map<string, ChatMessage[]>>(new Map());
  private typingIndicatorsSubject = new BehaviorSubject<Map<string, any>>(new Map());

  // Public observables
  public conversations$ = this.conversationsSubject.asObservable();
  public messages$ = this.messagesSubject.asObservable();
  public typingIndicators$ = this.typingIndicatorsSubject.asObservable();

  /**
   * Get user's conversations
   */
  getConversations(page: number = 0, size: number = 20): Observable<ConversationWithParticipants[]> {
    const endpoint = `${this.API_BASE_URL}/api/chat/conversations`;
    const params = new HttpParams().set('page', page.toString()).set('size', size.toString());

    return this.http.get<ApiResponse<any>>(endpoint, { params }).pipe(
      map((response) => {
        if (!response.data || !response.data.content) {
          return [];
        }
        return response.data.content.map((conv: any) => {
          const participants = this.toChatUsers(conv);
          return {
            ...conv,
            participants,
            // For direct conversations, prefer the resolved participant name
            title: conv.type === 'DIRECT' ? this.generateDirectConversationTitle(conv.title, participants) : conv.title,
          };
        });
      }),
      tap((conversations) => {
        this.conversationsSubject.next(conversations);
      }),
      catchError((error) => {
        logger.error('Error fetching conversations:', error);
        return of([]);
      }),
    );
  }

  /**
   * Map the backend participant summaries to the legacy ChatUser shape.
   * Falls back to neutral labels for old payloads — never a raw ObjectId.
   */
  private toChatUsers(conv: any): ChatUser[] {
    if (Array.isArray(conv.participants) && conv.participants.length > 0) {
      return conv.participants.map((p: ChatParticipant) => ({
        id: p.id,
        username: p.username,
        userName: p.username,
        displayName: p.displayName,
        avatarUrl: p.avatarUrl,
        firstName: '',
        lastName: '',
        profilePicture: p.avatarUrl ?? undefined,
        isOnline: false,
      }));
    }
    return (conv.participantIds || []).map((id: string) => ({
      id,
      username: '',
      userName: '',
      displayName: 'Former user',
      firstName: '',
      lastName: '',
      isOnline: false,
    }));
  }

  private generateDirectConversationTitle(fallbackTitle: string, participants: ChatUser[]): string {
    if (fallbackTitle && fallbackTitle !== 'Direct Message') {
      return fallbackTitle;
    }
    const first = participants[0];
    return first ? first.displayName || first.username || 'Direct Message' : 'Direct Message';
  }

  /**
   * Get or create direct conversation
   */
  getDirectConversation(otherUserId: string): Observable<ConversationWithParticipants> {
    const endpoint = `${this.API_BASE_URL}/api/chat/conversations/direct/${otherUserId}`;

    return this.http.get<ApiResponse<any>>(endpoint).pipe(
      map((response) => {
        if (!response.data) {
          throw new Error('No conversation data received');
        }
        return {
          ...response.data,
          participants: this.toChatUsers(response.data),
        };
      }),
      tap((conversation) => {
        const currentConversations = this.conversationsSubject.value;
        const exists = currentConversations.some((conv) => conv.id === conversation.id);
        if (!exists) {
          this.conversationsSubject.next([conversation, ...currentConversations]);
        }
      }),
      catchError((error) => {
        logger.error('Error getting direct conversation:', error);
        throw error;
      }),
    );
  }

  /** Presence for chat contacts; the backend ignores ids you share no conversation with. */
  getPresence(userIds: string[]): Observable<UserPresence[]> {
    if (userIds.length === 0) {
      return of([]);
    }
    const params = new HttpParams().set('userIds', userIds.join(','));
    return this.http.get<ApiResponse<UserPresence[]>>(`${this.API_BASE_URL}/api/chat/presence`, { params }).pipe(
      map((response) => response.data ?? []),
      catchError(() => of([])),
    );
  }

  /**
   * Load a page of a conversation into its cached thread and return the thread, oldest first. Messages that
   * arrive over the socket while the page loads stay, and a failed load leaves the thread as it was.
   */
  getMessages(conversationId: string, page: number = 0, size: number = 50): Observable<ChatMessage[]> {
    const endpoint = `${this.API_BASE_URL}/api/chat/conversations/${conversationId}/messages`;
    const params = new HttpParams().set('page', page.toString()).set('size', size.toString());

    return this.http.get<ApiResponse<any>>(endpoint, { params }).pipe(
      map((response) => {
        const loaded: ChatMessage[] = response.data?.content ?? [];
        this.cacheThread(conversationId, this.withPage(this.getMessagesFromCache(conversationId), loaded, size));
        return this.getMessagesFromCache(conversationId);
      }),
      catchError((error) => {
        logger.error('Error fetching messages:', error);
        return of(this.getMessagesFromCache(conversationId));
      }),
    );
  }

  /**
   * The page plus the cached messages it lacks. If a full page starts with a message that isn't cached, some may be
   * missing between it and the older cached ones, so those are dropped rather than shown with a hole in the thread.
   */
  private withPage(cached: ChatMessage[], page: ChatMessage[], size: number): ChatMessage[] {
    const oldest = [...page].sort(byTime)[0];
    const mayMissBefore = page.length >= size && !cached.some((m) => isSameMessage(m, oldest));
    const kept = cached.filter(
      (m) => !page.some((loaded) => isSameMessage(m, loaded)) && !(mayMissBefore && byTime(m, oldest) < 0),
    );
    return [...kept, ...page].sort(byTime);
  }

  /** An unchanged thread is not announced: the chat page scrolls to the end on every announcement. */
  private cacheThread(conversationId: string, thread: ChatMessage[]): void {
    if (JSON.stringify(thread) === JSON.stringify(this.getMessagesFromCache(conversationId))) {
      return;
    }
    const currentMessages = this.messagesSubject.value;
    currentMessages.set(conversationId, thread);
    this.messagesSubject.next(new Map(currentMessages));
  }

  /**
   * Send a message
   */
  sendMessage(request: SendMessageRequest): Observable<ChatMessage> {
    const endpoint = `${this.API_BASE_URL}/api/chat/messages`;

    return this.http.post<ApiResponse<ChatMessage>>(endpoint, request).pipe(
      map((response) => {
        if (!response.data) {
          throw new Error('No message data received');
        }
        return response.data;
      }),
      tap((message) => {
        // Don't add to cache here - let WebSocket handle it to avoid duplicates
        // Just update conversation last message
        const currentConversations = this.conversationsSubject.value;
        const conversation = currentConversations.find((c) => c.id === request.conversationId);
        if (conversation) {
          conversation.lastMessage = message.content;
          conversation.lastMessageAt = message.createdAt;
          this.conversationsSubject.next([...currentConversations]);
        }
      }),
      catchError((error) => {
        logger.error('Error sending message:', error);
        throw error;
      }),
    );
  }

  /**
   * Mark messages as read
   */
  markMessagesAsRead(conversationId: string): Observable<void> {
    const endpoint = `${this.API_BASE_URL}/api/chat/conversations/${conversationId}/mark-read`;

    return this.http.post<ApiResponse<void>>(endpoint, {}).pipe(
      map(() => undefined),
      catchError((error) => {
        logger.error('Error marking messages as read:', error);
        return of(void 0);
      }),
    );
  }

  /**
   * Get messages from cache
   */
  getMessagesFromCache(conversationId: string): ChatMessage[] {
    return this.messagesSubject.value.get(conversationId) || [];
  }

  /**
   * Add message to cache (for WebSocket updates)
   */
  addMessageToCache(message: ChatMessage): void {
    const thread = this.getMessagesFromCache(message.conversationId);

    if (!thread.some((existing) => isSameMessage(existing, message))) {
      // A new array, not push(): the virtual scroller only re-renders when the reference changes.
      this.cacheThread(message.conversationId, [...thread, message].sort(byTime));
      logger.debug('Added message to cache:', message.content);
    } else {
      logger.debug('Message already exists, skipping duplicate:', message.content);
    }
  }

  /**
   * Update typing indicator
   */
  updateTypingIndicator(conversationId: string, userId: string, isTyping: boolean): void {
    const currentIndicators = this.typingIndicatorsSubject.value;
    const conversationIndicators = currentIndicators.get(conversationId) || {};
    conversationIndicators[userId] = { isTyping, timestamp: Date.now() };
    currentIndicators.set(conversationId, conversationIndicators);
    this.typingIndicatorsSubject.next(new Map(currentIndicators));
  }

  /**
   * Upload a validated file into a conversation (P2-03).
   * The returned attachment ID is sent with the FILE/IMAGE message.
   */
  uploadFile(formData: FormData): Observable<ChatAttachment> {
    const endpoint = `${this.API_BASE_URL}/api/chat/upload`;

    return this.http.post<ApiResponse<ChatAttachment>>(endpoint, formData).pipe(
      map((response) => {
        if (!response.data) {
          throw new Error('No file data received');
        }
        return response.data;
      }),
      catchError((error) => {
        logger.error('Error uploading file:', error);
        throw error;
      }),
    );
  }

  /** Download an attachment with the Bearer token (never exposed in a URL). */
  downloadAttachment(attachmentId: string): Observable<Blob> {
    const endpoint = `${this.API_BASE_URL}/api/chat/attachments/${encodeURIComponent(attachmentId)}/download`;
    return this.http.get(endpoint, { responseType: 'blob' });
  }

  /** Best-effort cleanup when a message referencing an attachment fails to send. */
  deleteAttachment(attachmentId: string): Observable<void> {
    const endpoint = `${this.API_BASE_URL}/api/chat/attachments/${encodeURIComponent(attachmentId)}`;
    return this.http.delete<ApiResponse<void>>(endpoint).pipe(map(() => undefined));
  }
}
