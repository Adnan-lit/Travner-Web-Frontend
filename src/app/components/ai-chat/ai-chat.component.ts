import { logger } from '../../core/logging/logger';
import { Component, OnInit, ViewChild, ElementRef, AfterViewInit, DestroyRef, inject } from '@angular/core';
import { LoaderComponent } from '../../shared/loader.component';

import { FormsModule } from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AIChatService, AIChatSession } from '../../services/ai-chat.service';

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Replies are model output, and messages are user input: neither may become markup. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

@Component({
  selector: 'app-ai-chat',
  standalone: true,
  imports: [LoaderComponent, FormsModule],
  templateUrl: './ai-chat.component.html',
  styleUrls: ['./ai-chat.component.css'],
})
export class AIChatComponent implements OnInit, AfterViewInit {
  private aiChatService = inject(AIChatService);

  @ViewChild('messagesContainer') messagesContainer!: ElementRef;
  @ViewChild('messageInput') messageInput!: ElementRef;

  userMessage = '';
  isLoading = false;
  isTyping = false;
  currentSession: AIChatSession;
  availableModels: string[] = [];
  selectedModel: string = '';

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.currentSession = this.aiChatService.getCurrentSession();
  }

  ngOnInit(): void {
    // The server's list, its default first; shown selected until the user picks another
    this.aiChatService.models$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((models) => {
      this.availableModels = models;
      const chosen = this.aiChatService.getCurrentModel();
      this.selectedModel = chosen && models.includes(chosen) ? chosen : (models[0] ?? '');
    });

    // Follow the service's current session, which belongs to whoever is signed in
    this.aiChatService.sessions$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.currentSession = this.aiChatService.getCurrentSession();
    });
  }

  ngAfterViewInit(): void {
    this.scrollToBottom();
  }

  sendMessage(): void {
    if (!this.userMessage.trim() || this.isLoading) {
      return;
    }

    const message = this.userMessage.trim();
    this.userMessage = '';
    this.isLoading = true;
    this.isTyping = true;

    this.aiChatService.sendMessage(message).subscribe({
      next: () => {
        this.isLoading = false;
        this.isTyping = false;
        this.scrollToBottom();
      },
      error: (error) => {
        logger.error('Error sending message:', error);
        this.isLoading = false;
        this.isTyping = false;
      },
    });
  }

  /** Concrete starters shown before the first message; each one is asked as written. */
  readonly exampleQuestions = [
    'Plan 3 days in Sreemangal on a budget',
    'What should I pack for a Sundarbans launch trip?',
    'When is the best time to visit Bandarban?',
    'Which street food should I try in Old Dhaka?',
  ];

  askQuickQuestion(question: string): void {
    this.userMessage = question;
    this.sendMessage();
  }

  startNewChat(): void {
    this.currentSession = this.aiChatService.createNewSession();
    this.scrollToBottom();
  }

  onModelChange(): void {
    this.aiChatService.switchModel(this.selectedModel);
  }

  onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  formatMessage(content: string): string {
    // Basic markdown-like formatting, applied to escaped text
    return escapeHtml(content)
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.*?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br>')
      .replace(/^(\d+)\./gm, '<br><strong>$1.</strong>');
  }

  formatTime(timestamp: Date): string {
    return new Date(timestamp).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  /** "openrouter/free" picks among free models itself; other ids read as their name without the vendor or ":free". */
  getModelDisplayName(model: string): string {
    if (model === 'openrouter/free') {
      return 'Auto (free models)';
    }
    return model.slice(model.lastIndexOf('/') + 1).replace(/:free$/, '');
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      if (this.messagesContainer) {
        const element = this.messagesContainer.nativeElement;
        element.scrollTop = element.scrollHeight;
      }
    }, 100);
  }
}
