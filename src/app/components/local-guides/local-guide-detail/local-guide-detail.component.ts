import { Component, OnInit, inject } from '@angular/core';

import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { LocalGuide } from '../../../models/location.model';
import { LocalGuideService } from '../../../services/local-guide.service';
import { AuthService } from '../../../services/auth.service';
import { LoaderComponent } from '../../../shared/loader.component';

const LOAD_ERROR = 'Could not load this local guide. Please try again.';

@Component({
  selector: 'app-local-guide-detail',
  standalone: true,
  imports: [LoaderComponent, RouterLink],
  templateUrl: './local-guide-detail.component.html',
  styleUrls: ['./local-guide-detail.component.css'],
})
export class LocalGuideDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly localGuideService = inject(LocalGuideService);
  private readonly authService = inject(AuthService);

  guide: LocalGuide | null = null;
  loading = false;
  notFound = false;
  errorMessage: string | null = null;

  ngOnInit(): void {
    this.loadGuide();
  }

  loadGuide(): void {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) {
      this.guide = null;
      this.notFound = true;
      return;
    }

    this.guide = null;
    this.loading = true;
    this.notFound = false;
    this.errorMessage = null;

    this.localGuideService
      .getLocalGuide(id)
      .pipe(
        finalize(() => {
          this.loading = false;
        }),
      )
      .subscribe({
        next: (response) => {
          if (!response.data) {
            this.notFound = true;
            return;
          }
          this.guide = response.data;
        },
        error: (error: unknown) => {
          const status = (error as { status?: number } | null)?.status;
          if (status === 404) {
            this.notFound = true;
          } else {
            this.errorMessage = LOAD_ERROR;
          }
        },
      });
  }

  /** Signed-in visitors can message the guide, but not themselves. */
  get canMessage(): boolean {
    const me = this.authService.getCurrentUser();
    const guideUserId = this.guide?.user?.id;
    return !!me && !!guideUserId && me.id !== guideUserId;
  }

  get displayName(): string {
    const author = this.guide?.user;
    if (!author) {
      return 'Unknown guide';
    }

    const fullName = [author.firstName, author.lastName].filter(Boolean).join(' ').trim();

    return fullName || author.userName || 'Unknown guide';
  }
}
