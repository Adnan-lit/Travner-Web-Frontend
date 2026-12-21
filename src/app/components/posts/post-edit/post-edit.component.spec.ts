import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Post, PostUpdate } from '../../../models/post.model';
import { AuthService } from '../../../services/auth.service';
import { MediaFile, MediaService } from '../../../services/media.service';
import { PostService } from '../../../services/post.service';
import { ToastService } from '../../../services/toast.service';
import { PostEditComponent } from './post-edit.component';

type PostResponse = ReturnType<PostService['getPostById']>;

describe('PostEditComponent', () => {
  const post = {
    id: 'p1',
    title: 'Old title',
    content: 'Same trip',
    author: { id: 'u1', userName: 'alice' },
    mediaUrls: ['/api/media/m1', '/api/media/m2'],
  } as unknown as Post;

  let postService: jasmine.SpyObj<PostService>;
  let mediaService: jasmine.SpyObj<MediaService>;
  let fixture: ComponentFixture<PostEditComponent>;
  let component: PostEditComponent;

  function configure(currentUserId: string, options: { renderTemplate?: boolean } = {}): void {
    postService = jasmine.createSpyObj<PostService>('PostService', [
      'getPostById',
      'getPostMedia',
      'deletePostMedia',
      'updatePost',
    ]);
    mediaService = jasmine.createSpyObj<MediaService>('MediaService', ['uploadMedia']);
    // A copy per test: deleting a photo changes the post the component holds
    const loadedPost = structuredClone(post);
    postService.getPostById.and.returnValue(of({ success: true, data: loadedPost }) as unknown as PostResponse);
    postService.getPostMedia.and.returnValue(of([{ id: 'm1' }, { id: 'm2' }] as MediaFile[]));
    postService.updatePost.and.returnValue(of({ success: true, data: loadedPost }) as unknown as PostResponse);
    postService.deletePostMedia.and.returnValue(of(undefined));

    TestBed.configureTestingModule({
      imports: [PostEditComponent],
      providers: [
        { provide: PostService, useValue: postService },
        { provide: MediaService, useValue: mediaService },
        { provide: AuthService, useValue: { getCurrentUser: () => ({ id: currentUserId, userName: 'alice' }) } },
        { provide: ToastService, useValue: jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']) },
        { provide: Router, useValue: jasmine.createSpyObj<Router>('Router', ['navigate']) },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id: 'p1' }) } } },
      ],
    });
    if (!options.renderTemplate) {
      TestBed.overrideComponent(PostEditComponent, { set: { template: '' } });
    }
  }

  function create(): void {
    fixture = TestBed.createComponent(PostEditComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  describe('saving', () => {
    beforeEach(() => configure('u1'));

    it('keeps existing photos when only the text changes', () => {
      create();

      component.onSubmit({
        data: { title: 'New title', content: 'Same trip' } as PostUpdate,
        files: [],
        uploadedMediaIds: [],
      });

      expect(postService.updatePost).toHaveBeenCalledWith('p1', jasmine.objectContaining({ mediaIds: ['m1', 'm2'] }));
    });

    it("keeps the photos in the post's own order", () => {
      postService.getPostMedia.and.returnValue(of([{ id: 'm2' }, { id: 'm1' }] as MediaFile[]));
      create();

      component.onSubmit({
        data: { title: 'New title', content: 'Same trip' } as PostUpdate,
        files: [],
        uploadedMediaIds: [],
      });

      expect(postService.updatePost).toHaveBeenCalledWith('p1', jasmine.objectContaining({ mediaIds: ['m1', 'm2'] }));
    });

    it('adds new photos after the existing ones, without duplicates', () => {
      mediaService.uploadMedia.and.returnValue(
        of({ success: true, message: '', data: { id: 'm4' } }) as unknown as ReturnType<MediaService['uploadMedia']>,
      );
      create();

      component.onSubmit({
        data: { title: 'New title', content: 'Same trip' } as PostUpdate,
        files: [new File(['x'], 'beach.jpg', { type: 'image/jpeg' })],
        uploadedMediaIds: ['m2', 'm3'],
      });

      expect(postService.updatePost).toHaveBeenCalledWith(
        'p1',
        jasmine.objectContaining({ mediaIds: ['m1', 'm2', 'm3', 'm4'] }),
      );
    });

    it('deletes a photo through the media endpoint and drops it from the form', () => {
      create();

      component.onDeleteMedia('m1');

      expect(postService.deletePostMedia).toHaveBeenCalledWith('m1');
      expect(component.existingMedia.map((media) => media.id)).toEqual(['m2']);
      expect(component.getExistingMedia().map((media) => media.id)).toEqual(['m2']);
    });

    it('does not offer the form when the photos cannot be loaded', () => {
      // Saving replaces the post's photos with the list sent, so a form without them would delete them
      postService.getPostMedia.and.returnValue(throwError(() => new Error('down')));
      create();

      expect(component.loaded).toBe(false);
      expect(component.error).toBeTruthy();
    });
  });

  describe('page', () => {
    it('shows why the post cannot be edited instead of loading forever', () => {
      configure('someone-else', { renderTemplate: true });
      create();

      const page = fixture.nativeElement as HTMLElement;
      expect(page.textContent).toContain('You are not allowed to edit this post.');
      expect(page.querySelector('app-loader')).toBeNull();
    });
  });
});
