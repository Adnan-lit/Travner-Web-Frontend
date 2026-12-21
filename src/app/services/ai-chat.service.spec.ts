import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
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

  describe('what a failed question shows', () => {
    const fallback = 'The travel assistant is unavailable right now. Please try again in a few minutes.';

    function replyAfter(respond: (request: TestRequest) => void): string | undefined {
      let reply: AIChatMessage | undefined;
      TestBed.inject(AIChatService)
        .sendMessage('hi')
        .subscribe((message) => (reply = message));
      respond(chatRequest());
      tick(10_000);
      return reply?.content;
    }

    it('says when to ask again after the question limit', fakeAsync(() => {
      const limited = (headers: Record<string, string>) =>
        replyAfter((request) =>
          request.flush(
            { success: false, code: 'RATE_LIMITED', message: 'Rate limit exceeded. Please try again later.' },
            { status: 429, statusText: 'Too Many Requests', headers },
          ),
        );
      const text = (when: string) => `You've reached the question limit for now. Please try again ${when}.`;

      expect(limited({ 'Retry-After': '45' })).toBe(text('in a minute'));
      expect(limited({ 'Retry-After': '600' })).toBe(text('in about 10 minutes'));
      expect(limited({ 'Retry-After': '3600' })).toBe(text('in about 1 hour'));
      expect(limited({ 'Retry-After': '30000' })).toBe(text('in about 9 hours'));
      expect(limited({})).withContext('no Retry-After').toBe(text('later'));
    }));

    it("repeats the API's own words for its other errors", fakeAsync(() => {
      const content = replyAfter((request) =>
        request.flush(
          { success: false, code: 'VALIDATION_ERROR', message: 'Your message is too long.' },
          { status: 400, statusText: 'Bad Request' },
        ),
      );
      expect(content).toBe('Your message is too long.');
    }));

    it('says to check the connection when the server cannot be reached', fakeAsync(() => {
      const content = replyAfter((request) => request.error(new ProgressEvent('error')));
      expect(content).toBe("Couldn't reach the server. Please check your connection and try again.");
    }));

    it('keeps technical messages out of the chat', fakeAsync(() => {
      const content = replyAfter((request) =>
        request.flush('<html><body>Bad gateway</body></html>', {
          status: 502,
          statusText: 'Bad Gateway',
          headers: { 'content-type': 'text/html' },
        }),
      );
      expect(content).toBe(fallback);
    }));
  });
});
