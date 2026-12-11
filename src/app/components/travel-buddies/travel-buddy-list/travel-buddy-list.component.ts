import { logger } from '../../../core/logging/logger';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { TravelBuddyService } from '../../../services/travel-buddy.service';
import { TravelBuddy, TravelBuddySearchParams } from '../../../models/location.model';
import { LoaderComponent } from '../../../shared/loader.component';

import { AvatarComponent } from '../../../shared/avatar.component';

@Component({
  selector: 'app-travel-buddy-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoaderComponent, CommonModule, FormsModule, AvatarComponent],
  templateUrl: './travel-buddy-list.component.html',
  styleUrls: ['./travel-buddy-list.component.css', '../../../shared/list-page.css'],
})
export class TravelBuddyListComponent implements OnInit {
  /** Phones only: filters fold behind a button. */
  filtersOpen = false;

  private travelBuddyService = inject(TravelBuddyService);
  private router = inject(Router);

  travelBuddies: TravelBuddy[] = [];
  loading = false;
  error: string | null = null;

  // Search and filter parameters
  searchParams: TravelBuddySearchParams = {
    page: 0,
    size: 10,
    sortBy: 'createdAt',
    direction: 'desc',
    status: 'active',
  };

  // Filter options
  destinations: string[] = [];
  selectedDestination = '';
  selectedInterests: string[] = [];
  ageRange = { min: 18, max: 65 };
  preferredGender = '';

  // Pagination
  currentPage = 0;
  totalPages = 0;
  totalElements = 0;

  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    this.loadTravelBuddies();
  }

  loadTravelBuddies(): void {
    this.loading = true;
    this.error = null;

    const params = {
      ...this.searchParams,
      page: this.currentPage,
      destination: this.selectedDestination || undefined,
      interests: this.selectedInterests.length > 0 ? this.selectedInterests : undefined,
      minAge: this.ageRange.min,
      maxAge: this.ageRange.max,
      preferredGender: this.preferredGender || undefined,
    };

    this.travelBuddyService.getTravelBuddies(params).subscribe({
      next: (response) => {
        this.travelBuddies = response.data || [];
        this.totalPages = response.pagination?.totalPages || 0;
        this.totalElements = response.pagination?.totalElements || 0;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.error = 'Failed to load travel buddies';
        this.loading = false;
        this.cdr.markForCheck();
        logger.error('Error loading travel buddies:', error);
      },
    });
  }

  onSearch(): void {
    this.currentPage = 0;
    this.loadTravelBuddies();
  }

  onFilterChange(): void {
    this.currentPage = 0;
    this.loadTravelBuddies();
  }

  onPageChange(page: number): void {
    this.currentPage = page;
    this.loadTravelBuddies();
  }

  viewTravelBuddy(id: string): void {
    this.router.navigate(['/travel-buddies', id]);
  }

  createTravelBuddy(): void {
    this.router.navigate(['/travel-buddies/create']);
  }

  getPageNumbers(): number[] {
    const pages: number[] = [];
    const start = Math.max(0, this.currentPage - 2);
    const end = Math.min(this.totalPages - 1, this.currentPage + 2);

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }

    return pages;
  }

  trackByTravelBuddyId(_index: number, buddy: TravelBuddy): string {
    return buddy.id;
  }

  trackByValue(index: number, value: string): string {
    return `${index}:${value}`;
  }

  trackByPage(_index: number, page: number): number {
    return page;
  }

  formatDate(dateString?: string): string {
    const date = dateString ? new Date(dateString) : null;
    if (!date || Number.isNaN(date.getTime())) {
      return 'Open';
    }
    return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }

  getDuration(startDate: string, endDate?: string): string {
    const start = new Date(startDate).getTime();
    const end = endDate ? new Date(endDate).getTime() : NaN;
    if (Number.isNaN(start) || Number.isNaN(end)) {
      return '';
    }
    const days = Math.max(1, Math.ceil(Math.abs(end - start) / (1000 * 60 * 60 * 24)));
    return days === 1 ? '1 day' : `${days} days`;
  }

  getStatusClass(status: string): string {
    switch (status?.toLowerCase()) {
      case 'active':
        return 'status-active';
      case 'matched':
        return 'status-matched';
      case 'expired':
        return 'status-expired';
      case 'cancelled':
        return 'status-cancelled';
      default:
        return 'status-default';
    }
  }

  getStatusText(status: string): string {
    switch (status?.toLowerCase()) {
      case 'active':
        return 'Looking for buddies';
      case 'matched':
        return 'Matched';
      case 'expired':
        return 'Expired';
      case 'cancelled':
        return 'Cancelled';
      default:
        return status;
    }
  }

  /** Display name for the person on a card: full name, else @handle. */
  personName(p?: { firstName?: string; lastName?: string; userName?: string } | null): string {
    const full = [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim();
    return full || (p?.userName ? '@' + p.userName : '');
  }
}
