import { logger } from '../../../core/logging/logger';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { PostService } from '../../../services/post.service';
import { UserService, UserStats } from '../../../services/user.service';
import { User } from '../../../models/common.model';
import { Post } from '../../../models/post.model';
import { AvatarComponent } from '../../../shared/avatar.component';
import { ToastService } from '../../../services/toast.service';
import { LoaderComponent } from '../../../shared/loader.component';
import { parseServerDate } from '../../../shared/format';

type Tab = 'stories' | 'followers' | 'following';

const PAGE_SIZE = 10;

/** Another traveller's page: who they are, their trip stories, and follow / message actions. */
@Component({
  selector: 'app-public-profile',
  standalone: true,
  imports: [LoaderComponent, RouterLink, AvatarComponent],
  templateUrl: './public-profile.component.html',
  styleUrl: './public-profile.component.css',
})
export class PublicProfileComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly authService = inject(AuthService);
  private readonly userService = inject(UserService);
  private readonly postService = inject(PostService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  readonly user = signal<User | null>(null);
  readonly stats = signal<UserStats | null>(null);
  readonly following = signal(false);
  readonly followBusy = signal(false);
  readonly loading = signal(true);
  readonly notFound = signal(false);

  readonly tab = signal<Tab>('stories');
  readonly posts = signal<Post[]>([]);
  readonly postsPage = signal(0);
  readonly hasMorePosts = signal(false);
  readonly loadingPosts = signal(false);
  readonly people = signal<User[]>([]);
  readonly loadingPeople = signal(false);

  readonly isSelf = computed(() => {
    const me = this.authService.getCurrentUser();
    const user = this.user();
    return !!me && !!user && (me.id === user.id || me.userName === user.userName);
  });

  readonly displayName = computed(() => {
    const user = this.user();
    const full = [user?.firstName, user?.lastName].filter((part) => !!part?.trim()).join(' ');
    return full || user?.userName || '';
  });

  ngOnInit(): void {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const username = params.get('username');
      if (username) {
        this.load(username);
      }
    });
  }

  private load(username: string): void {
    this.loading.set(true);
    this.notFound.set(false);
    this.tab.set('stories');
    this.userService.getUserByUsername(username).subscribe((user) => {
      if (!user) {
        this.notFound.set(true);
        this.loading.set(false);
        return;
      }
      this.user.set(user);
      forkJoin({
        stats: this.userService.getUserStats(user.id),
        following: this.userService.isFollowing(user.id),
      }).subscribe({
        next: ({ stats, following }) => {
          this.stats.set(stats);
          this.following.set(following);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
      this.loadPosts(0);
    });
  }

  loadPosts(page: number): void {
    const user = this.user();
    if (!user) {
      return;
    }
    this.loadingPosts.set(true);
    this.postService.getUserPosts(user.userName, page, PAGE_SIZE).subscribe({
      next: (response) => {
        const items = response.data ?? [];
        this.posts.set(page === 0 ? items : [...this.posts(), ...items]);
        this.postsPage.set(page);
        this.hasMorePosts.set(response.pagination ? !response.pagination.last : items.length === PAGE_SIZE);
        this.loadingPosts.set(false);
      },
      error: () => this.loadingPosts.set(false),
    });
  }

  showTab(tab: Tab): void {
    this.tab.set(tab);
    const user = this.user();
    if (tab === 'stories' || !user) {
      return;
    }
    this.loadingPeople.set(true);
    this.people.set([]);
    const request =
      tab === 'followers' ? this.userService.getFollowers(user.id) : this.userService.getFollowing(user.id);
    request.subscribe({
      next: (people) => {
        this.people.set(people);
        this.loadingPeople.set(false);
      },
      error: () => this.loadingPeople.set(false),
    });
  }

  toggleFollow(): void {
    const user = this.user();
    if (!user || this.followBusy()) {
      return;
    }
    const wasFollowing = this.following();
    // Optimistic: flip now, roll back if the request fails
    this.following.set(!wasFollowing);
    this.adjustFollowers(wasFollowing ? -1 : 1);
    this.followBusy.set(true);
    const request = wasFollowing ? this.userService.unfollowUser(user.id) : this.userService.followUser(user.id);
    request.subscribe({
      next: () => this.followBusy.set(false),
      error: (err) => {
        logger.error('profile.follow.failed', err?.status);
        this.following.set(wasFollowing);
        this.adjustFollowers(wasFollowing ? 1 : -1);
        this.followBusy.set(false);
        this.toast.error(wasFollowing ? 'Could not unfollow' : 'Could not follow', 'Please try again.');
      },
    });
  }

  message(): void {
    const user = this.user();
    if (user) {
      this.router.navigate(['/chat'], { queryParams: { with: user.id } });
    }
  }

  personName(person: User): string {
    const full = [person.firstName, person.lastName].filter((part) => !!part?.trim()).join(' ');
    return full || person.userName;
  }

  formatDate(value: string): string {
    const date = parseServerDate(value);
    return date ? date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  }

  private adjustFollowers(delta: number): void {
    const stats = this.stats();
    if (stats) {
      this.stats.set({ ...stats, followersCount: Math.max(0, stats.followersCount + delta) });
    }
  }
}
