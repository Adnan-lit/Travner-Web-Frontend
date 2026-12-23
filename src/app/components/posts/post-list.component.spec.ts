import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Post } from '../../models/common.model';
import { PostListComponent } from './post-list.component';

describe('PostListComponent photos', () => {
  /** The links the feed shows for a post with these stored links, once the server has listed its photos. */
  function shownPhotos(storedLinks: (string | null)[]): string[] {
    TestBed.configureTestingModule({
      imports: [PostListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.overrideComponent(PostListComponent, { set: { template: '' } });
    const component = TestBed.createComponent(PostListComponent).componentInstance;
    const post = { id: 'p1', title: 'Sajek', mediaUrls: storedLinks } as Post;

    component.loadPostMedia(post);
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.endsWith('/api/media/posts/p1'))
      .flush({
        success: true,
        // The server lists photos in upload order
        data: [
          { id: 'm2', downloadUrl: 'https://cdn.test/m2.jpg' },
          { id: 'm1', downloadUrl: 'https://cdn.test/m1.jpg' },
        ],
      });

    return component.processMediaUrls(post);
  }

  it("keeps the post's own photo order, so its cover stays the same", () => {
    expect(shownPhotos(['/api/media/m1', '/api/media/m2'])).toEqual([
      'https://cdn.test/m1.jpg',
      'https://cdn.test/m2.jpg',
    ]);
  });

  it('shows the photos of an older post whose stored links are broken', () => {
    expect(shownPhotos(['/api/media/null', null])).toEqual(['https://cdn.test/m2.jpg', 'https://cdn.test/m1.jpg']);
  });
});

describe('PostListComponent photo viewer', () => {
  it('plays an uploaded video, though its link has no file extension', () => {
    TestBed.configureTestingModule({
      imports: [PostListComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
    });
    TestBed.overrideComponent(PostListComponent, { set: { template: '' } });
    const component = TestBed.createComponent(PostListComponent).componentInstance;
    const post = { id: 'p1', title: 'Sajek', mediaUrls: ['/api/media/m1', '/api/media/m2'] } as Post;
    component.posts = [post];

    component.loadPostMedia(post);
    TestBed.inject(HttpTestingController)
      .expectOne((request) => request.url.endsWith('/api/media/posts/p1'))
      .flush({
        success: true,
        // Files kept in the database are served from /api/media/{id}
        data: [
          { id: 'm1', contentType: 'image/jpeg', downloadUrl: '/api/media/m1' },
          { id: 'm2', contentType: 'video/mp4', downloadUrl: '/api/media/m2' },
        ],
      });
    component.openMediaViewer({ url: '/api/media/m1', index: 0 });

    expect(component.mediaViewerItems.map((item) => item.type)).toEqual(['image', 'video']);
  });
});
