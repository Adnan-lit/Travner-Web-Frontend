import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { Observable } from 'rxjs';
import { map, take } from 'rxjs/operators';

@Injectable({
  providedIn: 'root',
})
export class AdminGuard implements CanActivate {
  private authService = inject(AuthService);
  private router = inject(Router);

  canActivate(): Observable<boolean> {
    logger.debug('admin-guard.check');

    // Wait for the startup session restore so a cold backend can't bounce a signed-in user
    return this.authService.settledUser$.pipe(
      take(1),
      map((user) => {
        const isAuthenticated = !!user;
        const isAdmin = user && user.roles ? user.roles.includes('ADMIN') : false;

        logger.debug('admin-guard.result', isAuthenticated, isAdmin);

        if (isAuthenticated && isAdmin) {
          logger.debug('✅ AdminGuard: Access granted - user is admin');
          return true;
        }

        // If not authenticated, redirect to sign-in
        if (!isAuthenticated) {
          logger.debug('❌ AdminGuard: User not authenticated, redirecting to signin');
          this.router.navigate(['/signin']);
        } else {
          // User is authenticated but not admin, redirect to dashboard
          logger.debug('❌ AdminGuard: User authenticated but not admin, redirecting to dashboard');
          this.router.navigate(['/dashboard']);
        }
        return false;
      }),
    );
  }
}
