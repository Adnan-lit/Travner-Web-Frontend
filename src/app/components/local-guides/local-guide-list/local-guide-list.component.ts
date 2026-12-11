import { logger } from '../../../core/logging/logger';
import { ChangeDetectionStrategy, ChangeDetectorRef, Component, OnInit, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LocalGuideService } from '../../../services/local-guide.service';
import { LocalGuide, LocalGuideSearchParams } from '../../../models/location.model';
import { LoaderComponent } from '../../../shared/loader.component';

import { AvatarComponent } from '../../../shared/avatar.component';

@Component({
  selector: 'app-local-guide-list',
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LoaderComponent, CommonModule, FormsModule, AvatarComponent],
  templateUrl: './local-guide-list.component.html',
  styleUrls: ['./local-guide-list.component.css', '../../../shared/list-page.css'],
})
export class LocalGuideListComponent implements OnInit {
  /** Phones only: filters fold behind a button. */
  filtersOpen = false;

  private localGuideService = inject(LocalGuideService);
  private router = inject(Router);

  localGuides: LocalGuide[] = [];
  loading = false;
  error: string | null = null;

  // Search and filter parameters
  searchParams: LocalGuideSearchParams = {
    page: 0,
    size: 10,
    sortBy: 'rating',
    direction: 'desc',
    isAvailable: true,
  };

  // Filter options
  locations: string[] = [];
  selectedLocation = '';
  selectedLanguages: string[] = [];
  selectedSpecialties: string[] = [];
  priceRange = { min: 0, max: 1000 };
  ratingRange = { min: 0, max: 5 };

  // Pagination
  currentPage = 0;
  totalPages = 0;
  totalElements = 0;

  private readonly cdr = inject(ChangeDetectorRef);

  ngOnInit(): void {
    this.loadLocalGuides();
  }

  loadLocalGuides(): void {
    this.loading = true;
    this.error = null;

    const params = {
      ...this.searchParams,
      page: this.currentPage,
      location: this.selectedLocation || undefined,
      languages: this.selectedLanguages.length > 0 ? this.selectedLanguages : undefined,
      specialties: this.selectedSpecialties.length > 0 ? this.selectedSpecialties : undefined,
      minPrice: this.priceRange.min,
      maxPrice: this.priceRange.max,
      minRating: this.ratingRange.min,
      maxRating: this.ratingRange.max,
    };

    this.localGuideService.getLocalGuides(params).subscribe({
      next: (response) => {
        this.localGuides = response.data || [];
        this.totalPages = response.pagination?.totalPages || 0;
        this.totalElements = response.pagination?.totalElements || 0;
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.error = 'Failed to load local guides';
        this.loading = false;
        this.cdr.markForCheck();
        logger.error('Error loading local guides:', error);
      },
    });
  }

  onSearch(): void {
    this.currentPage = 0;
    this.loadLocalGuides();
  }

  onFilterChange(): void {
    this.currentPage = 0;
    this.loadLocalGuides();
  }

  onPageChange(page: number): void {
    this.currentPage = page;
    this.loadLocalGuides();
  }

  viewLocalGuide(id: string): void {
    this.router.navigate(['/local-guides', id]);
  }

  createLocalGuide(): void {
    this.router.navigate(['/local-guides/create']);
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

  trackByLocalGuideId(_index: number, guide: LocalGuide): string {
    return guide.id;
  }

  trackByValue(index: number, value: string): string {
    return `${index}:${value}`;
  }

  trackByPage(_index: number, page: number): number {
    return page;
  }

  formatPrice(price: number, currency: string): string {
    return `${currency} ${price.toFixed(2)}/hour`;
  }

  getRatingStars(rating: number): string[] {
    const stars = [];
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 !== 0;

    for (let i = 0; i < fullStars; i++) {
      stars.push('full');
    }

    if (hasHalfStar) {
      stars.push('half');
    }

    while (stars.length < 5) {
      stars.push('empty');
    }

    return stars;
  }

  getAvailabilityClass(isAvailable: boolean): string {
    return isAvailable ? 'available' : 'unavailable';
  }

  getAvailabilityText(isAvailable: boolean): string {
    return isAvailable ? 'Available' : 'Unavailable';
  }

  /** Display name for the person on a card: full name, else @handle. */
  personName(p?: { firstName?: string; lastName?: string; userName?: string } | null): string {
    const full = [p?.firstName, p?.lastName].filter(Boolean).join(' ').trim();
    return full || (p?.userName ? '@' + p.userName : '');
  }
}
