import { logger } from '../../core/logging/logger';
import { Component, DestroyRef, OnInit, HostListener, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterModule, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';
import { AuthService } from '../../services/auth.service';
import { MarketplaceService } from '../../services/marketplace.service';
import { AvatarComponent } from '../../shared/avatar.component';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.css'],
  imports: [RouterModule, AvatarComponent],
})
export class NavbarComponent implements OnInit {
  protected router = inject(Router);
  private authService = inject(AuthService);
  private marketplaceService = inject(MarketplaceService);
  private readonly destroyRef = inject(DestroyRef);

  isAuthenticated = false;
  currentUser: any = null;
  showMobileMenu = false;
  showUserMenu = false;
  cartItemCount = 0;

  /** Hidden while scrolling down past the first screen, shown again on scroll up. */
  hidden = false;
  /** Adds a soft shadow once the page has scrolled. */
  scrolled = false;
  private lastScrollY = 0;

  /** Full name for avatar initials ("Rafi Hasan" gives RH), falling back to the username. */
  get avatarName(): string {
    const user = this.currentUser;
    const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ');
    return full || user?.userName || '';
  }

  ngOnInit(): void {
    this.authService.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      this.isAuthenticated = !!user;
      this.currentUser = user;
      this.refreshCartCount();
    });

    this.router.events
      .pipe(
        filter((e) => e instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.hidden = false;
        this.closeMobileMenu();
        this.closeUserMenu();
        this.refreshCartCount();
      });
  }

  @HostListener('window:scroll')
  onScroll(): void {
    const currentY = window.scrollY;
    this.scrolled = currentY > 8;
    this.hidden = currentY > this.lastScrollY && currentY > 240 && !this.showMobileMenu && !this.showUserMenu;
    this.lastScrollY = currentY;
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeUserMenu();
    this.closeMobileMenu();
  }

  isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  isMarketplacePage(): boolean {
    return this.router.url.startsWith('/marketplace');
  }

  logout(): void {
    this.authService.logout();
    this.router.navigate(['/']);
  }

  toggleMobileMenu(): void {
    this.showMobileMenu = !this.showMobileMenu;
  }

  closeMobileMenu(): void {
    this.showMobileMenu = false;
  }

  toggleUserMenu(): void {
    this.showUserMenu = !this.showUserMenu;
  }

  closeUserMenu(): void {
    this.showUserMenu = false;
  }

  go(path: string): void {
    this.router.navigate([path]);
  }

  /** The cart badge only matters on marketplace pages, so only fetch it there. */
  private refreshCartCount(): void {
    if (!this.isAuthenticated || !this.isMarketplacePage() || !this.authService.isAuthenticated()) {
      this.cartItemCount = 0;
      return;
    }
    this.marketplaceService
      .getCartItemCount()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => (this.cartItemCount = response?.data || 0),
        error: (err: unknown) => {
          logger.warn('navbar.cartCount.failed', err);
          this.cartItemCount = 0;
        },
      });
  }
}
