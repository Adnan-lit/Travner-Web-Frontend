import { HttpClient, HttpErrorResponse, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AuthService } from '../../services/auth.service';
import { ToastService } from '../../services/toast.service';
import { configureRuntimeConfig, resetRuntimeConfig } from '../../config/runtime.config';
import { apiEnvelopeInterceptor } from './api-envelope.interceptor';
import { authTokenInterceptor } from './auth-token.interceptor';

describe('authTokenInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: jasmine.SpyObj<AuthService>;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    resetRuntimeConfig();
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['showAuthError']);
    auth = jasmine.createSpyObj<AuthService>('AuthService', ['getAccessToken', 'refresh', 'logout'], {
      accessToken$: of(null),
    });
    auth.getAccessToken.and.returnValue('old-token');
    auth.refresh.and.returnValue(of({} as any));

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([apiEnvelopeInterceptor, authTokenInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: auth },
        { provide: ToastService, useValue: toast },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    resetRuntimeConfig();
    httpMock.verify();
  });

  it('attaches a bearer token to protected API calls', () => {
    http.post('/api/posts', {}).subscribe();

    const request = httpMock.expectOne('/api/posts');
    expect(request.request.headers.get('Authorization')).toBe('Bearer old-token');
    request.flush({});
  });

  it('never attaches a Basic header or token to login/refresh', () => {
    http.post('/api/auth/login', { username: 'alice', password: 'pw' }).subscribe();

    const request = httpMock.expectOne('/api/auth/login');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({});
  });

  it('sends public GETs anonymously when signed out', () => {
    auth.getAccessToken.and.returnValue(null);
    http.get('/api/posts').subscribe();

    const request = httpMock.expectOne('/api/posts');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush([]);
  });

  it('attaches the token to the following feed, which sits under the public /api/posts prefix', () => {
    http.get('/api/posts/feed').subscribe();

    const request = httpMock.expectOne('/api/posts/feed');
    expect(request.request.headers.get('Authorization')).toBe('Bearer old-token');
    request.flush([]);
  });

  it('attaches the token to itinerary reads so owners see their private itineraries', () => {
    http.get('/api/itineraries/abc').subscribe();

    const request = httpMock.expectOne('/api/itineraries/abc');
    expect(request.request.headers.get('Authorization')).toBe('Bearer old-token');
    request.flush({});
  });

  it('retries a public GET anonymously, without an error toast, when the session cannot be refreshed', () => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    let body: unknown;
    http.get('/api/posts').subscribe((value) => (body = value));

    httpMock.expectOne('/api/posts').flush({}, { status: 401, statusText: 'Unauthorized' });
    const retry = httpMock.expectOne('/api/posts');
    expect(retry.request.headers.has('Authorization')).toBe(false);
    retry.flush([]);

    expect(auth.logout).toHaveBeenCalledWith({ redirect: false });
    expect(toast.showAuthError).not.toHaveBeenCalled();
    expect(body).toBeDefined();
  });

  it('refreshes once, retries with the new token and stays logged in', () => {
    auth.getAccessToken.and.returnValues('old-token', 'new-token');
    http.post('/api/posts', {}).subscribe();

    const first = httpMock.expectOne('/api/posts');
    expect(first.request.headers.get('Authorization')).toBe('Bearer old-token');
    first.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(auth.refresh).toHaveBeenCalledTimes(1);
    const retry = httpMock.expectOne('/api/posts');
    expect(retry.request.headers.get('Authorization')).toBe('Bearer new-token');
    retry.flush({});
    expect(auth.logout).not.toHaveBeenCalled();
  });

  it('logs out when the refresh fails instead of retrying forever', () => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 401 })));
    http.post('/api/posts', {}).subscribe({ error: () => undefined });

    const request = httpMock.expectOne('/api/posts');
    request.flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(auth.refresh).toHaveBeenCalledTimes(1);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(toast.showAuthError).toHaveBeenCalledTimes(1);
    httpMock.expectNone('/api/posts');
  });

  it('does not log out when the refresh fails because the server is unreachable', () => {
    auth.refresh.and.returnValue(throwError(() => new HttpErrorResponse({ status: 0 })));
    let received: HttpErrorResponse | undefined;
    http.post('/api/posts', {}).subscribe({ error: (error: HttpErrorResponse) => (received = error) });

    httpMock.expectOne('/api/posts').flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });

    expect(received?.status).toBe(0);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(toast.showAuthError).not.toHaveBeenCalled();
    httpMock.expectNone('/api/posts');
  });

  it('does not log out when the retried request fails after a good refresh', () => {
    auth.getAccessToken.and.returnValues('old-token', 'new-token');
    let received: HttpErrorResponse | undefined;
    http.post('/api/posts', {}).subscribe({ error: (error: HttpErrorResponse) => (received = error) });

    httpMock.expectOne('/api/posts').flush('Unauthorized', { status: 401, statusText: 'Unauthorized' });
    httpMock.expectOne('/api/posts').flush('Boom', { status: 500, statusText: 'Server Error' });

    expect(received?.status).toBe(500);
    expect(auth.logout).not.toHaveBeenCalled();
    expect(toast.showAuthError).not.toHaveBeenCalled();
  });

  it('does not refresh on non-401 errors', () => {
    http.post('/api/posts', {}).subscribe({ error: () => undefined });

    const request = httpMock.expectOne('/api/posts');
    request.flush('Forbidden', { status: 403, statusText: 'Forbidden' });

    expect(auth.refresh).not.toHaveBeenCalled();
  });

  it('attaches a bearer token to a configured preview API origin', () => {
    configureRuntimeConfig({ apiBaseUrl: 'https://preview.example' });
    http.post('https://preview.example/api/posts', {}).subscribe();

    const request = httpMock.expectOne('https://preview.example/api/posts');
    expect(request.request.headers.get('Authorization')).toBe('Bearer old-token');
    request.flush({});
  });
});
