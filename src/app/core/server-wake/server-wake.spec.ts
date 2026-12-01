import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { SLOW_REQUEST_MS, ServerWakeService, serverWakeInterceptor } from './server-wake';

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

  it('ignores a fast API call and non-API requests', fakeAsync(() => {
    http.get('/api/posts').subscribe();
    backend.expectOne('/api/posts').flush({});
    http.get('/assets/config.json').subscribe();
    tick(SLOW_REQUEST_MS * 2);

    expect(wake.waking()).toBeFalse();
    backend.expectOne('/assets/config.json').flush({});
  }));
});
