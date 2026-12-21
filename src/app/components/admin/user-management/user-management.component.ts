import { logger } from '../../../core/logging/logger';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { AdminService } from '../../../services/admin.service';
import { AuthService } from '../../../services/auth.service';
import { User, AdminUser } from '../../../models/common.model';
import { LoaderComponent } from '../../../shared/loader.component';
import { parseServerDate } from '../../../shared/format';

interface UserFilters {
  search: string;
  role: string;
  status: string;
  sortBy: string;
  sortOrder: 'asc' | 'desc';
}

interface UserStats {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  inactiveUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
}

@Component({
  selector: 'app-user-management',
  standalone: true,
  imports: [LoaderComponent, CommonModule, FormsModule, RouterModule, NgOptimizedImage],
  templateUrl: './user-management.component.html',
  styleUrls: ['../admin-page.css'],
})
export class UserManagementComponent implements OnInit {
  private adminService = inject(AdminService);
  private authService = inject(AuthService);

  currentUser: User | null = null;
  users: AdminUser[] = [];
  userStats: UserStats = {
    totalUsers: 0,
    activeUsers: 0,
    adminUsers: 0,
    inactiveUsers: 0,
    newUsersToday: 0,
    newUsersThisWeek: 0,
  };

  filters: UserFilters = {
    search: '',
    role: '',
    status: '',
    sortBy: 'createdAt',
    sortOrder: 'desc',
  };

  pagination = {
    page: 0,
    size: 20,
    totalElements: 0,
    totalPages: 0,
  };

  isLoading = false;

  // Modal states
  showUserModal = false;
  showDeleteModal = false;
  selectedUser: AdminUser | null = null;

  private readonly destroyRef = inject(DestroyRef);
  private searchSubject$ = new Subject<string>();

  constructor() {
    // Debounce search input
    this.searchSubject$
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((searchTerm) => {
        this.filters.search = searchTerm;
        this.loadUsers();
      });
  }

  ngOnInit(): void {
    this.authService.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      this.currentUser = user;
      if (user && this.authService.isAdmin()) {
        this.loadUsers();
        this.loadUserStats();
      }
    });
  }

  loadUsers(): void {
    this.isLoading = true;

    this.adminService
      .getUsers(
        this.pagination.page,
        this.pagination.size,
        this.filters.search,
        this.filters.role,
        this.filters.sortBy,
        this.filters.sortOrder as 'asc' | 'desc',
      )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          // Backend returns data as { content: [...], totalElements: N, totalPages: M, ... }
          this.users = response.data?.content || [];
          this.pagination.totalElements = response.data?.totalElements || 0;
          this.pagination.totalPages = response.data?.totalPages || 0;
          this.isLoading = false;
        },
        error: (error) => {
          logger.error('Error loading users:', error);
          this.isLoading = false;
        },
      });
  }

  loadUserStats(): void {
    this.adminService
      .getSystemStats()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          const stats = response.data;
          if (!stats) return;
          this.userStats = {
            totalUsers: stats.totalUsers,
            activeUsers: stats.activeUsers,
            adminUsers: stats.adminUsers,
            inactiveUsers: Math.max(0, stats.totalUsers - stats.activeUsers),
            newUsersToday: stats.newUsersToday ?? 0,
            newUsersThisWeek: stats.newUsersThisWeek ?? 0,
          };
        },
        error: (error) => logger.error('Error loading user stats:', error),
      });
  }

  onSearchChange(searchTerm: string): void {
    this.searchSubject$.next(searchTerm);
  }

  /** The API filters by role and search; deactivated/active is filtered on the loaded page. */
  get visibleUsers(): AdminUser[] {
    if (!this.filters.status) {
      return this.users;
    }
    const wantActive = this.filters.status === 'active';
    return this.users.filter((user) => (user.active !== false) === wantActive);
  }

  onFilterChange(): void {
    this.pagination.page = 0; // Reset to first page
    this.loadUsers();
  }

  onSortChange(): void {
    this.loadUsers();
  }

  onPageChange(page: number): void {
    this.pagination.page = page;
    this.loadUsers();
  }

  onPageSizeChange(size: string | number): void {
    this.pagination.size = typeof size === 'string' ? parseInt(size, 10) : size;
    this.pagination.page = 0;
    this.loadUsers();
  }

  viewUser(user: AdminUser): void {
    this.selectedUser = user;
    this.showUserModal = true;
  }

  editUser(user: AdminUser): void {
    // Navigate to user edit page or open edit modal
    logger.debug('Edit user:', user);
  }

  deleteUser(user: AdminUser): void {
    this.selectedUser = user;
    this.showDeleteModal = true;
  }

  confirmDeleteUser(): void {
    if (!this.selectedUser) return;

    this.adminService
      .deleteUser(this.selectedUser.userName)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response) => {
          logger.debug('User deleted:', response);
          this.loadUsers();
          this.loadUserStats();
          this.showDeleteModal = false;
          this.selectedUser = null;
        },
        error: (error) => {
          logger.error('Error deleting user:', error);
        },
      });
  }

  /** The API sends a roles list; the highest one is what the table shows. */
  roleOf(user: { roles?: string[]; role?: string }): string {
    const roles = user.roles ?? (user.role ? [user.role] : []);
    return roles.includes('ADMIN') ? 'Admin' : 'Member';
  }

  getRoleBadgeClass(role: string): string {
    return role === 'Admin' ? 'badge-primary' : 'badge-secondary';
  }

  getStatusBadgeClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'active':
        return 'badge-success';
      case 'inactive':
        return 'badge-warning';
      case 'banned':
        return 'badge-danger';
      case 'pending':
        return 'badge-info';
      default:
        return 'badge-secondary';
    }
  }

  formatDate(value: string): string {
    const date = parseServerDate(value);
    return date
      ? date.toLocaleDateString('en-US', {
          year: 'numeric',
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        })
      : '';
  }

  getInitials(firstName: string, lastName: string): string {
    return `${firstName?.charAt(0) || ''}${lastName?.charAt(0) || ''}`.toUpperCase();
  }

  closeModal(): void {
    this.showUserModal = false;
    this.showDeleteModal = false;
    this.selectedUser = null;
  }

  getPaginationInfo(): string {
    const start = this.pagination.page * this.pagination.size + 1;
    const end = Math.min((this.pagination.page + 1) * this.pagination.size, this.pagination.totalElements);
    return `${start}-${end} of ${this.pagination.totalElements}`;
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];
    const totalPages = this.pagination.totalPages;
    const currentPage = this.pagination.page;

    // Always show first page
    if (totalPages > 0) {
      pages.push(0);
    }

    // Show pages around current page
    for (let i = Math.max(1, currentPage - 2); i <= Math.min(totalPages - 1, currentPage + 2); i++) {
      if (!pages.includes(i)) {
        pages.push(i);
      }
    }

    // Always show last page
    if (totalPages > 1 && !pages.includes(totalPages - 1)) {
      pages.push(totalPages - 1);
    }

    return pages;
  }
}
