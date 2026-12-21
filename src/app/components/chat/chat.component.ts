import { logger } from '../../core/logging/logger';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  OnDestroy,
  OnInit,
  ViewChild,
} from '@angular/core';

import { CdkVirtualScrollViewport, ScrollingModule } from '@angular/cdk/scrolling';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription, switchMap, timer } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { ChatService, UserPresence } from '../../services/chat.service';
import { WebSocketService } from '../../services/websocket.service';
import { UserService } from '../../services/user.service';
import {
  ChatMessage,
  ChatParticipant,
  ChatUser,
  ConversationWithParticipants,
  SendMessageRequest,
} from '../../models/chat.model';
import { User } from '../../models/common.model';
import { UserSearchComponent } from './user-search/user-search.component';
import { ChatAutosizeViewportDirective } from './chat-virtual-scroll';
import { LoaderComponent } from '../../shared/loader.component';
import { AvatarComponent } from '../../shared/avatar.component';
import { parseServerDate } from '../../shared/format';

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [
    LoaderComponent,
    AvatarComponent,
    FormsModule,
    ScrollingModule,
    ChatAutosizeViewportDirective,
    UserSearchComponent,
  ],
  templateUrl: './chat.component.html',
  styleUrls: ['./chat.component.css'],
  // Chat state is mutated by service/WebSocket/blob callbacks rather than templates,
  // so every async path below explicitly calls markForCheck().
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatComponent implements OnInit, OnDestroy, AfterViewInit {
  private authService = inject(AuthService);
  private toast = inject(ToastService);
  private chatService = inject(ChatService);
  private webSocketService = inject(WebSocketService);
  private userService = inject(UserService);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);

  @ViewChild('messagesContainer') messagesContainer!: ElementRef;
  @ViewChild('messageInput') messageInput!: ElementRef;
  // The conversation viewport is also a CdkVirtualScrollViewport, so resolve the
  // message viewport through its template reference rather than by directive type.
  @ViewChild('messagesContainer', { read: CdkVirtualScrollViewport }) messagesViewport?: CdkVirtualScrollViewport;

  // Data
  conversations: ConversationWithParticipants[] = [];
  selectedConversation: ConversationWithParticipants | null = null;
  messages: ChatMessage[] = [];
  filteredConversations: ConversationWithParticipants[] = [];

  // UI State
  newMessage = '';
  sendingMessage = false;
  loadingConversations = false;
  loadingMessages = false;
  showUserSearch = false;
  conversationSearchQuery = '';
  isConnected = false;

  // Authentication
  currentUser: User | null = null;

  // WebSocket
  private readonly destroyRef = inject(DestroyRef);
  private typingTimeout: any;
  private destroyed = false;

  // Attachments: blob URLs are created from authenticated downloads (P2-03).
  private attachmentUrls = new Map<string, string>();
  private loadingAttachments = new Set<string>();

  ngOnInit(): void {
    if (!this.checkAuthentication()) {
      return;
    }

    this.loadConversations();
    this.connectWebSocket();
    this.setupSubscriptions();
    this.openDirectFromLink();
  }

  /** /chat?with=<userId> (used by "Message" buttons) opens or starts a direct chat. */
  private openDirectFromLink(): void {
    const otherUserId = this.route.snapshot.queryParamMap.get('with');
    if (!otherUserId || otherUserId === this.currentUser?.id) {
      return;
    }
    this.chatService.getDirectConversation(otherUserId).subscribe({
      next: (conversation) => {
        this.selectConversation(conversation);
        this.router.navigate(['/chat', conversation.id], { replaceUrl: true });
        this.cdr.markForCheck();
      },
      error: () => logger.error('Unable to open the direct conversation.'),
    });
  }

  ngAfterViewInit(): void {
    this.scrollToBottom();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.webSocketService.disconnect();

    if (this.typingTimeout) {
      clearTimeout(this.typingTimeout);
    }

    this.attachmentUrls.forEach((url) => URL.revokeObjectURL(url));
    this.attachmentUrls.clear();
  }

  private checkAuthentication(): boolean {
    if (!this.authService.isAuthenticated()) {
      this.router.navigate(['/signin']);
      return false;
    }

    this.currentUser = this.authService.getCurrentUser();
    return true;
  }

  private loadConversations(): void {
    this.loadingConversations = true;
    this.chatService.getConversations().subscribe({
      next: (conversations) => {
        this.conversations = conversations;
        this.filteredConversations = conversations;
        this.loadingConversations = false;
        // /chat/:id opens that conversation once the list is known
        const linkedId = this.route.snapshot.paramMap.get('id');
        const linked = linkedId ? conversations.find((c) => c.id === linkedId) : undefined;
        if (linked && !this.selectedConversation) {
          this.selectConversation(linked);
        }
        this.cdr.markForCheck();
      },
      error: () => {
        logger.error('Unable to load conversations.');
        this.loadingConversations = false;
        this.cdr.markForCheck();
      },
    });
  }

  private connectWebSocket(): void {
    this.webSocketService.connect();
    // Messages sent while the socket was down never arrive over it, so load the open conversation again. The
    // service merges them into the thread and messages$ shows it, so nothing flashes or disappears meanwhile.
    this.webSocketService.reconnected$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      if (this.selectedConversation) {
        this.chatService.getMessages(this.selectedConversation.id).subscribe();
      }
    });
    this.webSocketService
      .getConnectionStatus()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((connected) => {
        this.isConnected = connected;
        this.cdr.markForCheck();
        if (connected) {
          logger.debug('WebSocket connected successfully');
        } else {
          logger.warn('WebSocket disconnected');
        }
      });
  }

  private setupSubscriptions(): void {
    // Subscribe to conversations updates
    this.chatService.conversations$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((conversations) => {
      this.conversations = conversations;
      this.filteredConversations = conversations;
      this.cdr.markForCheck();
    });

    // Subscribe to messages updates
    this.chatService.messages$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((messagesMap) => {
      if (this.selectedConversation) {
        this.messages = messagesMap.get(this.selectedConversation.id) || [];
        this.cdr.markForCheck();
        setTimeout(() => this.scrollToBottom(), 100);
      }
    });
  }

  selectConversation(conversation: ConversationWithParticipants): void {
    // Unsubscribe from previous conversation
    if (this.selectedConversation && this.selectedConversation.id !== conversation.id) {
      this.webSocketService.unsubscribeFromConversation(this.selectedConversation.id);
    }

    this.selectedConversation = conversation;
    this.watchPresence(conversation);
    this.loadMessages(conversation.id);
    this.markMessagesAsRead(conversation.id);

    // Subscribe to conversation WebSocket channel
    this.webSocketService.subscribeToConversation(conversation.id);
    this.cdr.markForCheck();
  }

  /** Header status: live presence for direct chats (refreshed every 30s), member count for groups. */
  headerStatus = '';
  private presenceSubscription?: Subscription;

  private watchPresence(conversation: ConversationWithParticipants): void {
    this.presenceSubscription?.unsubscribe();
    this.headerStatus = '';
    if (conversation.type === 'GROUP') {
      const count = conversation.participants?.length ?? 0;
      this.headerStatus = count > 0 ? `${count} members` : '';
      return;
    }
    const otherId = this.getOtherParticipantFromConversation(conversation)?.id;
    if (!otherId) {
      return;
    }
    this.presenceSubscription = timer(0, 30_000)
      .pipe(
        switchMap(() => this.chatService.getPresence([otherId])),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((presence) => {
        this.headerStatus = describePresence(presence[0]);
        this.cdr.markForCheck();
      });
  }

  private loadMessages(conversationId: string): void {
    this.loadingMessages = true;
    this.chatService.getMessages(conversationId).subscribe({
      next: (messages) => {
        this.messages = messages;
        this.loadingMessages = false;
        this.cdr.markForCheck();
        setTimeout(() => this.scrollToBottom(), 100);
      },
      error: () => {
        logger.error('Unable to load messages.');
        this.messages = [];
        this.loadingMessages = false;
        this.cdr.markForCheck();
      },
    });
  }

  private markMessagesAsRead(conversationId: string): void {
    this.chatService.markMessagesAsRead(conversationId).subscribe({
      error: () => {
        logger.error('Unable to mark messages as read.');
      },
    });
  }

  sendMessage(): void {
    if (!this.selectedConversation || !this.newMessage.trim() || this.sendingMessage) {
      return;
    }

    if (!this.isConnected) {
      this.toast.error('Not connected to chat', 'Reconnecting; your message is still in the box.');
      return;
    }

    const messageContent = this.newMessage.trim();
    this.newMessage = '';
    this.sendingMessage = true;

    const request: SendMessageRequest = {
      conversationId: this.selectedConversation.id,
      content: messageContent,
      messageType: 'TEXT',
    };

    this.chatService.sendMessage(request).subscribe({
      next: () => {
        this.sendingMessage = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        logger.error('Unable to send message.');
        this.sendingMessage = false;
        this.newMessage = messageContent; // Restore message on error
        this.cdr.markForCheck();

        if (error.status === 401) {
          this.toast.error('Signed out', 'Please sign in again.');
          this.router.navigate(['/signin']);
        } else if (error.status === 403) {
          this.toast.error('Message not sent', "You can't send messages in this conversation.");
        } else if (error.status === 404) {
          this.toast.error('Message not sent', 'This conversation no longer exists.');
        } else {
          this.toast.error('Message not sent', 'Please try again.');
        }
      },
    });
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  onMessageInput(): void {
    if (this.selectedConversation) {
      this.sendTypingIndicator(true);

      // Clear existing timeout
      if (this.typingTimeout) {
        clearTimeout(this.typingTimeout);
      }

      // Set timeout to stop typing indicator
      this.typingTimeout = setTimeout(() => {
        this.sendTypingIndicator(false);
      }, 1000);
    }
  }

  private sendTypingIndicator(isTyping: boolean): void {
    if (this.selectedConversation) {
      this.webSocketService.sendTypingIndicator(this.selectedConversation.id, isTyping);
    }
  }

  onConversationSearch(event: any): void {
    const query = event.target.value.toLowerCase();
    this.conversationSearchQuery = query;

    if (!query.trim()) {
      this.filteredConversations = this.conversations;
    } else {
      this.filteredConversations = this.conversations.filter((conversation) =>
        conversation.title.toLowerCase().includes(query),
      );
    }
  }

  getConversationTitle(conversation: ConversationWithParticipants): string {
    if (conversation.type === 'DIRECT') {
      // For direct conversations, show the other participant's name
      const otherParticipant = this.getOtherParticipantFromConversation(conversation);
      if (otherParticipant) {
        return this.getParticipantDisplayName(otherParticipant);
      }
      // Fallback if we can't find the other participant
      return 'Direct Message';
    }

    // For group conversations, use the conversation title
    return conversation.title || 'Group Chat';
  }

  private getOtherParticipantFromConversation(conversation: ConversationWithParticipants): ChatUser | null {
    if (!this.currentUser || !conversation.participants) {
      return null;
    }
    // Return the resolved participant summary as-is: its displayName/avatar
    // would be lost by converting to the legacy User shape (P2-02).
    return conversation.participants.find((participant) => participant.id !== this.currentUser!.id) ?? null;
  }

  getSenderDisplayName(message: ChatMessage): string {
    // If it's our own message, don't show sender name (handled by isOwnMessage)
    if (this.isOwnMessage(message)) {
      return '';
    }

    // For direct conversations, show the other participant's name
    if (this.selectedConversation && this.selectedConversation.type === 'DIRECT') {
      const otherParticipant = this.getOtherParticipant();
      if (otherParticipant) {
        return this.getParticipantDisplayName(otherParticipant);
      }
    }

    // For group conversations, find the participant who sent the message
    if (this.selectedConversation && this.selectedConversation.type === 'GROUP') {
      const senderParticipant = this.selectedConversation.participants?.find(
        (participant) => participant.id === message.senderId,
      );
      if (senderParticipant) {
        return this.getParticipantDisplayName(senderParticipant);
      }
    }

    // Prefer the resolved sender summary; the backend also fills senderUsername.
    return message.sender?.displayName || message.senderUsername || 'Former user';
  }

  getConversationLastMessage(conversation: ConversationWithParticipants): string {
    return conversation.lastMessage || 'No messages yet';
  }

  getMessageTime(message: ChatMessage): string {
    const date = parseServerDate(message.createdAt);
    return date ? date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
  }

  /** List timestamp: time today, "Yesterday", weekday this week, otherwise a short date. */
  getConversationTime(conversation: ConversationWithParticipants): string {
    const date = parseServerDate(conversation.lastMessageAt);
    if (!date) {
      return '';
    }
    const days = dayDiff(date, new Date());
    if (days === 0) {
      return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    }
    if (days === 1) {
      return 'Yesterday';
    }
    if (days < 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    }
    return date.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }

  /** Photo for a direct chat (the other person); groups use initials. */
  getConversationAvatar(conversation: ConversationWithParticipants): string | null {
    if (conversation.type !== 'DIRECT') {
      return null;
    }
    const other = this.getOtherParticipantFromConversation(conversation);
    return other?.avatarUrl || other?.profilePicture || null;
  }

  isGroup(): boolean {
    return this.selectedConversation?.type === 'GROUP';
  }

  /** "Today", "Yesterday" or a date above the first message of each day. */
  dayLabel(index: number): string | null {
    const date = parseServerDate(this.messages[index]?.createdAt);
    if (!date) {
      return null;
    }
    const previous = parseServerDate(this.messages[index - 1]?.createdAt);
    if (previous && dayDiff(previous, date) === 0) {
      return null;
    }
    const days = dayDiff(date, new Date());
    if (days === 0) {
      return 'Today';
    }
    if (days === 1) {
      return 'Yesterday';
    }
    return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
  }

  /** A new sender, a new day or a gap of five minutes starts a visual group. */
  startsGroup(index: number): boolean {
    const message = this.messages[index];
    const previous = this.messages[index - 1];
    if (!message || !previous || previous.senderId !== message.senderId) {
      return true;
    }
    const gap = new Date(message.createdAt).getTime() - new Date(previous.createdAt).getTime();
    return gap > 5 * 60_000 || this.dayLabel(index) !== null;
  }

  /** Mobile back button: return to the list. */
  closeConversation(): void {
    if (this.selectedConversation) {
      this.webSocketService.unsubscribeFromConversation(this.selectedConversation.id);
    }
    this.presenceSubscription?.unsubscribe();
    this.selectedConversation = null;
    this.messages = [];
    this.headerStatus = '';
    this.cdr.markForCheck();
  }

  isOwnMessage(message: ChatMessage): boolean {
    if (!this.currentUser || !message.senderId) {
      return false;
    }
    return this.currentUser.id === message.senderId;
  }

  getOtherParticipant(): ChatUser | null {
    if (!this.selectedConversation || !this.currentUser) {
      return null;
    }

    return this.getOtherParticipantFromConversation(this.selectedConversation);
  }

  getParticipantDisplayName(participant: ChatUser | ChatParticipant | null | undefined): string {
    if (!participant) {
      return 'Former user';
    }

    // displayName is the resolved human-readable label from the backend.
    const displayName = (participant as ChatUser).displayName || (participant as ChatParticipant).displayName;
    if (displayName) {
      return displayName;
    }

    const looksLikeObjectId = (value: string) => /^[0-9a-fA-F]{24}$/.test(value);

    const userName = (participant as ChatUser).userName || participant.username;
    if (userName && !looksLikeObjectId(userName)) {
      return userName;
    }

    const firstName = (participant as ChatUser).firstName;
    const lastName = (participant as ChatUser).lastName;
    if (firstName && lastName && !looksLikeObjectId(firstName)) {
      return `${firstName} ${lastName}`.trim();
    }
    if (firstName && firstName !== 'User' && !looksLikeObjectId(firstName)) {
      return firstName;
    }

    // Never expose a raw ObjectId as a display name.
    return 'Former user';
  }

  getChatHeaderTitle(): string {
    if (!this.selectedConversation) {
      return 'Chat';
    }

    if (this.selectedConversation.type === 'DIRECT') {
      const otherParticipant = this.getOtherParticipant();
      if (otherParticipant) {
        return this.getParticipantDisplayName(otherParticipant);
      }
      return 'Direct Message';
    }

    // For group conversations, use the conversation title
    return this.selectedConversation.title || 'Group Chat';
  }

  getConnectionStatusText(): string {
    return this.isConnected ? 'Connected' : 'Disconnected';
  }

  getConnectionStatusClass(): string {
    return this.isConnected ? 'status-connected' : 'status-disconnected';
  }

  private scrollToBottom(): void {
    if (this.messagesViewport && this.messages.length > 0) {
      // Autosize measures asynchronously; refresh dimensions before jumping to the last item.
      this.messagesViewport.checkViewportSize();
      this.messagesViewport.scrollToIndex(this.messages.length - 1, 'auto');
      return;
    }

    // Fallback for the brief window before the virtual viewport is instantiated.
    if (this.messagesContainer) {
      const element = this.messagesContainer.nativeElement as HTMLElement;
      element.scrollTop = element.scrollHeight;
    }
  }

  /** Stable identity for the virtualized conversation list. */
  trackByConversationId(_index: number, conversation: ConversationWithParticipants): string {
    return conversation.id;
  }

  /** Stable identity for the virtualized message list. */
  trackByMessageId(index: number, message: ChatMessage): string {
    return message.id || `${message.conversationId}:${message.createdAt}:${index}`;
  }

  // User search functionality
  onUserSelected(user: User): void {
    // Create or get direct conversation with selected user
    this.chatService.getDirectConversation(user.id).subscribe({
      next: (conversation) => {
        this.selectConversation(conversation);
        this.showUserSearch = false;
        this.cdr.markForCheck();
      },
      error: () => {
        logger.error('Unable to start conversation.');
        this.toast.error('Chat not started', 'Please try again.');
      },
    });
  }

  toggleUserSearch(): void {
    this.showUserSearch = !this.showUserSearch;
  }

  onCloseUserSearch(): void {
    this.showUserSearch = false;
  }

  attachFile(): void {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/jpeg,image/png,image/gif,image/webp,image/bmp,.pdf,.doc,.docx,.txt,.text,.md,.csv';
    fileInput.multiple = false;

    fileInput.onchange = (event: any) => {
      const file = event.target.files[0];
      if (file) {
        this.uploadFile(file);
      }
    };

    fileInput.click();
  }

  private uploadFile(file: File): void {
    if (!this.selectedConversation) {
      return;
    }

    // Mirror the server-side limits as UX validation; the backend is authoritative.
    if (file.size > 10 * 1024 * 1024) {
      this.toast.error('File too large', 'Choose a file under 10 MB.');
      return;
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/bmp',
      'application/pdf',
      'text/plain',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ];
    const allowedExtension = /\.(jpe?g|png|gif|webp|bmp|pdf|docx?|txt|text|md|csv)$/i;
    if (!allowedTypes.includes(file.type) && !allowedExtension.test(file.name)) {
      this.toast.error('File type not supported', 'Send an image, PDF or document.');
      return;
    }

    const conversationId = this.selectedConversation.id;
    this.sendingMessage = true;

    const formData = new FormData();
    formData.append('file', file);
    formData.append('conversationId', conversationId);

    this.chatService.uploadFile(formData).subscribe({
      next: (attachment) => {
        const request: SendMessageRequest = {
          conversationId,
          content: `📎 ${attachment.fileName}`,
          messageType: attachment.contentType.startsWith('image/') ? 'IMAGE' : 'FILE',
          attachmentId: attachment.id,
        };
        this.chatService.sendMessage(request).subscribe({
          next: () => {
            this.sendingMessage = false;
            this.cdr.markForCheck();
          },
          error: () => {
            logger.error('Unable to send attachment message.');
            this.sendingMessage = false;
            this.cdr.markForCheck();
            this.toast.error('File not sent', 'Please try again.');
            // Best-effort cleanup so a failed send does not leave an orphan.
            this.chatService.deleteAttachment(attachment.id).subscribe({
              error: () => logger.error('Unable to clean up attachment.'),
            });
          },
        });
      },
      error: () => {
        logger.error('Unable to upload file.');
        this.sendingMessage = false;
        this.cdr.markForCheck();
        this.toast.error('File not sent', 'Please try again.');
      },
    });
  }

  /** Whether a message carries an image attachment. */
  isImageAttachment(message: ChatMessage): boolean {
    return !!message.attachment?.contentType.startsWith('image/');
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }
    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  /**
   * Lazily fetches the attachment with the auth interceptor's Bearer token and
   * returns an object URL suitable for <img>/<a>. Repeated calls are cached.
   */
  getAttachmentUrl(message: ChatMessage): string | null {
    const attachment = message.attachment;
    if (!attachment) {
      return null;
    }
    const cached = this.attachmentUrls.get(attachment.id);
    if (cached) {
      return cached;
    }
    if (this.destroyed || this.loadingAttachments.has(attachment.id)) {
      return null;
    }
    this.loadingAttachments.add(attachment.id);
    this.chatService
      .downloadAttachment(attachment.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob: Blob) => {
          this.loadingAttachments.delete(attachment.id);
          if (this.destroyed) {
            return;
          }
          this.attachmentUrls.set(attachment.id, URL.createObjectURL(blob));
          this.cdr.markForCheck();
        },
        error: () => {
          this.loadingAttachments.delete(attachment.id);
          if (!this.destroyed) {
            logger.error('Unable to download attachment.');
            this.cdr.markForCheck();
          }
        },
        complete: () => this.loadingAttachments.delete(attachment.id),
      });
    return null;
  }

  /** Downloads the file to the user's device using the authenticated blob. */
  downloadAttachment(message: ChatMessage): void {
    const attachment = message.attachment;
    if (!attachment || this.destroyed) {
      return;
    }
    this.chatService
      .downloadAttachment(attachment.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (blob: Blob) => {
          if (this.destroyed) {
            return;
          }
          const url = URL.createObjectURL(blob);
          const anchor = document.createElement('a');
          anchor.href = url;
          anchor.download = attachment.fileName;
          document.body.appendChild(anchor);
          anchor.click();
          anchor.remove();
          URL.revokeObjectURL(url);
        },
        error: () => {
          if (!this.destroyed) {
            logger.error('Unable to download attachment.');
          }
        },
      });
  }
}

/** "Online", "Last seen 5m ago", or '' when nothing is known (never online since the server started). */
export function describePresence(presence: UserPresence | undefined, now: Date = new Date()): string {
  if (!presence) {
    return '';
  }
  if (presence.online) {
    return 'Online';
  }
  if (!presence.lastSeen) {
    return '';
  }
  const minutes = Math.floor((now.getTime() - new Date(presence.lastSeen).getTime()) / 60_000);
  if (minutes < 1) {
    return 'Last seen just now';
  }
  if (minutes < 60) {
    return `Last seen ${minutes}m ago`;
  }
  if (minutes < 24 * 60) {
    return `Last seen ${Math.floor(minutes / 60)}h ago`;
  }
  return `Last seen ${new Date(presence.lastSeen).toLocaleDateString()}`;
}

/** Whole calendar days from a to b (local time). */
function dayDiff(a: Date, b: Date): number {
  const start = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const end = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((end - start) / 86_400_000);
}
