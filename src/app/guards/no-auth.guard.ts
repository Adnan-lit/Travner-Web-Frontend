import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { CanActivate, Router, ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { Observable } from 'rxjs';
import { map, take } from 'rxjs/operators';

@Injectable({
  providedIn: 'root',
})
export class NoAuthGuard implements CanActivate {
  private authService = inject(AuthService);
  private router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): Observable<boolean> {
    logger.debug('🔐 NoAuthGuard: Checking if user should access auth pages:', state.url);

    // Wait for the startup session restore so a cold backend can't bounce a signed-in user
    return this.authService.settledUser$.pipe(
      take(1),
      map((user) => {
        const isAuthenticated = !!user;

        if (isAuthenticated) {
          logger.debug('✅ NoAuthGuard: User is authenticated, redirecting to appropriate page');
          // Check if user is admin and redirect accordingly
          const isAdmin = user.roles ? user.roles.includes('ADMIN') : false;
          if (isAdmin) {
            this.router.navigate(['/admin']);
          } else {
            this.router.navigate(['/dashboard']);
          }
          return false;
        }

        // If not authenticated, allow access to auth pages
        logger.debug('✅ NoAuthGuard: User not authenticated, allowing access to auth pages');
        return true;
      }),
    );
  }
}
