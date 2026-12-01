import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ItineraryService } from '../../../services/itinerary.service';
import { AuthService } from '../../../services/auth.service';
import { ToastService } from '../../../services/toast.service';
import { Itinerary, ItineraryItem } from '../../../models/location.model';
import { destinationPhoto } from '../../../shared/destination-photo';
import { formatDay, formatMoney, tripDays } from '../../../shared/format';
import { LoaderComponent } from '../../../shared/loader.component';

interface DayGroup {
  /** "Day 1", or "Stops" when items carry no times */
  label: string;
  date: string;
  items: ItineraryItem[];
}

const CATEGORY_ICONS: Record<string, string> = {
  transport: 'fa-bus',
  transportation: 'fa-bus',
  accommodation: 'fa-bed',
  hotel: 'fa-bed',
  food: 'fa-utensils',
  restaurant: 'fa-utensils',
  activity: 'fa-person-hiking',
  sightseeing: 'fa-binoculars',
  shopping: 'fa-bag-shopping',
};

@Component({
  selector: 'app-itinerary-detail',
  standalone: true,
  imports: [LoaderComponent, RouterLink],
  templateUrl: './itinerary-detail.component.html',
  styleUrls: ['./itinerary-detail.component.css'],
})
export class ItineraryDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private itineraryService = inject(ItineraryService);
  private authService = inject(AuthService);
  private toast = inject(ToastService);

  itinerary: Itinerary | null = null;
  days: DayGroup[] = [];
  loading = true;
  notFound = false;
  error: string | null = null;
  deleting = false;

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.notFound = true;
      this.loading = false;
      return;
    }
    this.loading = true;
    this.error = null;
    this.itineraryService.getItinerary(id).subscribe({
      next: (response) => {
        this.itinerary = response.data ?? null;
        this.days = this.itinerary ? this.groupByDay(this.itinerary) : [];
        this.loading = false;
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        if (err?.status === 404) {
          this.notFound = true;
        } else {
          logger.error('itinerary.load_failed', err?.status);
          this.error = 'This itinerary could not be loaded.';
        }
      },
    });
  }

  get isOwner(): boolean {
    const me = this.authService.getCurrentUser();
    return !!me && !!this.itinerary?.author && me.userName === this.itinerary.author.userName;
  }

  get photo(): string | null {
    const it = this.itinerary;
    return it ? destinationPhoto(it.destinationCity, it.destination, it.title) : null;
  }

  get place(): string {
    const it = this.itinerary;
    if (!it) {
      return '';
    }
    const parts = [it.destinationCity, it.destinationCountry].filter((p, i, all) => !!p && all.indexOf(p) === i);
    return parts.join(', ') || it.destination;
  }

  get dateRange(): string {
    const it = this.itinerary;
    const from = formatDay(it?.startDate);
    const to = formatDay(it?.endDate);
    return from && to && from !== to ? `${from} – ${to}` : from;
  }

  get length(): string {
    const days = tripDays(this.itinerary?.startDate, this.itinerary?.endDate);
    return days ? `${days} ${days === 1 ? 'day' : 'days'}` : '';
  }

  get budget(): string {
    const it = this.itinerary;
    return it?.estimatedBudget ? formatMoney(it.estimatedBudget, it.currency) : '';
  }

  get authorName(): string {
    const a = this.itinerary?.author;
    const full = [a?.firstName, a?.lastName].filter((p) => !!p?.trim()).join(' ');
    return full || a?.userName || '';
  }

  icon(item: ItineraryItem): string {
    return CATEGORY_ICONS[(item.category ?? '').toLowerCase()] ?? 'fa-location-dot';
  }

  time(item: ItineraryItem): string {
    const start = this.clock(item.startTime);
    const end = this.clock(item.endTime);
    return start && end ? `${start} – ${end}` : start;
  }

  cost(item: ItineraryItem): string {
    return item.estimatedCost ? formatMoney(item.estimatedCost, item.currency || this.itinerary?.currency) : '';
  }

  delete(): void {
    if (!this.itinerary || !confirm('Delete this itinerary? This cannot be undone.')) {
      return;
    }
    this.deleting = true;
    this.itineraryService.deleteItinerary(this.itinerary.id).subscribe({
      next: () => {
        this.toast.success('Itinerary deleted', '');
        this.router.navigate(['/itineraries']);
      },
      error: () => {
        this.deleting = false;
        this.toast.error('The itinerary could not be deleted', '');
      },
    });
  }

  private clock(value: string | undefined): string {
    if (!value) {
      return '';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' });
  }

  /** Groups stops by calendar day in time order; stops without a time go in one untimed list. */
  private groupByDay(itinerary: Itinerary): DayGroup[] {
    const items = [...(itinerary.items ?? [])];
    const timed = items.filter((i) => !Number.isNaN(new Date(i.startTime).getTime()));
    if (timed.length !== items.length || items.length === 0) {
      return items.length ? [{ label: 'Stops', date: '', items }] : [];
    }
    timed.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
    const groups = new Map<string, ItineraryItem[]>();
    for (const item of timed) {
      const key = new Date(item.startTime).toDateString();
      groups.set(key, [...(groups.get(key) ?? []), item]);
    }
    return [...groups.entries()].map(([key, dayItems], index) => ({
      label: `Day ${index + 1}`,
      date: new Date(key).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }),
      items: dayItems,
    }));
  }
}
