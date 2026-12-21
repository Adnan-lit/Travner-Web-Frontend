import { Route } from '@angular/router';
import { routes } from './app.routes';
import { AdminAnalyticsComponent } from './components/admin/admin-analytics/admin-analytics.component';
import { AdminSettingsComponent } from './components/admin/admin-settings/admin-settings.component';
import { ItineraryCreateComponent } from './components/itineraries/itinerary-create/itinerary-create.component';
import { LocalGuideCreateComponent } from './components/local-guides/local-guide-create/local-guide-create.component';
import { LocalGuideDetailComponent } from './components/local-guides/local-guide-detail/local-guide-detail.component';
import { NotFoundComponent } from './components/error/not-found/not-found.component';
import { ProductListComponent } from './components/marketplace/product-list/product-list.component';
import { TravelBuddyCreateComponent } from './components/travel-buddies/travel-buddy-create/travel-buddy-create.component';
import { TravelBuddyDetailComponent } from './components/travel-buddies/travel-buddy-detail/travel-buddy-detail.component';
import { AdminGuard } from './guards/admin.guard';
import { AuthGuard } from './guards/auth.guard';

describe('app routes (P3-01/P3-02)', () => {
  const layout = routes.find((route) => route.path === '') as Route;
  const children = layout.children ?? [];

  function child(path: string): Route {
    const route = children.find((candidate) => candidate.path === path);
    expect(route).withContext(`missing child route: ${path}`).toBeDefined();
    return route as Route;
  }

  // Compare class references, not .name: bundlers may rename classes (e.g. "AuthGuard2").
  async function loadedComponent(route: Route): Promise<unknown> {
    const loader = route.loadComponent as (() => Promise<unknown>) | undefined;
    if (!loader) {
      return undefined;
    }
    const resolved = await loader();
    return (resolved as { default?: unknown })?.default ?? resolved;
  }

  function guards(route: Route): unknown[] {
    return route.canActivate ?? [];
  }

  it('routes create and detail paths to the real components', async () => {
    expect(await loadedComponent(child('travel-buddies/create'))).toBe(TravelBuddyCreateComponent);
    expect(await loadedComponent(child('travel-buddies/:id'))).toBe(TravelBuddyDetailComponent);
    expect(await loadedComponent(child('local-guides/create'))).toBe(LocalGuideCreateComponent);
    expect(await loadedComponent(child('local-guides/:id'))).toBe(LocalGuideDetailComponent);
    expect(await loadedComponent(child('itineraries/create'))).toBe(ItineraryCreateComponent);
  });

  it('guards routes that create or manage user-owned data', () => {
    const guardedPaths = [
      'travel-buddies/create',
      'local-guides/create',
      'itineraries/create',
      'profile',
      'settings',
      'ai-chat',
    ];

    guardedPaths.forEach((path) => {
      expect(guards(child(path))).toContain(AuthGuard);
    });
  });

  it('uses the canonical product list component for the marketplace', async () => {
    expect(await loadedComponent(child('marketplace'))).toBe(ProductListComponent);
  });

  it('uses real admin analytics and settings pages instead of the dashboard', async () => {
    const admin = child('admin');
    const adminChildren = admin.children ?? [];
    const analytics = adminChildren.find((route) => route.path === 'analytics') as Route;
    const settings = adminChildren.find((route) => route.path === 'settings') as Route;

    expect(await loadedComponent(analytics)).toBe(AdminAnalyticsComponent);
    expect(await loadedComponent(settings)).toBe(AdminSettingsComponent);
    expect(guards(admin)).toContain(AdminGuard);
  });

  it('renders the 404 page for unknown URLs', async () => {
    const explicitNotFound = routes.find((route) => route.path === '404') as Route;
    const wildcard = routes.find((route) => route.path === '**') as Route;

    expect(await loadedComponent(explicitNotFound)).toBe(NotFoundComponent);
    expect(await loadedComponent(wildcard)).toBe(NotFoundComponent);
    expect(wildcard.redirectTo).toBeUndefined();
  });

  it('keeps the legacy user profile link working', () => {
    const legacy = child('user/profile');
    expect(legacy.redirectTo).toBe('profile');
    expect(legacy.pathMatch).toBe('full');
  });

  it('lazy-loads all feature pages and keeps only the layout eager', () => {
    expect(children.filter((route) => route.component)).toEqual([]);
    expect((child('admin').children ?? []).filter((route) => route.component)).toEqual([]);
    expect(routes.filter((route) => route.loadComponent).length).toBe(7);
  });

  it('preloads only public landing routes', () => {
    ['community', 'marketplace'].forEach((path) => {
      expect(child(path).data?.['preload']).toBeTrue();
    });
    expect(child('dashboard').data?.['preload']).toBeUndefined();
  });
});
