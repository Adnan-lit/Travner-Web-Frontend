import { logger } from '../../../core/logging/logger';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';

import { FormsModule, ReactiveFormsModule, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PostService } from '../../../services/post.service';
import { AuthService } from '../../../services/auth.service';
import { MediaService, MediaFile } from '../../../services/media.service';
import { MediaUploadComponent } from '../../media/media-upload/media-upload.component';

@Component({
  selector: 'app-post-create',
  standalone: true,
  imports: [FormsModule, ReactiveFormsModule, MediaUploadComponent],
  template: `
    <div class="post-create-container">
      <div class="post-create-header">
        <h2>Create New Post</h2>
        <p>Share your travel experiences with the community</p>
      </div>

      <form [formGroup]="postForm" (ngSubmit)="onSubmit()" class="post-form">
        <!-- Title Field -->
        <div class="form-group">
          <label for="title" class="form-label">Title *</label>
          <input
            type="text"
            id="title"
            formControlName="title"
            class="form-input"
            placeholder="Enter a compelling title for your post"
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
          <label for="content" class="form-label">Content *</label>
          <textarea
            id="content"
            formControlName="content"
            class="form-textarea"
            placeholder="Share your travel story, tips, or experiences..."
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
          <label for="location" class="form-label">Location</label>
          <input
            type="text"
            id="location"
            formControlName="location"
            class="form-input"
            placeholder="Where did this happen? (e.g., Paris, France)"
          />
        </div>

        <!-- Tags Field -->
        <div class="form-group">
          <label for="tags" class="form-label">Tags</label>
          <input
            type="text"
            id="tags"
            formControlName="tags"
            class="form-input"
            placeholder="Enter tags separated by commas (e.g., adventure, hiking, nature)"
          />
          <div class="form-hint">Separate multiple tags with commas</div>
        </div>

        <!-- Media Upload Section -->
        <div class="form-group">
          <label class="form-label">Media</label>
          <app-media-upload
            [entityType]="'post'"
            [maxFiles]="10"
            (filesUploaded)="onMediaUploaded($event)"
            (uploadComplete)="onMediaUploadComplete()"
            (uploadError)="onMediaUploadError($event)"
          ></app-media-upload>
        </div>

        <!-- Form Actions -->
        <div class="form-actions">
          <button type="button" class="btn btn-secondary" (click)="onCancel()" [disabled]="isSubmitting">Cancel</button>
          <button type="submit" class="btn btn-primary" [disabled]="postForm.invalid || isSubmitting">
            @if (!isSubmitting) {
              <span>Create Post</span>
            }
            @if (isSubmitting) {
              <span class="loading">
                <svg class="spinner" width="16" height="16" viewBox="0 0 24 24">
                  <circle cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" fill="none" opacity="0.25" />
                  <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" stroke-width="4" fill="none" />
                </svg>
                Creating...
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
    this.uploadedMedia = mediaFiles;
    logger.debug('Media uploaded:', mediaFiles);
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
