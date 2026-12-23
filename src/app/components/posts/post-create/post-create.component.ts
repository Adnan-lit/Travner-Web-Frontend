import { logger } from '../../../core/logging/logger';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { LoaderComponent } from '../../../shared/loader.component';

import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PostService } from '../../../services/post.service';
import { AuthService } from '../../../services/auth.service';
import { MediaService, MediaFile } from '../../../services/media.service';
import { MediaUploadComponent } from '../../media/media-upload/media-upload.component';

@Component({
  selector: 'app-post-create',
  standalone: true,
  imports: [LoaderComponent, FormsModule, ReactiveFormsModule, MediaUploadComponent, RouterLink],
  template: `
    <div class="post-create-container">
      <a routerLink="/community" class="back"><i class="fas fa-arrow-left" aria-hidden="true"></i> Community</a>
      <header class="post-create-header">
        <h1>Share a trip story</h1>
        <p>Tell other travellers what the trip was really like: routes, costs, food and what to skip.</p>
      </header>

      <form [formGroup]="postForm" (ngSubmit)="onSubmit()" class="post-form">
        <!-- Title Field -->
        <div class="form-group">
          <label for="title" class="form-label">Title</label>
          <input
            type="text"
            id="title"
            formControlName="title"
            class="form-input"
            placeholder="Three slow days in the Sundarbans"
            [class.error]="postForm.get('title')?.invalid && postForm.get('title')?.touched"
          />
          @if (postForm.get('title')?.invalid && postForm.get('title')?.touched) {
            <div class="form-error">
              @if (postForm.get('title')?.errors?.['required']) {
                <span>Title is required</span>
              }
              @if (postForm.get('title')?.errors?.['minlength']) {
                <span>Title must be at least 3 characters</span>
              }
              @if (postForm.get('title')?.errors?.['maxlength']) {
                <span>Title must be less than 100 characters</span>
              }
            </div>
          }
        </div>

        <!-- Content Field -->
        <div class="form-group">
          <label for="content" class="form-label">Your story</label>
          <textarea
            id="content"
            formControlName="content"
            class="form-textarea"
            placeholder="How you got there, where you stayed, what it cost and what you would skip next time"
            rows="6"
            [class.error]="postForm.get('content')?.invalid && postForm.get('content')?.touched"
          ></textarea>
          @if (postForm.get('content')?.invalid && postForm.get('content')?.touched) {
            <div class="form-error">
              @if (postForm.get('content')?.errors?.['required']) {
                <span>Content is required</span>
              }
              @if (postForm.get('content')?.errors?.['minlength']) {
                <span>Content must be at least 10 characters</span>
              }
            </div>
          }
        </div>

        <!-- Location Field -->
        <div class="form-group">
          <label for="location" class="form-label">Place <span class="optional">Optional</span></label>
          <input
            type="text"
            id="location"
            formControlName="location"
            class="form-input"
            placeholder="Sreemangal, Sylhet"
          />
        </div>

        <!-- Tags Field -->
        <div class="form-group">
          <label for="tags" class="form-label">Tags <span class="optional">Optional</span></label>
          <input type="text" id="tags" formControlName="tags" class="form-input" placeholder="tea, train, budget" />
          <div class="form-hint">Separate tags with commas</div>
        </div>

        <!-- Media Upload Section -->
        <div class="form-group">
          <label class="form-label">Photos and videos <span class="optional">Optional</span></label>
          <app-media-upload
            [entityType]="'post'"
            [maxFiles]="10"
            (filesUploaded)="onMediaUploaded($event)"
            (filesRemoved)="onMediaRemoved($event)"
            (uploadComplete)="onMediaUploadComplete()"
            (uploadError)="onMediaUploadError($event)"
          ></app-media-upload>
        </div>

        <!-- Form Actions -->
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" (click)="onCancel()" [disabled]="isSubmitting">Cancel</button>
          <button type="submit" class="btn btn-primary" [disabled]="postForm.invalid || isSubmitting">
            @if (!isSubmitting) {
              <span>Publish story</span>
            }
            @if (isSubmitting) {
              <span class="loading">
                <app-loader size="inline" label="Publishing" />
                Publishing…
              </span>
            }
          </button>
        </div>
      </form>

      <!-- Error Message -->
      @if (errorMessage) {
        <div class="error-message">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="15" y1="9" x2="9" y2="15"></line>
            <line x1="9" y1="9" x2="15" y2="15"></line>
          </svg>
          {{ errorMessage }}
        </div>
      }
    </div>
  `,
  styleUrls: ['./post-create.component.css'],
})
export class PostCreateComponent implements OnInit {
  private fb = inject(FormBuilder);
  private postService = inject(PostService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private mediaService = inject(MediaService);

  postForm: FormGroup;
  isSubmitting = false;
  errorMessage = '';
  uploadedMedia: MediaFile[] = [];

  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    this.postForm = this.fb.group({
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(100)]],
      content: ['', [Validators.required, Validators.minLength(10)]],
      location: [''],
      tags: [''],
    });
  }

  ngOnInit(): void {
    // Check if user is authenticated
    this.authService.isAuthenticated$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((isAuthenticated: boolean) => {
        if (!isAuthenticated) {
          this.router.navigate(['/signin']);
        }
      });
  }

  onSubmit(): void {
    if (this.postForm.valid && !this.isSubmitting) {
      this.isSubmitting = true;
      this.errorMessage = '';

      const formValue = this.postForm.value;

      // Process tags
      const tags = formValue.tags
        ? formValue.tags
            .split(',')
            .map((tag: string) => tag.trim())
            .filter((tag: string) => tag.length > 0)
        : [];

      // Use the media IDs from uploadedMedia (MediaUploadComponent handles the upload)
      const mediaIds = this.uploadedMedia.map((media) => media.id);
      this.createPostWithMedia(formValue, tags, mediaIds);
    }
  }

  private createPostWithMedia(formValue: any, tags: string[], mediaIds: string[]): void {
    const postData = {
      title: formValue.title,
      content: formValue.content,
      location: formValue.location || null,
      tags: tags,
      published: true,
      mediaIds: mediaIds,
    };

    this.postService
      .createPost(postData)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (response: any) => {
          if (response.success && response.data) {
            this.onPostCreated();
          } else {
            this.errorMessage = 'Failed to create post. Please try again.';
            this.isSubmitting = false;
          }
        },
        error: (error: any) => {
          logger.error('Error creating post:', error);
          this.errorMessage = 'Failed to create post';
          this.isSubmitting = false;
        },
      });
  }

  private onPostCreated(): void {
    this.isSubmitting = false;
    this.router.navigate(['/posts']);
  }

  onMediaUploaded(mediaFiles: MediaFile[]): void {
    // Each pick of files is reported on its own
    this.uploadedMedia = [...this.uploadedMedia, ...mediaFiles];
    logger.debug('Media uploaded:', mediaFiles);
  }

  onMediaRemoved(mediaIds: string[]): void {
    this.uploadedMedia = this.uploadedMedia.filter((media) => !mediaIds.includes(media.id));
  }

  onMediaUploadComplete(): void {
    logger.debug('Media upload complete');
  }

  onMediaUploadError(error: string): void {
    this.errorMessage = `Media upload error: ${error}`;
  }

  onCancel(): void {
    this.router.navigate(['/posts']);
  }
}
