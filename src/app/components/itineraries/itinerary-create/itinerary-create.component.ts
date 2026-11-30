import { logger } from '../../../core/logging/logger';
import { Component, inject } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { ItineraryService } from '../../../services/itinerary.service';
import { ItineraryCreate } from '../../../models/location.model';
import { formatMoney, tripDays } from '../../../shared/format';

/** A stop as edited in the form; `day` picks which day of the trip it falls on. */
interface StopDraft {
  day: number;
  title: string;
  description: string;
  location: string;
  startTime: string;
  endTime: string;
  category: string;
  notes: string;
  estimatedCost: number | null;
}

@Component({
  selector: 'app-itinerary-create',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './itinerary-create.component.html',
  styleUrls: ['./itinerary-create.component.css'],
})
export class ItineraryCreateComponent {
  private itineraryService = inject(ItineraryService);
  private router = inject(Router);

  readonly categories = [
    { value: 'transport', label: 'Getting there' },
    { value: 'accommodation', label: 'Stay' },
    { value: 'food', label: 'Food' },
    { value: 'activity', label: 'Activity' },
    { value: 'sightseeing', label: 'Sightseeing' },
    { value: 'shopping', label: 'Shopping' },
  ];

  title = '';
  place = '';
  description = '';
  startDate = '';
  endDate = '';
  budget: number | null = null;
  tags: string[] = [];
  tagInput = '';
  isPublic = true;
  isTemplate = false;
  stops: StopDraft[] = [];

  saving = false;
  error: string | null = null;

  /** Day options for each stop, from the trip dates (at least one day). */
  get dayOptions(): number[] {
    const days = tripDays(this.startDate, this.endDate) ?? 1;
    return Array.from({ length: Math.min(days, 60) }, (_, i) => i + 1);
  }

  get datesInvalid(): boolean {
    return !!this.startDate && !!this.endDate && this.endDate < this.startDate;
  }

  get stopsTotal(): string {
    const sum = this.stops.reduce((total, stop) => total + (Number(stop.estimatedCost) || 0), 0);
    return sum ? formatMoney(sum) : '';
  }

  dayLabel(day: number): string {
    if (!this.startDate) {
      return `Day ${day}`;
    }
    const date = new Date(`${this.startDate}T00:00:00`);
    date.setDate(date.getDate() + day - 1);
    return `Day ${day} · ${date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}`;
  }

  addStop(): void {
    const lastDay = this.stops.at(-1)?.day ?? 1;
    this.stops.push({
      day: lastDay,
      title: '',
      description: '',
      location: '',
      startTime: '',
      endTime: '',
      category: 'activity',
      notes: '',
      estimatedCost: null,
    });
  }

  removeStop(index: number): void {
    this.stops.splice(index, 1);
  }

  addTags(): void {
    const fresh = this.tagInput
      .split(',')
      .map((tag) => tag.trim().replace(/^#/, '').toLowerCase())
      .filter((tag) => tag && !this.tags.includes(tag));
    this.tags.push(...fresh.slice(0, 10 - this.tags.length));
    this.tagInput = '';
  }

  removeTag(index: number): void {
    this.tags.splice(index, 1);
  }

  onSubmit(form: NgForm): void {
    if (form.invalid || this.datesInvalid) {
      form.control.markAllAsTouched();
      this.error = this.datesInvalid ? 'The trip ends before it starts.' : 'Fill in the highlighted fields.';
      return;
    }
    this.saving = true;
    this.error = null;

    const payload: ItineraryCreate = {
      title: this.title.trim(),
      description: this.description.trim(),
      destination: this.place.trim(),
      destinationCity: this.place.trim(),
      destinationCountry: 'Bangladesh',
      startDate: this.startDate ? `${this.startDate}T00:00:00` : '',
      endDate: this.endDate ? `${this.endDate}T23:59:59` : '',
      estimatedBudget: this.budget ?? 0,
      currency: 'BDT',
      tags: this.tags,
      isPublic: this.isPublic,
      isTemplate: this.isTemplate,
      items: this.stops.map((stop) => ({
        title: stop.title.trim(),
        description: stop.description.trim(),
        location: stop.location.trim(),
        category: stop.category,
        notes: stop.notes.trim(),
        estimatedCost: stop.estimatedCost ?? 0,
        currency: 'BDT',
        startTime: this.dateTime(stop.day, stop.startTime),
        endTime: this.dateTime(stop.day, stop.endTime),
      })),
    };

    this.itineraryService.createItinerary(payload).subscribe({
      next: (response) => {
        this.saving = false;
        const id = response.data?.id;
        this.router.navigate(id ? ['/itineraries', id] : ['/itineraries']);
      },
      error: (err: HttpErrorResponse) => {
        this.saving = false;
        logger.error('itinerary.create_failed', err?.status);
        this.error =
          (err?.status === 400 && err.error?.message) || 'The itinerary could not be saved. Please try again.';
      },
    });
  }

  /** The stop's time on its own day of the trip, as a local date-time the API accepts. */
  private dateTime(day: number, time: string): string {
    if (!time || !this.startDate) {
      return '';
    }
    const date = new Date(`${this.startDate}T00:00:00`);
    date.setDate(date.getDate() + day - 1);
    const ymd = [date.getFullYear(), date.getMonth() + 1, date.getDate()]
      .map((n, i) => String(n).padStart(i ? 2 : 4, '0'))
      .join('-');
    return `${ymd}T${time}:00`;
  }
}
