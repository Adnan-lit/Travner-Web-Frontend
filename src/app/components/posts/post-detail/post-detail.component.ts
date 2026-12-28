import { logger } from '../../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import { LoaderComponent } from '../../../shared/loader.component';

import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule, FormsModule } from '@angular/forms';
import { PostService } from '../../../services/post.service';
import { Post } from '../../../models/post.model';
import { Comment, CommentCreate } from '../../../models/post.model';
import { AuthService } from '../../../services/auth.service';
import { CommentComponent } from '../comment/comment.component';
import { isPostOwner } from '../../../utils/ownership.util';
import { ToastService } from '../../../services/toast.service';
import { AvatarComponent } from '../../../shared/avatar.component';
import { parseServerDate } from '../../../shared/format';
import { MediaKind, inPostOrder, mediaKind } from '../../../shared/post-media';

@Component({
  selector: 'app-post-detail',
  imports: [LoaderComponent, RouterModule, ReactiveFormsModule, FormsModule, CommentComponent, AvatarComponent],
  templateUrl: './post-detail.component.html',
  styleUrl: './post-detail.component.css',
})
export class PostDetailComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private postService = inject(PostService);
  private authService = inject(AuthService);
  private formBuilder = inject(FormBuilder);
  private router = inject(Router);
  private toast = inject(ToastService);

  postId: string | null = null;
  /** Owner's edit/delete menu next to the byline. */
  menuOpen = false;
  post: Post | null = null;
  /** The post's photos and videos, in the post's own order. */
  media: { url: string; kind: MediaKind }[] = [];
  comments: Comment[] = [];

  loading = true;
  error: string | null = null;
  isAuthenticated = false;
  currentUser: any = null;

  // Comment state
  commentForm!: FormGroup;
  commentSubmitted = false;
  commentLoading = false;

  // Reply state

  // Pagination for comments
  currentCommentPage = 0;
  commentPageSize = 10;
  totalCommentPages = 0;
  totalCommentElements = 0;

  ngOnInit(): void {
    // Show feedback when redirected from guard
    const denied = this.route.snapshot.queryParamMap.get('denied');
    if (denied === 'not-owner') {
      this.toast.info('You are not allowed to edit that post.', '');
    }
    // Get post ID from route
    this.route.paramMap.subscribe((params) => {
      const id = params.get('id');
      if (id) {
        this.postId = id;
        this.loadPost();
      } else {
        this.error = 'Post ID not provided';
        this.loading = false;
      }
    });

    // Check authentication status
    this.authService.isAuthenticated$.subscribe((isAuth) => {
      this.isAuthenticated = isAuth;
    });

    // Get current user
    this.authService.currentUser$.subscribe((user) => {
      this.currentUser = user;
    });

    // Initialize forms
    this.initForms();
  }

  initForms(): void {
    // Comment form
    this.commentForm = this.formBuilder.group({
      content: ['', [Validators.required]],
    });
  }

  loadPost(): void {
    if (!this.postId) return;

    this.loading = true;
    this.error = null;

    // Load post details
    this.postService.getPostById(this.postId).subscribe({
      next: (post) => {
        this.post = post.data || null;
        this.loading = false;

        // Load media for the post
        this.loadMedia();

        // Load comments for the post
        this.loadComments();
      },
      error: (error) => {
        logger.error('Error loading post:', error);
        this.error = 'Failed to load post. Please try again.';
        this.loading = false;
      },
    });
  }

  loadMedia(): void {
    const postId = this.postId;
    const links = this.post?.mediaUrls ?? [];
    if (!postId || links.length === 0) return;

    // The post's own links, typed by their file extension
    const fromLinks = () => links.map((url) => ({ url, kind: mediaKind(url) }));

    // Uploads are linked as /api/media/{id}, with no file extension, so ask the server what each file is
    this.postService.getPostMedia(postId).subscribe({
      next: (files) => {
        this.media =
          files.length > 0
            ? inPostOrder(files, links).map((file) => ({
                url: file.downloadUrl,
                kind: mediaKind(file.downloadUrl, file.contentType),
              }))
            : // The demo posts link to photos shipped with the site, which have no files on the server
              fromLinks();
      },
      // The media service has logged it; the post's links are still worth showing
      error: () => (this.media = fromLinks()),
    });
  }

  loadComments(): void {
    if (!this.postId) return;

    this.postService.getComments(this.postId, this.currentCommentPage, this.commentPageSize).subscribe({
      next: (response: any) => {
        this.comments = response?.content || response?.data || [];
        this.totalCommentPages = response?.totalPages || 0;
        this.totalCommentElements = response?.totalElements || 0;
      },
      error: (error) => {
        logger.error('Error loading comments:', error);
        this.comments = [];
        this.totalCommentPages = 0;
        this.totalCommentElements = 0;
      },
    });
  }

  loadCommentPage(page: number): void {
    if (page < 0 || (this.totalCommentPages > 0 && page >= this.totalCommentPages)) {
      return;
    }

    this.currentCommentPage = page;
    this.loadComments();
  }

  getInitials(name: string): string {
    if (!name) return '?';
    return name
      .split(' ')
      .map((part) => part.charAt(0))
      .join('')
      .substring(0, 2)
      .toUpperCase();
  }

  formatDate(dateString: string): string {
    const date = parseServerDate(dateString);
    if (!date) {
      return '';
    }
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  canModifyPost(): boolean {
    if (!this.post || !this.currentUser) return false;

    // Handle potential JSON string for current user
    let user = this.currentUser;
    if (typeof user === 'string') {
      try {
        const parsed = JSON.parse(user);
        user = parsed.data || parsed;
      } catch (e) {
        logger.error('Failed to parse current user in post detail:', e);
        user = null;
      }
    }

    // Create a PostOwner-compatible object from the Post
    const postOwner = {
      authorId: this.post.author?.id,
      authorName: this.post.author?.userName, // Use username instead of concatenated names
    };
    return isPostOwner(postOwner, user);
  }

  /** The server lets administrators delete any story, but only authors edit theirs. */
  canDeletePost(): boolean {
    return this.canModifyPost() || (!!this.post && this.authService.isAdmin());
  }

  onUpvote(): void {
    if (!this.postId || !this.isAuthenticated) return;

    this.postService.upvotePost(this.postId).subscribe({
      next: (updatedPost) => {
        this.post = updatedPost.data || null;
      },
      error: (error) => {
        logger.error('Error upvoting post:', error);
      },
    });
  }

  onDownvote(): void {
    if (!this.postId || !this.isAuthenticated) return;

    this.postService.downvotePost(this.postId).subscribe({
      next: (updatedPost) => {
        this.post = updatedPost.data || null;
      },
      error: (error) => {
        logger.error('Error downvoting post:', error);
      },
    });
  }

  onEdit(): void {
    if (!this.postId) return;
    this.router.navigate(['/community', this.postId, 'edit']);
  }

  onDelete(): void {
    if (!this.postId) return;

    if (confirm('Are you sure you want to delete this post? This action cannot be undone.')) {
      this.postService.deletePost(this.postId).subscribe({
        next: () => {
          // Navigate back to community list after deletion
          this.router.navigate(['/community']);
        },
        error: (error) => {
          logger.error('Error deleting post:', error);
          alert('Failed to delete post.');
        },
      });
    }
  }

  // Comment Functions
  onSubmitComment(): void {
    if (!this.postId || !this.isAuthenticated) return;

    this.commentSubmitted = true;

    if (this.commentForm.invalid) {
      return;
    }

    this.commentLoading = true;

    const commentData: CommentCreate = {
      content: this.commentForm.get('content')?.value,
      postId: this.postId!,
    };

    this.postService.createComment(this.postId, commentData).subscribe({
      next: () => {
        this.commentLoading = false;
        this.commentSubmitted = false;

        // Reset form
        this.commentForm.reset();

        // Refresh comments (go to first page)
        this.currentCommentPage = 0;
        this.loadComments();
      },
      error: (error) => {
        logger.error('Error creating comment:', error);
        this.commentLoading = false;
      },
    });
  }

  get topLevelComments(): Comment[] {
    return this.comments.filter((comment) => !(comment as any).parentId);
  }

  onCommentUpdated(comment: Comment): void {
    // Find and update the comment in our array
    const index = this.comments.findIndex((c) => c.id === comment.id);
    if (index !== -1) {
      this.comments[index] = comment;
    }
  }

  onCommentDeleted(_commentId: string): void {
    // Refresh the comments list
    this.loadComments();
  }
}
