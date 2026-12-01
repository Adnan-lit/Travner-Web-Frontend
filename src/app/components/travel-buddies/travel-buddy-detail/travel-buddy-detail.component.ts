import { Component, OnInit, inject } from '@angular/core';

import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TravelBuddyService } from '../../../services/travel-buddy.service';
import { AuthService } from '../../../services/auth.service';
import { TravelBuddy } from '../../../models/location.model';
import { LoaderComponent } from '../../../shared/loader.component';

@Component({
  selector: 'app-travel-buddy-detail',
  standalone: true,
  imports: [LoaderComponent, RouterLink],
  templateUrl: './travel-buddy-detail.component.html',
  styleUrls: ['./travel-buddy-detail.component.css'],
})
export class TravelBuddyDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly travelBuddyService = inject(TravelBuddyService);
  private readonly authService = inject(AuthService);

  private readonly loadErrorMessage = 'Unable to load this travel buddy request. Please try again.';

  readonly statusLabels: Record<TravelBuddy['status'], string> = {
    ACTIVE: 'Looking for buddies',
    MATCHED: 'Matched',
    EXPIRED: 'Expired',
    CANCELLED: 'Cancelled',
  };

  travelBuddy: TravelBuddy | null = null;
  loading = true;
  error: string | null = null;
  notFound = false;

  ngOnInit(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.loading = false;
      this.notFound = true;
      return;
    }
    this.load(id);
  }

  /** Signed-in visitors can message the poster, but not themselves. */
  get canMessage(): boolean {
    const me = this.authService.getCurrentUser();
    const requesterId = this.travelBuddy?.requester?.id;
    return !!me && !!requesterId && me.id !== requesterId;
  }

  get requesterFirstName(): string {
    return this.travelBuddy?.requester?.firstName?.trim() || this.requesterName;
  }

  get requesterName(): string {
    const author = this.travelBuddy?.requester;
    const fullName = [author?.firstName, author?.lastName].filter((part) => !!part?.trim()).join(' ');
    return fullName || author?.userName || 'Traveller';
  }

  formatDate(value?: string): string {
    if (!value) {
      return '—';
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : date.toLocaleDateString();
  }

  retry(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (id) {
      this.load(id);
    }
  }

  private load(id: string): void {
    this.loading = true;
    this.error = null;
    this.notFound = false;
    this.travelBuddy = null;

    this.travelBuddyService.getTravelBuddy(id).subscribe({
      next: (response) => {
        this.loading = false;
        if (response?.data) {
          this.travelBuddy = response.data;
        } else {
          this.notFound = true;
        }
      },
      error: (err: HttpErrorResponse) => {
        this.loading = false;
        if (err?.status === 404) {
          this.notFound = true;
          return;
        }
        this.error = this.loadErrorMessage;
      },
    });
  }
}
