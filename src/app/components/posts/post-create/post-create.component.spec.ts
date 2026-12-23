import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AuthService } from '../../../services/auth.service';
import { MediaService, MediaUploadResponse } from '../../../services/media.service';
import { PostCreateComponent } from './post-create.component';

describe('PostCreateComponent photos', () => {
  // Inline so the browser does not ask the test server for it
  const photo = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  let fixture: ComponentFixture<PostCreateComponent>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [PostCreateComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AuthService, useValue: { isAuthenticated$: of(true) } },
      ],
    });
    // The preview is read from the picked file in the background; these tests are about the uploads
    spyOn(TestBed.inject(MediaService), 'createImagePreview').and.resolveTo(photo);
    spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PostCreateComponent);
    fixture.detectChanges();
  });

  /** Chooses a photo in the uploader's file dialog, and the server stores it under this id. */
  async function upload(name: string, id: string): Promise<void> {
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="file"]')!;
    const chosen = new DataTransfer();
    chosen.items.add(new File(['photo'], name, { type: 'image/jpeg' }));
    input.files = chosen.files;
    input.dispatchEvent(new Event('change'));
    // Let the preview resolve, so the upload starts
    await new Promise((resolve) => setTimeout(resolve));
    http.expectOne((request) => request.url.endsWith('/api/media/upload')).flush(stored(id, name));
    fixture.detectChanges();
  }

  /** The server's answer to an upload, as POST /api/media/upload sends it. */
  function stored(id: string, name: string): MediaUploadResponse {
    return {
      success: true,
      message: 'Media uploaded successfully',
      data: {
        id,
        filename: `0b6c2f1e_${name}`,
        originalFilename: name,
        contentType: 'image/jpeg',
        size: 5,
        uploadedBy: 'u1',
        type: 'post',
        uploadedAt: '2026-12-23T10:00:00',
        downloadUrl: photo,
        gridFsId: `gfs-${id}`,
      },
    };
  }

  /** Publishes the story and returns the ids of the files it asks the server to attach. */
  function publish(): string[] {
    fixture.componentInstance.postForm.patchValue({
      title: 'Rainy week in Sylhet',
      content: 'Tea gardens, rain and slow trains.',
    });
    fixture.componentInstance.onSubmit();
    return http.expectOne((request) => request.method === 'POST' && request.url.endsWith('/api/posts')).request.body
      .mediaIds;
  }

  it('attaches the photos of every pick to the post', async () => {
    await upload('tea.jpg', 'm1');
    await upload('train.jpg', 'm2');

    expect(publish()).toEqual(['m1', 'm2']);
  });

  it('leaves out a photo removed before publishing', async () => {
    await upload('tea.jpg', 'm1');
    await upload('train.jpg', 'm2');

    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Remove tea.jpg"]')!
      .click();
    fixture.detectChanges();

    expect(publish()).toEqual(['m2']);
  });

  it('leaves out the photos cleared before publishing', async () => {
    await upload('tea.jpg', 'm1');
    await upload('train.jpg', 'm2');

    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll('button')];
    buttons.find((button) => button.textContent?.trim() === 'Clear All')!.click();
    fixture.detectChanges();

    expect(publish()).toEqual([]);
  });
});
