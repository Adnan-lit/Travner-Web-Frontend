import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { apiEnvelopeInterceptor } from '../core/http/api-envelope.interceptor';
import { User } from '../models/common.model';
import { AIChatMessage, AIChatService, AIChatSession } from './ai-chat.service';
import { AuthService } from './auth.service';

describe('AIChatService', () => {
  const userA: User = { id: 'userA', userName: 'alice' };
  const userB: User = { id: 'userB', userName: 'bob' };
  const unavailable = 'The travel assistant is unavailable right now. Please try again in a minute.';

  let currentUser: BehaviorSubject<User | null>;
  let http: HttpTestingController;

  const chatRequest = () => http.expectOne((req) => req.url.endsWith('/api/ai/chat'));
  const stored = (key: string): AIChatSession[] => JSON.parse(localStorage.getItem(key) ?? 'null') ?? [];

  beforeEach(() => {
    localStorage.clear();
    currentUser = new BehaviorSubject<User | null>(userA);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiEnvelopeInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { currentUser$: currentUser.asObservable() } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    localStorage.clear();
  });

  it('loads the model list from the API', () => {
    const service = TestBed.inject(AIChatService);
    let models: string[] = [];
    service.models$.subscribe((list) => (models = list));

    http.expectOne((req) => req.url.endsWith('/api/ai/models')).flush({ success: true, data: ['openrouter/free'] });

    expect(models).toEqual(['openrouter/free']);
  });

  it("keeps each user's history under their own key", () => {
    const service = TestBed.inject(AIChatService);
    let sessions: AIChatSession[] = [];
    service.sessions$.subscribe((list) => (sessions = list));

    const session = service.createNewSession();
    expect(stored('travner-ai-sessions:userA').map((s) => s.id)).toEqual([session.id]);

    currentUser.next(userB);
    expect(sessions).toEqual([]);
    expect(service.getCurrentSession().id).not.toBe(session.id);

    currentUser.next(userA);
    expect(sessions.map((s) => s.id)).toEqual([session.id]);
  });

  it("keeps a reply that arrives after the user changes out of the new user's history", () => {
    const service = TestBed.inject(AIChatService);
    service.sendMessage('hi').subscribe();
    const request = chatRequest();

    currentUser.next(userB);
    request.flush({ success: true, data: 'Hello' });

    const contents = stored('travner-ai-sessions:userB').flatMap((s) => s.messages.map((m) => m.content));
    expect(contents).not.toContain('Hello');
  });

  it('stores nothing while signed out', () => {
    currentUser.next(null);
    const service = TestBed.inject(AIChatService);

    service.createNewSession();

    expect(localStorage.length).toBe(0);
  });

  it('removes the old shared history key', () => {
    localStorage.setItem('travner-ai-sessions', JSON.stringify([{ id: 'old', messages: [] }]));

    TestBed.inject(AIChatService);

    expect(localStorage.getItem('travner-ai-sessions')).toBeNull();
  });

  it('lets the server pick the model until the user chooses one', () => {
    const service = TestBed.inject(AIChatService);

    service.sendMessage('hi').subscribe();
    const first = chatRequest();
    expect(first.request.body).toEqual({ message: 'hi' });
    first.flush({ success: true, data: 'Hello' });

    service.switchModel('example/backup-model:free');
    service.sendMessage('again').subscribe();
    const second = chatRequest();
    expect(second.request.body).toEqual({ message: 'again', model: 'example/backup-model:free' });
    second.flush({ success: true, data: 'Hello again' });
  });

  it("shows the server's message when the assistant is unavailable", fakeAsync(() => {
    const service = TestBed.inject(AIChatService);
    let reply: AIChatMessage | undefined;
    service.sendMessage('hi').subscribe((message) => (reply = message));

    chatRequest().flush(
      { success: false, code: 'AI_UNAVAILABLE', message: unavailable },
      { status: 503, statusText: 'Service Unavailable' },
    );
    tick(10_000);

    expect(reply?.role).toBe('assistant');
    expect(reply?.content).toBe(unavailable);
  }));

  it('does not resend a failed message', fakeAsync(() => {
    const service = TestBed.inject(AIChatService);
    let reply: AIChatMessage | undefined;
    service.sendMessage('hi').subscribe((message) => (reply = message));

    chatRequest().flush({ success: false, message: 'boom' }, { status: 500, statusText: 'Server Error' });
    tick(10_000);

    // Each resend would spend another of the user's daily AI requests
    http.expectNone((req) => req.url.endsWith('/api/ai/chat'));
    expect(reply?.role).toBe('assistant');
    expect(reply?.content).not.toBe(unavailable);
  }));
});
