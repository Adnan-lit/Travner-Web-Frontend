import { logger } from '../../core/logging/logger';
import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { PostService } from '../../services/post.service';
import { AuthService } from '../../services/auth.service';
import { Post, User } from '../../models/common.model';
import { ApiListResponse } from '../../models/api-response.model';
import { Observable, Subject, debounceTime, distinctUntilChanged, map } from 'rxjs';
import { MediaViewerComponent } from './media-viewer/media-viewer.component';
import { TrendingPostsComponent } from './trending-posts/trending-posts.component';
import { MediaService } from '../../services/media.service';
import { LoaderComponent } from '../../shared/loader.component';
import { AvatarComponent } from '../../shared/avatar.component';

interface PostWithExtras extends Post {
  showMenu?: boolean;
  isLiked?: boolean;
  isSaved?: boolean;
  recentComments?: any[];
}

// Change detection stays Default on purpose: menu state, likes/saves and asynchronously
// loaded media are written onto post objects in place, which OnPush would not repaint.
@Component({
  selector: 'app-post-list',
  imports: [
    AvatarComponent,
    LoaderComponent,
    CommonModule,
    RouterModule,
    FormsModule,
    NgOptimizedImage,
    MediaViewerComponent,
    TrendingPostsComponent,
  ],
  templateUrl: './post-list.component.html',
  styleUrls: ['./post-list.component.css'],
})
export class PostListComponent implements OnInit {
  private postService = inject(PostService);
  private authService = inject(AuthService);
  private mediaService = inject(MediaService);

  posts: PostWithExtras[] = [];
  filteredPosts: PostWithExtras[] = [];
  isLoading = true;
  errorMessage = '';
  currentUser: User | null = null;
  currentPage = 0;
  pageSize = 12;
  totalPages = 0;
  hasMorePosts = false;

  // Search and filters
  searchQuery = '';
  activeFilter = 'all';
  selectedLocation = '';
  selectedCategory = '';

  // Search subject for debouncing
  private searchSubject = new Subject<string>();
  private readonly destroyRef = inject(DestroyRef);

  // Media viewer state
  showMediaViewer = false;
  mediaViewerItems: any[] = [];
  mediaViewerIndex = 0;

