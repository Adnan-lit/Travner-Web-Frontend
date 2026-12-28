import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import {
  SLOW_REQUEST_MS,
  ServerWakeService,
  WAKE_GIVE_UP_MS,
  WAKE_NOTICE_DELAY_MS,
  serverWakeInterceptor,
} from './server-wake';

describe('serverWakeInterceptor', () => {
  let http: HttpClient;
  let backend: HttpTestingController;
  let wake: ServerWakeService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([serverWakeInterceptor])), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
    wake = TestBed.inject(ServerWakeService);
  });

  it('flags an API call that runs past the threshold and clears it when it answers', fakeAsync(() => {
    http.get('/api/posts').subscribe();
    tick(SLOW_REQUEST_MS - 1);
    expect(wake.waking()).toBeFalse();

    tick(1);
    expect(wake.waking()).toBeTrue();

    backend.expectOne('/api/posts').flush({});
    expect(wake.waking()).toBeFalse();
  }));

  it('does not blame the server while the AI assistant is thinking', fakeAsync(() => {
    http.post('https://api.example.com/api/ai/chat', {}).subscribe();
    tick(SLOW_REQUEST_MS * 3);

    expect(wake.waking()).toBeFalse();
    backend.expectOne('https://api.example.com/api/ai/chat').flush({});
  }));

  it('ignores a fast API call and non-API requests', fakeAsync(() => {
    http.get('/api/posts').subscribe();
    backend.expectOne('/api/posts').flush({});
    http.get('/assets/config.json').subscribe();
    tick(SLOW_REQUEST_MS * 2);

    expect(wake.waking()).toBeFalse();
    backend.expectOne('/assets/config.json').flush({});
  }));
});

describe('ServerWakeService.wake', () => {
  let wake: ServerWakeService;
  let ping: jasmine.Spy<() => Promise<boolean>>;

  beforeEach(() => {
    wake = TestBed.inject(ServerWakeService);
    ping = spyOn(wake as unknown as { ping: () => Promise<boolean> }, 'ping');
  });

  it('stays quiet when the backend is already awake', fakeAsync(() => {
    ping.and.resolveTo(true);
    wake.wake();
    tick(WAKE_NOTICE_DELAY_MS * 2);

    expect(wake.phase()).toBe('idle');
  }));

  it('shows the notice while a sleeping backend boots, then says it is ready', fakeAsync(() => {
    let awake = false;
    ping.and.callFake(() => new Promise((resolve) => setTimeout(() => resolve(awake), 1000)));
    wake.wake();

    tick(WAKE_NOTICE_DELAY_MS);
    expect(wake.phase()).toBe('starting');
    tick(10_000);
    expect(wake.elapsedSeconds()).toBeGreaterThanOrEqual(10);

    awake = true;
    for (let waited = 0; wake.phase() === 'starting' && waited < 10_000; waited += 250) tick(250);
    expect(wake.phase()).toBe('ready');
    tick(3000);
    expect(wake.phase()).toBe('idle');
  }));

  it('offers a retry when the backend never answers', fakeAsync(() => {
    ping.and.resolveTo(false);
    wake.wake();
    tick(WAKE_GIVE_UP_MS + 5000);

    expect(wake.phase()).toBe('unreachable');
  }));
});
