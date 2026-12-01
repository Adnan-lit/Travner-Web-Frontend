import { Injectable, inject } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '../services/auth.service';
import { ActivatedRouteSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { map, take } from 'rxjs/operators';

@Injectable({
  providedIn: 'root',
})
export class PostOwnerGuard implements CanActivate {
  private authService = inject(AuthService);
  private router = inject(Router);

  canActivate(_route: ActivatedRouteSnapshot): Observable<boolean> {
    // UX-only gate: the backend enforces ownership on every post update, and
    // the edit page shows its error if the user doesn't own the post.
    return this.authService.settledUser$.pipe(
      take(1),
      map((user) => {
        if (!user) {
          this.router.navigate(['/signin']);
          return false;
        }
        return true;
      }),
    );
  }
}