  ngOnInit(): void {
    this.authService.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      this.currentUser = user;
    });

    // Setup search debouncing
    this.searchSubject
      .pipe(debounceTime(300), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.performSearch();
      });

    this.loadPosts();
  }

  loadPosts(page: number = 0): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.fetchPage(page).subscribe({
      next: (response: ApiListResponse<Post>) => {
        const newPosts = (response.data || []).map((post) => ({
          ...post,
          showMenu: false,
          isLiked: false, // This would be determined by API
          isSaved: false, // This would be determined by API
          recentComments: [], // This would come from API
        }));

        if (page === 0) {
          this.posts = newPosts;
        } else {
          this.posts = [...this.posts, ...newPosts];
        }

        this.currentPage = response.pagination?.page || 0;
        this.totalPages = response.pagination?.totalPages || 0;
        this.hasMorePosts = !response.pagination?.last || false;

        this.applyFilters();
        this.isLoading = false;

        // Load media for posts that have mediaUrls
        this.loadMediaForPosts();
      },
      error: (error: any) => {
        this.errorMessage = 'Failed to load posts. Please try again later.';
        this.isLoading = false;
        logger.error('Error loading posts:', error);
      },
    });
  }

  loadMorePosts(): void {
    if (this.hasMorePosts && !this.isLoading) {
      this.loadPosts(this.currentPage + 1);
    }
  }

  onSearch(): void {
    this.searchSubject.next(this.searchQuery);
  }

  /**
   * Search and the tabs choose what the server returns; location and category
   * refine the loaded page client-side (applyFilters).
   */
  private fetchPage(page: number): Observable<ApiListResponse<Post>> {
    const query = this.searchQuery.trim();
    if (query) {
      return this.postService.searchPosts(query, page, this.pageSize);
    }
    switch (this.activeFilter) {
      case 'following':
        return this.postService.getFollowingFeed(page, this.pageSize);
      case 'popular':
        return this.postService.getPosts(page, this.pageSize, 'upvotes', 'desc');
      case 'trending':
        // Ranked server-side over the last week; a single page.
        return this.postService.getTrendingPosts(7, 20).pipe(
          map((posts) => ({
            success: true,
            data: posts,
            pagination: {
              page: 0,
              size: posts.length,
              totalElements: posts.length,
              totalPages: 1,
              first: true,
              last: true,
            },
          })),
        );
      default:
        return this.postService.getPosts(page, this.pageSize);
    }
  }

  private performSearch(): void {
    this.loadPosts(0);
  }

  setFilter(filter: string): void {
    if (this.activeFilter === filter) {
      return;
    }
    this.activeFilter = filter;
    this.loadPosts(0);
  }

  onLocationFilter(): void {
    this.applyFilters();
  }

  onCategoryFilter(): void {
    this.applyFilters();
  }

  filterByTag(tag: string): void {
    this.searchQuery = tag;
    this.performSearch();
  }

  private applyFilters(): void {
    let filtered = [...this.posts];

    // Apply location filter
    if (this.selectedLocation) {
      filtered = filtered.filter((post) => post.location?.toLowerCase().includes(this.selectedLocation.toLowerCase()));
    }

    // Apply category filter
    if (this.selectedCategory) {
      filtered = filtered.filter((post) =>
        post.tags?.some((tag) => tag.toLowerCase().includes(this.selectedCategory.toLowerCase())),
      );
    }

    this.filteredPosts = filtered;
  }

  clearFilters(): void {
    this.searchQuery = '';
    this.selectedLocation = '';
    this.selectedCategory = '';
    this.activeFilter = 'all';
    this.loadPosts(0);
  }

  hasActiveFilters(): boolean {
    return !!(this.searchQuery || this.selectedLocation || this.selectedCategory);
  }

  formatDate(dateString: string): string {
    const date = new Date(dateString);
    const now = new Date();
    const diffInHours = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60));

    if (diffInHours < 1) {
      return 'Just now';
    } else if (diffInHours < 24) {
      return `${diffInHours}h ago`;
    } else {
      const diffInDays = Math.floor(diffInHours / 24);
      return `${diffInDays}d ago`;
    }
  }

  trackByPostId(_index: number, post: PostWithExtras): string {
    return post.id;
  }

  trackByTag(_index: number, tag: string): string {
    return tag;
  }

  // Media URLs can repeat, so combine position with the URL to keep each key unique.
  trackByMediaUrl(index: number, mediaUrl: string): string {
    return `${index}:${mediaUrl}`;
  }

  trackByComment(index: number, comment: { id?: string }): string | number {
    return comment?.id ?? index;
  }

  // NgOptimizedImage rejects blob:/data: URLs; those keep a plain <img src>.
  canUseNgOptimizedImage(url: string): boolean {
    return !url.startsWith('blob:') && !url.startsWith('data:');
  }

  togglePostMenu(postId: string): void {
    this.posts.forEach((post) => {
      if (post.id === postId) {
        post.showMenu = !post.showMenu;
      } else {
        post.showMenu = false;
      }
    });
  }

  canEditPost(post: Post): boolean {
    return this.currentUser?.id === post.authorId || this.authService.isAdmin();
  }

  /** The heart is an upvote; the server toggles it off when sent again and returns real counts. */
  toggleLike(post: PostWithExtras): void {
    if (!this.currentUser) {
      this.errorMessage = 'Sign in to upvote posts.';
      return;
    }

    this.postService.voteOnPost(post.id, { isUpvote: true }).subscribe({
      next: (response) => {
        const updated = response.data;
        if (updated) {
          post.isLiked = updated.upvotes > post.upvotes;
          post.upvotes = updated.upvotes;
          post.downvotes = updated.downvotes;
        }
      },
      error: (error: any) => {
        logger.error('Error upvoting post:', error);
        this.errorMessage = 'Could not save your vote. Please try again.';
      },
    });
  }

  toggleSave(post: PostWithExtras): void {
    if (!this.currentUser) {
      this.errorMessage = 'Please sign in to save posts.';
      return;
    }

    // This would be implemented with a save service
    post.isSaved = !post.isSaved;
  }

  sharePost(post: Post): void {
    if (navigator.share) {
      navigator.share({
        title: post.title,
        text: post.content,
        url: `${window.location.origin}/community/${post.id}`,
      });
    } else {
      // Fallback to copying to clipboard
      const url = `${window.location.origin}/community/${post.id}`;
      navigator.clipboard.writeText(url).then(() => {
        // Show toast notification
        logger.debug('Link copied to clipboard');
      });
    }
  }

  reportPost(post: Post): void {
    // This would open a report modal
    logger.debug('Report post:', post.id);
  }

  focusComments(post: Post): void {
    // This would focus the comment section or scroll to it
    logger.debug('Focus comments for post:', post.id);
  }

  openMediaViewer(media: any): void {
    // Find the post that contains this media
    const post = this.posts.find((p) => p.mediaUrls?.includes(media.url));
    if (post && post.mediaUrls) {
      const processedUrls = this.processMediaUrls(post);
      this.mediaViewerItems = processedUrls.map((url: string, index: number) => ({
        url: url,
        type: this.getMediaType(url),
        caption: `Image ${index + 1} from ${post.title}`,
      }));
      this.mediaViewerIndex = media.index || 0;
      this.showMediaViewer = true;
    }
  }

  closeMediaViewer(): void {
    this.showMediaViewer = false;
    this.mediaViewerItems = [];
    this.mediaViewerIndex = 0;
  }

  private getMediaType(url: string): string {
    if (url.includes('.mp4') || url.includes('.webm') || url.includes('.mov')) {
      return 'video';
    }
    return 'image';
  }

  handleImageError(event: any, mediaUrl: string): void {
    logger.error('Failed to load image:', mediaUrl);
    // Set a placeholder image using data URL
    event.target.src =
      'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzAwIiBoZWlnaHQ9IjIwMCIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj48cmVjdCB3aWR0aD0iMTAwJSIgaGVpZ2h0PSIxMDAlIiBmaWxsPSIjZjBmMGYwIi8+PHRleHQgeD0iNTAlIiB5PSI1MCUiIGZvbnQtZmFtaWx5PSJBcmlhbCwgc2Fucy1zZXJpZiIgZm9udC1zaXplPSIxNCIgZmlsbD0iIzk5OSIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZHk9Ii4zZW0iPkltYWdlIG5vdCBhdmFpbGFibGU8L3RleHQ+PC9zdmc+';
  }

  /**
   * Process media URLs to ensure they're properly formatted for display
   */
  processMediaUrls(post: PostWithExtras): string[] {
    if (!post.mediaUrls || post.mediaUrls.length === 0) {
      return [];
    }

    logger.debug('Processing media URLs for post:', post.title, 'URLs:', post.mediaUrls);

    const validUrls = post.mediaUrls.filter((url) => url && url !== '/api/media/null' && url !== 'null'); // Filter out invalid URLs

    if (post.mediaUrls.length > 0 && validUrls.length === 0) {
      logger.warn('Post has invalid media URLs:', post.title, 'Original URLs:', post.mediaUrls);
    }

    return validUrls.map((url) => {
      logger.debug('Processing URL:', url);

      // If it's already a full URL, return as is
      if (url.startsWith('http') || url.startsWith('blob:') || url.startsWith('data:')) {
        logger.debug('Full URL detected:', url);
        return url;
      }

      // If it's a relative URL starting with /api/media, return as is
      if (url.startsWith('/api/media')) {
        logger.debug('API URL detected:', url);
        return url;
      }

      // If it's just a media ID, construct the full URL
      if (url.match(/^[a-f0-9]{24}$/)) {
        const fullUrl = this.mediaService.getMediaUrl(url);
        logger.debug('Media ID detected, constructed URL:', fullUrl);
        return fullUrl;
      }

      // If it's a filename, construct the file URL
      const fileUrl = this.mediaService.getMediaFileUrl(url);
      logger.debug('Filename detected, constructed URL:', fileUrl);
      return fileUrl;
    });
  }

  /**
   * Load media data for posts that have mediaUrls
   */
  loadMediaForPosts(): void {
    this.posts.forEach((post) => {
      if (post.mediaUrls && post.mediaUrls.length > 0) {
        // Always try to load media for posts that have mediaUrls
        // The backend will return the correct media data even if the post has invalid URLs
        logger.debug('Loading media for post:', post.title, 'Current mediaUrls:', post.mediaUrls);
        this.loadPostMedia(post);
      }
    });
  }

  /**
   * Load media data for a specific post
   */
  loadPostMedia(post: PostWithExtras): void {
    // Extract post ID from the post object
    const postId = post.id;

    this.postService.getPostMedia(postId).subscribe({
      next: (mediaFiles) => {
        logger.debug('Media loaded for post:', post.title, mediaFiles);

        // Update the post's mediaUrls with the actual media URLs
        if (mediaFiles && mediaFiles.length > 0) {
          post.mediaUrls = mediaFiles.map((media) => media.downloadUrl);
          logger.debug('Updated media URLs for post:', post.title, post.mediaUrls);
        }
      },
      error: (error) => {
        logger.error('Error loading media for post:', post.title, error);
        // Keep the original mediaUrls if loading fails
      },
    });
  }

  get isAuthenticated(): boolean {
    return this.authService.isAuthenticated();
  }
}
