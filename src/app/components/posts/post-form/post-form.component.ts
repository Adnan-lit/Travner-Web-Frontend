import { logger } from '../../../core/logging/logger';
import { Component, EventEmitter, Input, Output, OnChanges, SimpleChanges, inject } from '@angular/core';
import { LoaderComponent } from '../../../shared/loader.component';

import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { FormsModule } from '@angular/forms';
import { Post } from '../../../models/post.model';
import { Media } from '../../../models/media.model';
import { PostCreate, PostUpdate } from '../../../models/post.model';
import { MediaUploadComponent } from '../../media/media-upload/media-upload.component';
import { MediaFile } from '../../../services/media.service';

export type PostFormMode = 'create' | 'edit';

@Component({
  selector: 'app-post-form',
  standalone: true,
  imports: [LoaderComponent, ReactiveFormsModule, FormsModule, MediaUploadComponent],
  templateUrl: './post-form.component.html',
  styleUrls: ['../post-create/post-create.component.css'],
})
export class PostFormComponent implements OnChanges {
  private fb = inject(FormBuilder);

  @Input() mode: PostFormMode = 'create';
  @Input() initial: Post | null = null;
  @Input() saving = false;
  @Input() existingMedia: Media[] = [];
  @Input() allowMedia = true;
  @Output() submitPost = new EventEmitter<{
    data: PostCreate | PostUpdate;
    files: File[];
    uploadedMediaIds: string[];
  }>();
  @Output() deleteMedia = new EventEmitter<string>();
  @Output() cancelForm = new EventEmitter<void>();

  form: FormGroup;
  submitted = false;
  tags: string[] = [];
  tagInput = '';
  selectedFiles: File[] = [];
  previews: { file: File; url: string; type: 'image' | 'video' }[] = [];
  uploadedMedia: MediaFile[] = [];

  constructor() {
    this.form = this.fb.group({
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(100)]],
      content: ['', [Validators.required, Validators.minLength(10)]],
      location: [''],
      tags: [''],
    });
  }

  ngOnChanges(changes: SimpleChanges): void {
    // Only a new post fills the form: other inputs (saving, the media list) must not undo the user's typing
    if (changes['initial'] && this.initial) {
      this.form.patchValue({
        title: this.initial.title,
        content: this.initial.content,
        location: this.initial.location,
        tags: this.initial.tags ? this.initial.tags.join(', ') : '',
      });
    }
  }

  focusTagInput(): void {}

  onTagKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      const value = this.tagInput.trim().toLowerCase();
      if (value && !this.tags.includes(value) && this.tags.length < 10 && value.length <= 20) {
        this.tags.push(value);
      }
      this.tagInput = '';
    } else if (event.key === 'Backspace' && !this.tagInput) {
      this.tags.pop();
    }
  }

  removeTag(index: number): void {
    this.tags.splice(index, 1);
  }

  onSubmit(): void {
    this.submitted = true;
    if (this.form.invalid) return;

    // Parse tags from comma-separated string
    const tags = this.form.value.tags
      ? this.form.value.tags
          .split(',')
          .map((tag: string) => tag.trim())
          .filter((tag: string) => tag)
      : [];

    const base = {
      title: this.form.value.title,
      content: this.form.value.content,
      location: this.form.value.location,
      tags: tags,
      mediaIds: this.uploadedMedia.map((media) => media.id), // Include uploaded media IDs
      published: true,
    };

    // Emit both selected files (for manual upload) and uploaded media IDs
    this.submitPost.emit({
      data: base as PostCreate | PostUpdate,
      files: this.selectedFiles,
      uploadedMediaIds: this.uploadedMedia.map((media) => media.id),
    });
  }

  onFileInput(e: Event): void {
    const input = e.target as HTMLInputElement;
    if (!input.files) return;
    this.addFiles(Array.from(input.files));
    input.value = '';
  }
  onDragOver(e: DragEvent): void {
    e.preventDefault();
  }
  onFileDrop(e: DragEvent): void {
    e.preventDefault();
    if (e.dataTransfer?.files) {
      this.addFiles(Array.from(e.dataTransfer.files));
    }
  }
  private addFiles(files: File[]): void {
    for (const file of files) {
      if (!/^image\//.test(file.type) && !/^video\//.test(file.type)) continue;
      this.selectedFiles.push(file);
      const url = URL.createObjectURL(file);
      this.previews.push({ file, url, type: file.type.startsWith('image') ? 'image' : 'video' });
    }
  }
  removeNewFile(i: number): void {
    const p = this.previews[i];
    if (p) URL.revokeObjectURL(p.url);
    this.previews.splice(i, 1);
    this.selectedFiles.splice(i, 1);
  }

  // Media upload methods
  onMediaUploaded(mediaFiles: MediaFile[]): void {
    this.uploadedMedia = [...this.uploadedMedia, ...mediaFiles];
  }

  onMediaRemoved(mediaIds: string[]): void {
    this.uploadedMedia = this.uploadedMedia.filter((media) => !mediaIds.includes(media.id));
  }

  onMediaUploadComplete(): void {
    // Media upload completed
  }

  onMediaUploadError(error: string): void {
    logger.error('Media upload error:', error);
  }
}
