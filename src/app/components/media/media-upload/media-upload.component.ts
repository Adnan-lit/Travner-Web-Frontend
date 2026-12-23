import { logger } from '../../../core/logging/logger';
import { Component, EventEmitter, Input, Output, OnInit, DestroyRef, inject } from '@angular/core';

import { FormsModule } from '@angular/forms';

import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MediaService, MediaFile } from '../../../services/media.service';

export interface MediaUploadItem {
  file: File;
  preview?: string;
  uploading: boolean;
  uploaded?: boolean;
  error?: string;
  mediaId?: string;
  progress?: number;
}

@Component({
  selector: 'app-media-upload',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './media-upload.component.html',
  styleUrls: ['./media-upload.component.css'],
})
export class MediaUploadComponent implements OnInit {
  private mediaService = inject(MediaService);

  @Input() entityId?: string;
  @Input() entityType: string = 'post';
  @Input() maxFiles: number = 10;
  @Input() maxFileSize: number = 20 * 1024 * 1024; // matches backend FileValidationUtil

  /** The files of one pick that were uploaded, once every file of that pick has finished. */
  @Output() filesUploaded = new EventEmitter<MediaFile[]>();
  /** Ids of uploaded files the user has taken out of the list. */
  @Output() filesRemoved = new EventEmitter<string[]>();
  @Output() uploadProgress = new EventEmitter<number>();
  @Output() uploadComplete = new EventEmitter<void>();
  @Output() uploadError = new EventEmitter<string>();

  uploadedFiles: MediaUploadItem[] = [];
  isDragOver = false;
  isUploading = false;
  overallProgress = 0;
  uploadCount = 0;
  totalFiles = 0;
  /** Uploads started and not yet finished, across all picks. */
  private inFlight = 0;

  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {}

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = true;
  }

  onDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;
  }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.isDragOver = false;

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      this.handleFiles(Array.from(files));
    }
  }

  onFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files && input.files.length > 0) {
      this.handleFiles(Array.from(input.files));
    }
  }

  private async handleFiles(files: File[]): Promise<void> {
    // Validate file count
    if (this.uploadedFiles.length + files.length > this.maxFiles) {
      this.uploadError.emit(`Maximum ${this.maxFiles} files allowed`);
      return;
    }

    // Validate and create previews
    const validFiles: MediaUploadItem[] = [];

    for (const file of files) {
      const validation = this.mediaService.validateFile(file);
      if (!validation.valid) {
        this.uploadError.emit(validation.error || 'Invalid file');
        continue;
      }

      const item: MediaUploadItem = {
        file,
        uploading: false,
        uploaded: false,
        progress: 0,
      };

      // Create preview
      try {
        if (this.isImage(file)) {
          item.preview = await this.mediaService.createImagePreview(file);
        } else if (this.isVideo(file)) {
          item.preview = await this.mediaService.createVideoThumbnail(file);
        }
      } catch {
        logger.warn('media-upload.previewFailed');
      }

      validFiles.push(item);
    }

    this.uploadedFiles.push(...validFiles);
    this.uploadFiles(validFiles);
  }

  private uploadFiles(files: MediaUploadItem[]): void {
    if (this.inFlight === 0) {
      // Nothing else is uploading, so the progress line starts again from zero
      this.totalFiles = 0;
      this.uploadCount = 0;
      this.overallProgress = 0;
    }
    this.inFlight += files.length;
    this.totalFiles += files.length;
    this.isUploading = true;

    // This pick counts its own files: another pick can start before this one has finished
    const uploadedMedia: MediaFile[] = [];
    let settled = 0;
    const settle = (): void => {
      settled++;
      this.inFlight--;
      this.uploadCount++;
      this.isUploading = this.inFlight > 0;
      this.updateOverallProgress();
      if (settled === files.length) {
        // Leave out files the user removed while the rest of this pick was uploading
        const kept = uploadedMedia.filter((media) => this.uploadedFiles.some((item) => item.mediaId === media.id));
        if (kept.length > 0) {
          this.filesUploaded.emit(kept);
        }
        this.uploadComplete.emit();
      }
    };

    files.forEach((item) => {
      item.uploading = true;
      item.progress = 0;

      this.mediaService
        .uploadMedia(item.file, this.entityType, this.entityId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({
          next: (media) => {
            item.uploading = false;
            item.uploaded = true;
            item.mediaId = media.id;
            item.progress = 100;

            // Update preview to server URL for images
            if (this.isImage(item.file) && media.data.downloadUrl) {
              item.preview = media.data.downloadUrl;
            }

            uploadedMedia.push(media.data);
            settle();
          },
          error: () => {
            item.uploading = false;
            item.error = 'Upload failed';
            item.progress = 0;
            settle();
          },
        });
    });
  }

  private updateOverallProgress(): void {
    const totalProgress = this.uploadedFiles.reduce((sum, item) => sum + (item.progress || 0), 0);
    this.overallProgress = Math.round(totalProgress / this.uploadedFiles.length);
    this.uploadProgress.emit(this.overallProgress);
  }

  removeFile(index: number): void {
    const [removed] = this.uploadedFiles.splice(index, 1);
    if (removed?.mediaId) {
      this.filesRemoved.emit([removed.mediaId]);
    }
  }

  clearAll(): void {
    const removedIds = this.uploadedFiles.flatMap((item) => (item.mediaId ? [item.mediaId] : []));
    this.uploadedFiles = [];
    this.overallProgress = 0;
    this.uploadCount = 0;
    this.totalFiles = 0;
    if (removedIds.length > 0) {
      this.filesRemoved.emit(removedIds);
    }
  }

  isImage(file: File): boolean {
    return file.type.startsWith('image/');
  }

  isVideo(file: File): boolean {
    return file.type.startsWith('video/');
  }

  getFileType(file: File): string {
    return file.type.split('/')[1]?.toUpperCase() || 'FILE';
  }

  formatFileSize(bytes: number): string {
    return this.mediaService.formatFileSize(bytes);
  }
}
