import { logger } from '../../core/logging/logger';
import { Component, OnInit, DestroyRef, inject } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { PostService } from '../../services/post.service';
import { UserService } from '../../services/user.service';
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
  imports: [CommonModule, RouterModule, NgOptimizedImage],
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
