import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Media } from '../../../models/media.model';
import { Post } from '../../../models/post.model';
import { MediaService, MediaUploadResponse } from '../../../services/media.service';
import { PostFormComponent } from './post-form.component';

describe('PostFormComponent', () => {
  it('keeps what the user typed when another input changes', () => {
    TestBed.configureTestingModule({ imports: [PostFormComponent] });
    TestBed.overrideComponent(PostFormComponent, { set: { template: '' } });
    const fixture = TestBed.createComponent(PostFormComponent);
    fixture.componentRef.setInput('mode', 'edit');
    fixture.componentRef.setInput('initial', { id: 'p1', title: 'Old title', content: 'Old story' } as Post);
    fixture.detectChanges();

    fixture.componentInstance.form.patchValue({ title: 'New title' });
    // The editor passes a fresh media list on every change detection
    fixture.componentRef.setInput('existingMedia', []);
    fixture.componentRef.setInput('saving', true);
    fixture.detectChanges();

    expect(fixture.componentInstance.form.value.title).toBe('New title');
  });

  describe('edit page', () => {
    // Inline so the browser does not ask the test server for them
    const photo = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const clip = 'data:video/mp4;base64,';
    let fixture: ComponentFixture<PostFormComponent>;
    let page: HTMLElement;

    beforeEach(() => {
      TestBed.configureTestingModule({
        imports: [PostFormComponent],
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      fixture = TestBed.createComponent(PostFormComponent);
      fixture.componentRef.setInput('mode', 'edit');
      fixture.componentRef.setInput('initial', {
        id: 'p1',
        title: 'Rainy week in Sylhet',
        content: 'Tea gardens, rain and slow trains.',
      } as Post);
      fixture.componentRef.setInput('existingMedia', [
        { id: 'm1', originalFilename: 'tea.jpg', contentType: 'image/jpeg', type: 'post', url: photo },
        { id: 'm2', originalFilename: 'train.mp4', contentType: 'video/mp4', type: 'post', url: clip },
      ] as Media[]);
      fixture.detectChanges();
      page = fixture.nativeElement as HTMLElement;
    });

    it('opens with the story in its fields, ready to save', () => {
      expect(page.querySelector<HTMLInputElement>('#title')?.value).toBe('Rainy week in Sylhet');
      expect(page.querySelector<HTMLTextAreaElement>('#content')?.value).toBe('Tea gardens, rain and slow trains.');
      const save = [...page.querySelectorAll('button')].find((button) => button.textContent?.trim() === 'Save changes');
      expect(save?.disabled).toBe(false);
    });

    it('shows the photos and videos the post already has', () => {
      expect(page.querySelector('.existing-media-item img')?.getAttribute('src')).toBe(photo);
      expect(page.querySelector('.existing-media-item video source')?.getAttribute('src')).toBe(clip);
    });

    it('shows photos stored before the server recorded their content type', () => {
      fixture.componentRef.setInput('existingMedia', [
        { id: 'm1', originalFilename: 'tea.jpg', contentType: null, type: 'post', url: photo },
      ] as Media[]);
      fixture.detectChanges();

      expect(page.querySelector('.existing-media-item img')?.getAttribute('src')).toBe(photo);
    });

    it('asks to delete the photo whose remove button is pressed', () => {
      const deleted: string[] = [];
      fixture.componentInstance.deleteMedia.subscribe((id) => deleted.push(id));

      page.querySelector<HTMLButtonElement>('button[aria-label="Remove tea.jpg"]')?.click();

      expect(deleted).toEqual(['m1']);
    });

    it('leaves out a new photo removed before saving', async () => {
      // The preview is read from the picked file in the background; this test is about the upload
      spyOn(TestBed.inject(MediaService), 'createImagePreview').and.resolveTo(photo);
      const input = page.querySelector<HTMLInputElement>('app-media-upload input[type="file"]')!;
      const chosen = new DataTransfer();
      chosen.items.add(new File(['photo'], 'ferry.jpg', { type: 'image/jpeg' }));
      input.files = chosen.files;
      input.dispatchEvent(new Event('change'));
      // Let the preview resolve, so the upload starts
      await new Promise((resolve) => setTimeout(resolve));
      TestBed.inject(HttpTestingController)
        .expectOne((request) => request.url.endsWith('/api/media/upload'))
        .flush({
          success: true,
          message: 'Media uploaded successfully',
          data: {
            id: 'm3',
            filename: '0b6c2f1e_ferry.jpg',
            originalFilename: 'ferry.jpg',
            contentType: 'image/jpeg',
            size: 5,
            uploadedBy: 'u1',
            type: 'post',
            uploadedAt: '2026-12-23T10:00:00',
            downloadUrl: photo,
            gridFsId: 'gfs-m3',
          },
        } satisfies MediaUploadResponse);
      fixture.detectChanges();

      page.querySelector<HTMLButtonElement>('button[aria-label="Remove ferry.jpg"]')!.click();
      const added: string[][] = [];
      fixture.componentInstance.submitPost.subscribe((event) => added.push(event.uploadedMediaIds));
      fixture.componentInstance.onSubmit();

      expect(added).toEqual([[]]);
    });
  });
});
