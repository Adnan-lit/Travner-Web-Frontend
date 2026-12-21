import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { LoaderComponent } from '../../../shared/loader.component';

import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormsModule, ReactiveFormsModule } from '@angular/forms';
import { Observable, forkJoin, map } from 'rxjs';
import { PostService } from '../../../services/post.service';
import { ToastService } from '../../../services/toast.service';
import { Post, PostCreate, PostUpdate } from '../../../models/post.model';
import { AuthService } from '../../../services/auth.service';
import { MediaFile, MediaService } from '../../../services/media.service';
import { isPostOwner } from '../../../utils/ownership.util';
import { PostFormComponent } from '../post-form/post-form.component';

const unique = (ids: string[]): string[] => [...new Set(ids)];

@Component({
  selector: 'app-post-edit',
  standalone: true,
  imports: [LoaderComponent, RouterModule, FormsModule, ReactiveFormsModule, PostFormComponent],
  template: `
    @if (loaded) {
      <div class="post-create-container">
        @if (postId) {
          <a [routerLink]="['/community', postId]" class="back"
            ><i class="fas fa-arrow-left" aria-hidden="true"></i> Back to the story</a
          >
        }
        <header class="post-create-header">
          <h1>Edit your story</h1>
        </header>
        @if (post) {
          <app-post-form
            [mode]="'edit'"
            [initial]="post"
            [saving]="saving"
            [existingMedia]="getExistingMedia()"
            (submitPost)="onSubmit($event)"
            (deleteMedia)="onDeleteMedia($event)"
            (cancelForm)="goBack()"
          />
        }
        <!-- Error Message -->
        @if (error) {
          <div class="error-message">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="15" y1="9" x2="9" y2="15"></line>
              <line x1="9" y1="9" x2="15" y2="15"></line>
            </svg>
            {{ error }}
          </div>
        }
      </div>
    } @else if (error) {
      <div class="post-create-container">
        <div class="error-message" role="alert">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="15" y1="9" x2="9" y2="15"></line>
            <line x1="9" y1="9" x2="15" y2="15"></line>
          </svg>
          {{ error }}
        </div>
      </div>
    } @else {
      <div class="post-create-container">
        <div class="post-create-header">
          <app-loader size="page" label="Loading post" />
        </div>
      </div>
    }
  `,
  styleUrls: ['../post-create/post-create.component.css'],
})
export class PostEditComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private postService = inject(PostService);
  private router = inject(Router);
  private auth = inject(AuthService);
  private toast = inject(ToastService);
  private mediaService = inject(MediaService);

  postId: string | null = null;
  post: Post | null = null;
  loaded = false;
  saving = false;
  error: string | null = null;
  /** The post's photos as the server has them; saving sends their ids, or the post would lose them. */
  existingMedia: MediaFile[] = [];

  ngOnInit(): void {
    this.postId = this.route.snapshot.paramMap.get('id');
    if (!this.postId) {
      this.error = 'Missing post id';
      return;
    }
    this.load();
  }

  private load(): void {
    this.postService.getPostById(this.postId!).subscribe({
      next: (response: any) => {
        const post = response.data;
        let current = this.auth.getCurrentUser?.();

        // Handle potential JSON string
        if (typeof current === 'string') {
          try {
            const parsed = JSON.parse(current);
            current = parsed.data || parsed; // Handle API response format
          } catch (e) {
            logger.error('Failed to parse current user:', e);
            current = null;
          }
        }

        // Create a PostOwner-compatible object from the Post
        const postOwner = {
          authorId: post?.author?.id,
          authorName: post?.author?.userName, // Use username instead of concatenated names
        };

        const ownershipResult = isPostOwner(postOwner, current);

        if (!ownershipResult) {
          logger.warn('post-edit.ownershipCheckFailed');
          this.error = 'You are not allowed to edit this post.';
          return;
        }
        this.post = post || null;
        this.loadMedia();
      },
      error: (err: any) => {
        logger.error('Failed to load post', err);
        this.error = 'Failed to load post';
      },
    });
  }

  /** The server returns photos in upload order; a save sends this list, so keep the order the post shows them in. */
  private inPostOrder(media: MediaFile[]): MediaFile[] {
    const urls = this.post?.mediaUrls ?? [];
    const position = (item: MediaFile): number => {
      const index = urls.findIndex((url) => url.includes(item.id));
      return index < 0 ? urls.length : index;
    };
    return [...media].sort((a, b) => position(a) - position(b));
  }

  /** The form opens only once the photos are known: saving replaces the post's photos with the list sent. */
  private loadMedia(): void {
    this.postService.getPostMedia(this.postId!).subscribe({
      next: (media) => {
        this.existingMedia = this.inPostOrder(media ?? []);
        this.loaded = true;
      },
      error: (err: unknown) => {
        logger.error('Failed to load post media', err);
        this.error = "Couldn't load this post's photos. Reload the page to try again.";
      },
    });
  }

  onSubmit(event: { data: PostCreate | PostUpdate; files: File[]; uploadedMediaIds: string[] }): void {
    if (!this.postId) return;
    const payload = event.data as PostUpdate;
    this.saving = true;

    // The server replaces the post's photos with this list: the ones it has, then the ones added here
    const keptMediaIds = [...this.existingMedia.map((media) => media.id), ...event.uploadedMediaIds];
    const files = event.files || [];

    if (files.length > 0) {
      this.uploadMediaFiles(files).subscribe({
        next: (newMediaIds) => {
          payload.mediaIds = unique([...keptMediaIds, ...newMediaIds]);
          this.updatePost(payload);
        },
        error: (error) => {
          logger.error('Error uploading media:', error);
          this.error = 'Failed to upload media files';
          this.saving = false;
        },
      });
    } else {
      payload.mediaIds = unique(keptMediaIds);
      this.updatePost(payload);
    }
  }

  private uploadMediaFiles(files: File[]): Observable<string[]> {
    const uploadObservables = files.map((file) => this.mediaService.uploadMedia(file, 'post'));

    return forkJoin(uploadObservables).pipe(
      map((responses) => responses.map((response) => response.data.id).filter((id) => id !== undefined)),
    );
  }

  private updatePost(payload: PostUpdate): void {
    this.postService.updatePost(this.postId!, payload).subscribe({
      next: () => {
        this.saving = false;
        // Use the original postId for navigation since updated['id'] might be undefined
        this.router.navigate(['/community', this.postId]);
        this.toast.success('Post updated', 'Your changes have been saved successfully.');
      },
      error: (err: any) => {
        logger.error('Failed to save post', err);
        this.saving = false;
        this.error = 'Failed to save changes';
        this.toast.error('Failed to save changes', '');
      },
    });
  }

  onDeleteMedia(mediaId: string) {
    if (!this.postId) return;
    this.postService.deletePostMedia(mediaId).subscribe({
      next: () => {
        this.existingMedia = this.existingMedia.filter((media) => media.id !== mediaId);
        if (this.post) {
          // Optimistically remove from local list if present
          if (this.post.mediaUrls) {
            this.post.mediaUrls = this.post.mediaUrls.filter((u: string) => !u.includes(mediaId));
          }
        }
        this.toast.success('Media deleted', '');
      },
      error: (err: any) => {
        logger.error('Failed to delete media', err);
        this.toast.error('Failed to delete media', '');
      },
    });
  }

  goBack(): void {
    if (this.postId) {
      this.router.navigate(['/community', this.postId]);
    } else {
      this.router.navigate(['/community']);
    }
  }

  getExistingMedia(): any[] {
    // Convert MediaFile[] to Media[] format for the form component
    return this.existingMedia.map((media) => ({
      id: media.id,
      filename: media.filename,
      originalFilename: media.originalFilename,
      contentType: media.contentType,
      size: media.size,
      uploadedBy: media.uploadedBy,
      type: media.type,
      entityId: media.entityId,
      uploadedAt: media.uploadedAt,
      downloadUrl: media.downloadUrl,
      gridFsId: media.gridFsId,
      url: media.downloadUrl, // Use downloadUrl as url for display
      createdAt: media.uploadedAt, // Use uploadedAt as createdAt for display
    }));
  }
}
