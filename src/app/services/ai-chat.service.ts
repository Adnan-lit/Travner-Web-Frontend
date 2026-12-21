import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, defer, of } from 'rxjs';
import { catchError, map, shareReplay, timeout } from 'rxjs/operators';
import { getApiBaseUrl } from '../config/runtime.config';
import { ApiResponse } from '../models/api-response.model';
import { AuthService } from './auth.service';

export interface AIChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  isTyping?: boolean;
}

export interface AIChatSession {
  id: string;
  messages: AIChatMessage[];
  createdAt: Date;
  updatedAt: Date;
}

/** Before history was kept per user, every account on a browser shared this key. */
const LEGACY_STORAGE_KEY = 'travner-ai-sessions';
/** Older chats are not shown, so only the most recent ones are kept. */
const MAX_STORED_SESSIONS = 10;
const UNAVAILABLE_TEXT = 'The travel assistant is unavailable right now. Please try again in a few minutes.';
const OFFLINE_TEXT = "Couldn't reach the server. Please check your connection and try again.";

/** "in a minute", "in about 10 minutes", "in about 9 hours", or "later" when the server didn't say. */
function waitText(seconds: number): string {
  if (!(seconds > 0)) {
    return 'later';
  }
  if (seconds <= 90) {
    return 'in a minute';
  }
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) {
    return `in about ${minutes} minutes`;
  }
  const hours = Math.ceil(minutes / 60);
  return `in about ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

@Injectable({
  providedIn: 'root',
})
export class AIChatService {
  private http = inject(HttpClient);
  private authService = inject(AuthService);

  /** Models the server allows, its default first. Loaded once; a failed load is tried again by the next subscriber. */
  readonly models$: Observable<string[]> = defer(() =>
    this.http.get<ApiResponse<string[]>>(`${getApiBaseUrl()}/api/ai/models`),
  ).pipe(
    map((response) => response.data ?? []),
    shareReplay(1),
    catchError((error) => {
      logger.warn('Could not load AI models:', error instanceof HttpErrorResponse ? error.status : error);
      return of([]);
    }),
  );

  /** Null until the user picks one; the server then uses its default, the first of models$. */
  private currentModel: string | null = null;
  private userId: string | null = null;
  private currentSession: AIChatSession | null = null;
  private sessionsSubject = new BehaviorSubject<AIChatSession[]>([]);

  public sessions$ = this.sessionsSubject.asObservable();

  constructor() {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    this.authService.currentUser$.pipe(takeUntilDestroyed()).subscribe((user) => this.loadSessions(user?.id ?? null));
  }

  /** Where one user's chat history is kept in this browser. */
  storageKey(userId: string): string {
    return `${LEGACY_STORAGE_KEY}:${userId}`;
  }

  /**
   * Send a message to the AI chatbot
   */
  sendMessage(message: string, sessionId?: string): Observable<AIChatMessage> {
    // The reply joins the session the message came from, even if another user signs in meanwhile
    const session = sessionId ? this.getSessionById(sessionId) : this.getCurrentSession();
    this.addMessage(session, this.newMessage('user', message));

    return this.sendMessageToBackend(message).pipe(
      map((content) => this.reply(session, content)),
      catchError((error) => {
        logger.warn('AI chat request failed:', error instanceof HttpErrorResponse ? error.status : error);
        return of(this.reply(session, this.errorText(error)));
      }),
    );
  }

  /**
   * Send message to backend AI service. Never resent here: the server already retries
   * OpenRouter once, and every request spends one of the user's daily AI requests.
   */
  private sendMessageToBackend(message: string): Observable<string> {
    const requestBody: { message: string; model?: string } = { message };
    if (this.currentModel) {
      requestBody.model = this.currentModel;
    }

    return this.http.post<ApiResponse<string>>(`${getApiBaseUrl()}/api/ai/chat`, requestBody).pipe(
      timeout(60000),
      map((response) => response.data || 'Sorry, I could not process your request.'),
    );
  }

  private reply(session: AIChatSession | null, content: string): AIChatMessage {
    const assistantMessage = this.newMessage('assistant', content);
    this.addMessage(session, assistantMessage);
    return assistantMessage;
  }

  /** What the chat shows for a question that failed, in words meant for travelers. */
  private errorText(error: unknown): string {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return OFFLINE_TEXT;
      }
      if (error.status === 429) {
        const wait = waitText(Number(error.headers.get('Retry-After')));
        return `You've reached the question limit for now. Please try again ${wait}.`;
      }
      // Only the API's own errors have a code; for the rest, apiEnvelopeInterceptor writes a technical message
      if (error.error?.code && typeof error.error.message === 'string') {
        return error.error.message;
      }
    }
    return UNAVAILABLE_TEXT;
  }

  /**
   * Get travel recommendations based on user preferences
   */
  getTravelRecommendations(preferences: {
    destination?: string;
    budget?: number;
    duration?: number;
    interests?: string[];
    travelStyle?: string;
  }): Observable<string> {
    // Try backend first
    return this.http.post<any>(`${getApiBaseUrl()}/api/ai/recommendations`, preferences).pipe(
      map((response) => response.data),
      catchError((error) => {
        logger.warn('Backend AI service unavailable, using direct prompt:', error);
        const prompt = this.buildTravelRecommendationPrompt(preferences);
        return this.sendMessage(prompt).pipe(map((response) => response.content));
      }),
    );
  }

  /**
   * Get itinerary suggestions
   */
  getItinerarySuggestions(destination: string, duration: number, interests: string[]): Observable<string> {
    const prompt = this.buildItineraryPrompt(destination, duration, interests);
    return this.sendMessage(prompt).pipe(map((response) => response.content));
  }

  /**
   * Get travel buddy matching suggestions
   */
  getTravelBuddySuggestions(userProfile: {
    age: number;
    interests: string[];
    travelStyle: string;
    destinations: string[];
  }): Observable<string> {
    const prompt = this.buildTravelBuddyPrompt(userProfile);
    return this.sendMessage(prompt).pipe(map((response) => response.content));
  }

  /**
   * Create a new chat session
   */
  createNewSession(): AIChatSession {
    const session: AIChatSession = {
      id: this.generateId(),
      messages: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    this.currentSession = session;
    this.sessionsSubject.next([...this.sessionsSubject.value, session].slice(-MAX_STORED_SESSIONS));
    this.saveSessions();
    return session;
  }

  /**
   * Get current session
   */
  getCurrentSession(): AIChatSession {
    if (!this.currentSession) {
      return this.createNewSession();
    }
    return this.currentSession;
  }

  /**
   * Switch to a different AI model
   */
  switchModel(model: string): void {
    this.currentModel = model;
    logger.debug(`Switched to model: ${model}`);
  }

  /**
   * The model the user chose, or null when the server's default is used
   */
  getCurrentModel(): string | null {
    return this.currentModel;
  }

  private addMessage(session: AIChatSession | null, message: AIChatMessage): void {
    if (session) {
      session.messages.push(message);
      session.updatedAt = new Date();
      this.saveSessions();
    }
  }

  private getSessionById(sessionId: string): AIChatSession | null {
    const sessions = this.sessionsSubject.value;
    return sessions.find((s) => s.id === sessionId) || null;
  }

  /** Shows the signed-in user's own history, or none when signed out. */
  private loadSessions(userId: string | null): void {
    this.userId = userId;
    let sessions: AIChatSession[] = [];
    const saved = userId ? localStorage.getItem(this.storageKey(userId)) : null;
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        sessions = Array.isArray(parsed) ? parsed : [];
      } catch (error) {
        logger.error('Error loading AI sessions:', error);
      }
    }
    this.currentSession = sessions.length > 0 ? sessions[sessions.length - 1] : null;
    this.sessionsSubject.next(sessions);
  }

  /** Writes the history under the signed-in user's key; nothing is stored while signed out. */
  private saveSessions(): void {
    const sessions = this.sessionsSubject.value;
    if (this.userId) {
      try {
        localStorage.setItem(this.storageKey(this.userId), JSON.stringify(sessions));
      } catch (error) {
        // A full storage quota must not stop the chat itself
        logger.warn('Could not save AI chat history:', error);
      }
    }
    this.sessionsSubject.next(sessions);
  }

  private newMessage(role: AIChatMessage['role'], content: string): AIChatMessage {
    return { id: this.generateId(), role, content, timestamp: new Date() };
  }

  private generateId(): string {
    return Date.now().toString(36) + Math.random().toString(36).substr(2);
  }

  private buildTravelRecommendationPrompt(preferences: any): string {
    return `You are a travel expert specializing in Bangladesh and global destinations.
    Help the user plan their trip based on these preferences:
    - Destination: ${preferences.destination || 'Not specified'}
    - Budget: ${preferences.budget ? `$${preferences.budget}` : 'Not specified'}
    - Duration: ${preferences.duration ? `${preferences.duration} days` : 'Not specified'}
    - Interests: ${preferences.interests?.join(', ') || 'Not specified'}
    - Travel Style: ${preferences.travelStyle || 'Not specified'}

    Provide specific, actionable recommendations including:
    1. Best places to visit
    2. Local experiences to try
    3. Budget-friendly options
    4. Cultural insights
    5. Practical tips for Bangladeshi travelers

    Keep your response conversational and helpful.`;
  }

  private buildItineraryPrompt(destination: string, duration: number, interests: string[]): string {
    return `Create a detailed ${duration}-day itinerary for ${destination} focusing on these interests: ${interests.join(', ')}.

    Include:
    1. Day-by-day breakdown
    2. Specific attractions and activities
    3. Local food recommendations
    4. Transportation options
    5. Budget estimates in BDT
    6. Cultural tips for Bangladeshi travelers
    7. Best times to visit each location

    Make it practical and enjoyable for travelers from Bangladesh.`;
  }

  private buildTravelBuddyPrompt(userProfile: any): string {
    return `Help find the perfect travel buddy for a ${userProfile.age}-year-old who enjoys: ${userProfile.interests.join(', ')}.

    Travel style: ${userProfile.travelStyle}
    Interested destinations: ${userProfile.destinations.join(', ')}

    Provide suggestions for:
    1. Compatible personality types
    2. Shared interest activities
    3. Communication tips
    4. Safety considerations
    5. How to approach potential travel buddies

    Focus on creating meaningful connections within the Bangladeshi travel community.`;
  }
}
