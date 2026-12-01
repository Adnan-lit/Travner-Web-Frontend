import { TestBed } from '@angular/core/testing';
import { NEVER, of } from 'rxjs';
import { initializeApp } from './app.config';
import { getApiBaseUrl, resetRuntimeConfig } from './config/runtime.config';
import { AuthService } from './services/auth.service';
import { ServerWakeService } from './core/server-wake/server-wake';

describe('app initialization', () => {
  const wakeStub = { provide: ServerWakeService, useValue: { wake: () => Promise.resolve(true) } };

  afterEach(() => resetRuntimeConfig());

  it('loads runtime config before AuthService is constructed', async () => {
    const fetchSpy = spyOn(window, 'fetch').and.returnValue(
      Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ apiBaseUrl: 'https://preview.example' }),
      } as Response),
    );
    let apiBaseUrlAtConstruction = '';

    class AuthStub {
      constructor() {
        apiBaseUrlAtConstruction = getApiBaseUrl();
      }

      initializeSession(): ReturnType<AuthService['initializeSession']> {
        return of(true);
      }
    }

    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useClass: AuthStub }, wakeStub],
    });

    const restored = await TestBed.runInInjectionContext(() => initializeApp());

    expect(fetchSpy).toHaveBeenCalled();
    expect(apiBaseUrlAtConstruction).toBe('https://preview.example');
    expect(restored).toBeTrue();
  });

  it('stops waiting for a slow session restore so the app can render', async () => {
    spyOn(window, 'fetch').and.returnValue(Promise.reject(new Error('offline')));

    TestBed.configureTestingModule({
      providers: [{ provide: AuthService, useValue: { initializeSession: () => NEVER } }, wakeStub],
    });

    const restored = await TestBed.runInInjectionContext(() => initializeApp(10));

    expect(restored).toBeNull();
  });
});
