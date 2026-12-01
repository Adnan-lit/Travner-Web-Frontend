import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { ItineraryService } from '../../../services/itinerary.service';
import { AuthService } from '../../../services/auth.service';
import { Itinerary, ItineraryListResponse } from '../../../models/location.model';
import { destinationPhoto } from '../../../shared/destination-photo';
import { formatMoney, tripDays } from '../../../shared/format';
import { LoaderComponent } from '../../../shared/loader.component';

type Tab = 'all' | 'templates' | 'mine';

const PAGE_SIZE = 12;

@Component({
  selector: 'app-itinerary-list',
  standalone: true,
  imports: [LoaderComponent, FormsModule, RouterLink],
  templateUrl: './itinerary-list.component.html',
  styleUrls: ['./itinerary-list.component.css'],
})
export class ItineraryListComponent implements OnInit {
  private itineraryService = inject(ItineraryService);
  private authService = inject(AuthService);

  itineraries: Itinerary[] = [];
  loading = false;
  error: string | null = null;

  tab: Tab = 'all';
  query = '';
  /** The query the current results were loaded for, so the heading matches what is shown */
  shownQuery = '';

  currentPage = 0;
  totalPages = 0;

  readonly signedIn = this.authService.isAuthenticated();

  ngOnInit(): void {
    this.load();
  }

  setTab(tab: Tab): void {
    this.tab = tab;
    this.query = '';
    this.currentPage = 0;
    this.load();
  }

  search(): void {
    this.currentPage = 0;
    this.load();
  }

  clearSearch(): void {
    this.query = '';
    this.search();
  }

  goToPage(page: number): void {
    this.currentPage = page;
    this.load();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  load(): void {
    this.loading = true;
    this.error = null;
    const params = { page: this.currentPage, size: PAGE_SIZE };
    const query = this.query.trim();
    const username = this.authService.getCurrentUser()?.userName;

    // Each tab maps to the endpoint that actually filters; the plain list ignores filter params
    let request: Observable<ItineraryListResponse>;
    if (query) {
      request = this.itineraryService.searchItineraries(query, params);
    } else if (this.tab === 'templates') {
      request = this.itineraryService.getTemplateItineraries(params);
    } else if (this.tab === 'mine' && username) {
      request = this.itineraryService.getUserItineraries(username, params);
    } else {
      request = this.itineraryService.getItineraries(params);
    }

    request.subscribe({
      next: (response) => {
        this.itineraries = response.data ?? [];
        this.totalPages = response.pagination?.totalPages ?? 0;
        this.shownQuery = query;
        this.loading = false;
      },
      error: (err) => {
        logger.error('itineraries.load_failed', err?.status);
        this.error = 'Itineraries could not be loaded.';
        this.loading = false;
      },
    });
  }

  photo(itinerary: Itinerary): string | null {
    return destinationPhoto(itinerary.destinationCity, itinerary.destination, itinerary.title);
  }

  place(itinerary: Itinerary): string {
    const parts = [itinerary.destinationCity, itinerary.destinationCountry].filter(
      (part, i, all) => !!part && all.indexOf(part) === i,
    );
    return parts.join(', ') || itinerary.destination || '';
  }

  /** "4 days"; nothing when the plan has no dates. */
  length(itinerary: Itinerary): string {
    const days = tripDays(itinerary.startDate, itinerary.endDate);
    return days ? `${days} ${days === 1 ? 'day' : 'days'}` : '';
  }

  budget(itinerary: Itinerary): string {
    return itinerary.estimatedBudget ? formatMoney(itinerary.estimatedBudget, itinerary.currency) : '';
  }

  authorName(itinerary: Itinerary): string {
    const author = itinerary.author;
    const full = [author?.firstName, author?.lastName].filter((p) => !!p?.trim()).join(' ');
    return full || author?.userName || '';
  }

  pages(): number[] {
    const start = Math.max(0, this.currentPage - 2);
    const end = Math.min(this.totalPages - 1, this.currentPage + 2);
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  }
}
