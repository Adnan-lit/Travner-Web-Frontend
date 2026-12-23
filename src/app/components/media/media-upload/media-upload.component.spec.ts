import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaService, MediaUploadResponse } from '../../../services/media.service';
import { MediaUploadComponent } from './media-upload.component';

describe('MediaUploadComponent', () => {
  // Inline so the browser does not ask the test server for it
  const photo = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

  let fixture: ComponentFixture<MediaUploadComponent>;
  let http: HttpTestingController;
  let reported: string[][];

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [MediaUploadComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    // The preview is read from the picked file in the background; these tests are about the uploads
    spyOn(TestBed.inject(MediaService), 'createImagePreview').and.resolveTo(photo);
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MediaUploadComponent);
    fixture.detectChanges();
    reported = [];
    fixture.componentInstance.filesUploaded.subscribe((files) => reported.push(files.map((file) => file.id)));
  });

  /** Chooses these photos in the file dialog and returns their uploads once they have started. */
  async function pick(...names: string[]): Promise<TestRequest[]> {
    const input = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>('input[type="file"]')!;
    const chosen = new DataTransfer();
    names.forEach((name) => chosen.items.add(new File(['photo'], name, { type: 'image/jpeg' })));
    input.files = chosen.files;
    input.dispatchEvent(new Event('change'));
    // Let the previews resolve, so the uploads start
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
    return http.match((request) => request.url.endsWith('/api/media/upload'));
  }

  /** The server's answer to an upload, as POST /api/media/upload sends it. */
  function stored(id: string): MediaUploadResponse {
    return {
      success: true,
      message: 'Media uploaded successfully',
      data: {
        id,
        filename: `0b6c2f1e_${id}.jpg`,
        originalFilename: `${id}.jpg`,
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

  it('reports a pick that starts while an earlier one is still uploading', async () => {
    const [tea] = await pick('tea.jpg');
    const [train] = await pick('train.jpg');

    tea.flush(stored('m1'));
    train.flush(stored('m2'));

    expect(reported).toEqual([['m1'], ['m2']]);
  });

  it('shows the upload in progress until every pick has finished', async () => {
    const [tea] = await pick('tea.jpg');
    const [train] = await pick('train.jpg');
    /** The progress line, or null once the uploader is ready for more files. */
    const progress = () =>
      (fixture.nativeElement as HTMLElement).querySelector('.upload-progress p')?.textContent ?? null;

    train.flush(stored('m2'));
    fixture.detectChanges();
    expect(progress()).toBe('1 of 2 files');

    tea.flush(stored('m1'));
    fixture.detectChanges();
    expect(progress()).toBeNull();
  });

  it('leaves out a photo removed while the rest of its pick was still uploading', async () => {
    const [tea, train] = await pick('tea.jpg', 'train.jpg');

    tea.flush(stored('m1'));
    fixture.detectChanges();
    (fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('button[aria-label="Remove tea.jpg"]')!
      .click();
    train.flush(stored('m2'));

    expect(reported).toEqual([['m2']]);
  });
});
