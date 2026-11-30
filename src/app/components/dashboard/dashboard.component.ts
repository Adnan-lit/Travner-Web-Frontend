import { logger } from '../../core/logging/logger';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { PostService } from '../../services/post.service';
import { UserService } from '../../services/user.service';
import { AvatarComponent } from '../../shared/avatar.component';
import { User, Post } from '../../models/common.model';
import { ApiListResponse } from '../../models/api-response.model';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

interface UserStats {
  posts: number;
  followers: number;
  following: number;
}

@Component({
  selector: 'app-dashboard',
  imports: [RouterModule, AvatarComponent],
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css'],
})
export class DashboardComponent implements OnInit {
  private authService = inject(AuthService);
  private postService = inject(PostService);
  private userService = inject(UserService);

  currentUser: User | null = null;
  isLoading = true;
  recentPosts: Post[] = [];
  userStats: UserStats = {
    posts: 0,
    followers: 0,
    following: 0,
  };

  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.authService.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      this.currentUser = user;
      if (user) {
        this.loadUserData();
      } else {
        this.isLoading = false;
      }
    });
  }

  loadUserData(): void {
    if (!this.currentUser) return;

    // Load recent community posts
    this.postService.getPosts(0, 5).subscribe({
      next: (response: ApiListResponse<Post>) => {
        this.recentPosts = response.data || [];
      },
      error: (error: any) => {
        logger.error('Error loading recent posts:', error);
        this.recentPosts = [];
      },
    });

    this.userService.getUserStats(this.currentUser.id).subscribe({
      next: (stats) => {
        this.userStats = {
          posts: stats.postsCount,
          followers: stats.followersCount,
          following: stats.followingCount,
        };
      },
      error: (error: any) => logger.error('Error loading user stats:', error),
    });

    this.isLoading = false;
  }

  /** Three places to start planning from, with the landing page's photos. */
  readonly places = [
    { slug: 'sylhet', name: 'Sreemangal', note: 'Tea gardens, a weekend by train' },
    { slug: 'coxs-bazar', name: "Cox's Bazar", note: 'Beach, best November to March' },
    { slug: 'sundarbans', name: 'Sundarbans', note: 'Two or three nights by launch' },
  ];

  get displayName(): string {
    const user = this.currentUser;
    const full = `${user?.firstName ?? ''} ${user?.lastName ?? ''}`.trim();
    return full || user?.userName || '';
  }

  authorName(post: Post): string {
    const author = post.author;
    const full = `${author?.firstName ?? ''} ${author?.lastName ?? ''}`.trim();
    return full || author?.userName || 'A traveler';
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

  verificationEmailState: 'idle' | 'sending' | 'sent' | 'failed' = 'idle';

  resendVerification(): void {
    this.verificationEmailState = 'sending';
    this.authService.resendVerification().subscribe({
      next: () => (this.verificationEmailState = 'sent'),
      error: (error: any) => {
        logger.error('Error resending verification email:', error);
        this.verificationEmailState = 'failed';
      },
    });
  }

  isAdmin(): boolean {
    return this.authService.isAdmin();
  }

  logout(): void {
    this.authService.logout();
  }
}
