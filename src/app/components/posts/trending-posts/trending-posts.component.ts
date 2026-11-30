import { Component, OnInit, inject, input } from '@angular/core';
import { RouterModule } from '@angular/router';
import { Post } from '../../../models/common.model';
import { PostService } from '../../../services/post.service';

/** "Trending this week" strip, ranked by the backend; hidden when there is nothing to show. */
@Component({
  selector: 'app-trending-posts',
  imports: [RouterModule],
  template: `
    @if (posts.length > 0) {
      <section class="trending" aria-labelledby="trending-title">
        <h2 id="trending-title" class="trending-title">
          <i class="fas fa-fire" aria-hidden="true"></i> Trending this week
        </h2>
        <ol class="trending-list">
          @for (post of posts; track post.id; let i = $index) {
            <li>
              <a [routerLink]="['/community', post.id]" class="trending-item">
                <span class="rank">{{ i + 1 }}</span>
                <span class="item-text">
                  <span class="item-title">{{ post.title }}</span>
                  <span class="item-meta">
                    {{ post.upvotes - post.downvotes }} votes · {{ post.commentCount }} comments
                    @if (post.location) {
                      · {{ post.location }}
                    }
                  </span>
                </span>
              </a>
            </li>
          }
        </ol>
      </section>
    }
  `,
  styles: `
    .trending {
      background: #fff;
      border-radius: 14px;
      box-shadow: 0 2px 10px rgba(15, 23, 42, 0.06);
      padding: 16px 20px;
      margin-bottom: 24px;
    }
    .trending-title {
      font-size: 1rem;
      margin: 0 0 10px;
      color: #1e293b;
    }
    .trending-title i {
      color: #e74c3c;
    }
    .trending-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
      gap: 8px;
    }
    .trending-item {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      padding: 8px;
      border-radius: 10px;
      text-decoration: none;
      color: inherit;
    }
    .trending-item:hover,
    .trending-item:focus-visible {
      background: #fef2f2;
    }
    .rank {
      font-weight: 700;
      color: #e74c3c;
      min-width: 1.2em;
    }
    .item-text {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .item-title {
      font-weight: 600;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .item-meta {
      font-size: 0.8rem;
      color: #64748b;
    }
  `,
})
export class TrendingPostsComponent implements OnInit {
  private postService = inject(PostService);

  readonly limit = input(5);
  posts: Post[] = [];

  ngOnInit(): void {
    this.postService.getTrendingPosts(7, this.limit()).subscribe((posts) => (this.posts = posts));
  }
}
