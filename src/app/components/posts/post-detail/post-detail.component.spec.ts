import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { MediaFile } from '../../../services/media.service';
import { PostDetailComponent } from './post-detail.component';

describe('PostDetailComponent photos and videos', () => {
  // Inline so the browser does not ask the test server for them
  const photo = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const otherPhoto = 'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
  const clip = 'data:video/mp4;base64,';

  let fixture: ComponentFixture<PostDetailComponent>;
  let http: HttpTestingController;
  let user: { id: string; userName: string } | null;
  let isAdmin: boolean;

  beforeEach(() => {
    user = null;
    isAdmin = false;
    TestBed.configureTestingModule({
      imports: [PostDetailComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            paramMap: of(convertToParamMap({ id: 'p1' })),
            snapshot: { queryParamMap: convertToParamMap({}) },
          },
        },
        {
          provide: AuthService,
          useFactory: () => ({ isAuthenticated$: of(false), currentUser$: of(user), isAdmin: () => isAdmin }),
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  /** Opens the page of a post with these stored links, as the server sends it. */
  function open(mediaUrls: string[]): void {
    fixture = TestBed.createComponent(PostDetailComponent);
    fixture.detectChanges();
    http
      .expectOne((request) => request.url.endsWith('/api/posts/p1'))
      .flush({
        success: true,
        data: {
          id: 'p1',
          title: 'Two days in Sajek',
          content: 'Clouds below the ridge at sunrise.',
          location: 'Sajek Valley',
          author: { id: 'u1', userName: 'alice', firstName: 'Alice', lastName: 'Rahman' },
          createdAt: '2026-12-01T10:00:00',
          updatedAt: '2026-12-01T10:00:00',
          tags: [],
          upvotes: 0,
          downvotes: 0,
          commentCount: 0,
          mediaUrls,
          published: true,
        },
      });
    http
      .match((request) => request.url.endsWith('/api/posts/p1/comments'))
      .forEach((request) => {
        request.flush({ success: true, data: [] });
      });
  }

  /** Answers the page's request for the post's files, if it made one. */
  function serverLists(files: MediaFile[]): void {
    http
      .match((request) => request.url.endsWith('/api/media/posts/p1'))
      .forEach((request) => {
        request.flush({ success: true, message: 'OK', data: files });
      });
    fixture.detectChanges();
  }

  /** A file as GET /api/media/posts/{postId} describes it. */
  function stored(id: string, contentType: string | null, downloadUrl: string): MediaFile {
    return {
      id,
      filename: `0b6c2f1e_${id}`,
      originalFilename: `${id}.upload`,
      contentType,
      size: 2048,
      uploadedBy: 'u1',
      type: 'post',
      uploadedAt: '2026-12-01T09:58:00',
      downloadUrl,
      gridFsId: `gfs-${id}`,
    };
  }

  /** What the gallery shows, in order: the element used and the address it loads. */
  function shown(): { tag: string; src: string | null }[] {
    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('.media-item > img, .media-item > video');
    return [...items].map((element) => ({
      tag: element.tagName.toLowerCase(),
      src:
        element.tagName === 'VIDEO'
          ? element.querySelector('source')!.getAttribute('src')
          : element.getAttribute('src'),
    }));
  }

  /** The entries of the story menu, or none when the page has no menu. */
  function menuEntries(): string[] {
    fixture.detectChanges();
    const page = fixture.nativeElement as HTMLElement;
    page.querySelector<HTMLButtonElement>('.menu-btn')?.click();
    fixture.detectChanges();
    return Array.from(page.querySelectorAll('.menu-dropdown button'), (button) => button.textContent?.trim() ?? '');
  }

  it('lets the author edit and delete the story', () => {
    user = { id: 'u1', userName: 'alice' };
    open([]);
    expect(menuEntries()).toEqual(['Edit story', 'Delete story']);
  });

  it('lets an administrator delete a story by someone else, but not edit it', () => {
    user = { id: 'u2', userName: 'boss' };
    isAdmin = true;
    open([]);
    expect(menuEntries()).toEqual(['Delete story']);
  });

  it('shows no story menu to other readers', () => {
    user = { id: 'u3', userName: 'carol' };
    open([]);
    expect(menuEntries()).toEqual([]);
  });

  it('shows an uploaded photo as a photo, though its link has no file extension', () => {
    open(['/api/media/m1']);
    serverLists([stored('m1', 'image/jpeg', photo)]);

    expect(shown()).toEqual([{ tag: 'img', src: photo }]);
  });

  it('plays an uploaded video', () => {
    open(['/api/media/m2']);
    serverLists([stored('m2', 'video/mp4', clip)]);

    expect(shown()).toEqual([{ tag: 'video', src: clip }]);
  });

  it("keeps the post's own order, not the order the files were uploaded in", () => {
    open(['/api/media/m1', '/api/media/m2']);
    // The server lists files in upload order
    serverLists([stored('m2', 'image/png', otherPhoto), stored('m1', 'image/jpeg', photo)]);

    expect(shown()).toEqual([
      { tag: 'img', src: photo },
      { tag: 'img', src: otherPhoto },
    ]);
  });

  it("shows the demo posts' photos, which have no files on the server", () => {
    // The seeded demo posts link to photos shipped with the site
    open(['/assets/images/destinations/sylhet.webp']);
    serverLists([]);

    expect(shown()).toEqual([{ tag: 'img', src: '/assets/images/destinations/sylhet.webp' }]);
  });

  it("still shows the post's photos when the server can't list its files", () => {
    open(['/assets/images/destinations/sylhet.webp']);
    http
      .expectOne((request) => request.url.endsWith('/api/media/posts/p1'))
      .flush('Waking up', { status: 503, statusText: 'Service Unavailable' });
    fixture.detectChanges();

    expect(shown()).toEqual([{ tag: 'img', src: '/assets/images/destinations/sylhet.webp' }]);
  });
});
