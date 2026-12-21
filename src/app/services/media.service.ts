import { logger } from '../core/logging/logger';
import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { getApiBaseUrl } from '../config/runtime.config';

export interface MediaFile {
  id: string;
  filename: string;
  originalFilename: string;
  /** Null on files stored before October 2025. */
  contentType: string | null;
  size: number;
  uploadedBy: string;
  type: string;
  entityId?: string;
  uploadedAt: string;
  downloadUrl: string;
  gridFsId: string;
}

export interface MediaUploadResponse {
  success: boolean;
  message: string;
  data: MediaFile;
  id?: string; // For backward compatibility
}

export interface MediaListResponse {
  success: boolean;
  message: string;
  data: MediaFile[];
}

@Injectable({
  providedIn: 'root',
})
export class MediaService {
  private http = inject(HttpClient);

  private readonly API_BASE_URL = getApiBaseUrl();

  /**
   * Upload a media file
   */
  uploadMedia(file: File, type: string = 'product', entityId?: string): Observable<MediaUploadResponse> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('type', type);

    if (entityId) {
      formData.append('entityId', entityId);
    }

    const endpoint = `${this.API_BASE_URL}/api/media/upload`;
    return this.http.post<MediaUploadResponse>(endpoint, formData).pipe(
      map((response) => {
        // Add id property for backward compatibility
        if (response.data && !response.id) {
          response.id = response.data.id;
        }
        return response;
      }),
      catchError((error) => {
        logger.error('Error uploading media:', error);
        throw error;
      }),
    );
  }

  /**
   * Upload multiple media files
   */
  uploadMultipleMedia(files: File[], type: string = 'product', entityId?: string): Observable<MediaUploadResponse[]> {
    const uploadObservables = files.map((file) => this.uploadMedia(file, type, entityId));

    // Use forkJoin to upload all files in parallel
    return new Observable((observer) => {
      const uploads = uploadObservables.map((obs) => obs.toPromise());
      Promise.all(uploads)
        .then((results) => {
          observer.next(results as MediaUploadResponse[]);
          observer.complete();
        })
        .catch((error) => {
          observer.error(error);
        });
    });
  }

  /**
   * Get media file by ID
   */
  getMedia(mediaId: string): Observable<MediaFile> {
    const endpoint = `${this.API_BASE_URL}/api/media/${mediaId}`;
    return this.http.get<MediaFile>(endpoint).pipe(
      catchError((error) => {
        logger.error('Error getting media:', error);
        throw error;
      }),
    );
  }

  /**
   * Get media files for a specific entity
   */
  getMediaForEntity(entityId: string, type: string): Observable<MediaFile[]> {
    const endpoint = `${this.API_BASE_URL}/api/media/entity/${entityId}`;
    const params = new HttpParams().set('type', type);

    return this.http.get<MediaListResponse>(endpoint, { params }).pipe(
      map((response) => response.data || []),
      catchError((error) => {
        logger.error('Error getting media for entity:', error);
        throw error;
      }),
    );
  }

  /**
   * Delete media file
   */
  deleteMedia(mediaId: string): Observable<any> {
    const endpoint = `${this.API_BASE_URL}/api/media/${mediaId}`;
    return this.http.delete(endpoint).pipe(
      catchError((error) => {
        logger.error('Error deleting media:', error);
        throw error;
      }),
    );
  }

  /**
   * Get media file URL for display
   */
  getMediaUrl(filename: string): string {
    return `${this.API_BASE_URL}/api/media/files/${filename}`;
  }

  /**
   * Get media file URL by ID
   */
  getMediaUrlById(mediaId: string): string {
    return `${this.API_BASE_URL}/api/media/${mediaId}`;
  }

  /**
   * Validate file before upload
   */
  validateFile(file: File): { valid: boolean; error?: string } {
    // Keep in sync with the backend's FileValidationUtil (P2-04).
    const maxSize = 20 * 1024 * 1024;
    if (file.size > maxSize) {
      return { valid: false, error: 'File size must be less than 20MB' };
    }

    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/bmp',
      'video/mp4',
      'video/quicktime',
      'video/x-msvideo',
      'video/x-ms-wmv',
    ];
    if (!allowedTypes.includes(file.type)) {
      return { valid: false, error: 'Only supported images and videos are allowed' };
    }

    return { valid: true };
  }

  /**
   * Create preview URL for file
   */
  createPreviewUrl(file: File): string {
    return URL.createObjectURL(file);
  }

  /**
   * Revoke preview URL to free memory
   */
  revokePreviewUrl(url: string): void {
    URL.revokeObjectURL(url);
  }

  /**
   * The photos and videos on a post. The server links them by post id, so they are looked up that way;
   * getMediaForEntity finds only uploads tagged with an entity id, which posts made on this site don't have.
   */
  getMediaForPost(postId: string): Observable<MediaFile[]> {
    return this.http.get<MediaListResponse>(`${this.API_BASE_URL}/api/media/posts/${postId}`).pipe(
      map((response) => response.data || []),
      catchError((error) => {
        logger.error('Error getting media for post:', error);
        throw error;
      }),
    );
  }

  /**
   * Get media file URL (backward compatibility alias)
   */
  getMediaFileUrl(filename: string): string {
    return this.getMediaUrl(filename);
  }

  /**
   * Format file size for display
   */
  formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';

    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  /**
   * Create image preview (placeholder for backward compatibility)
   */
  createImagePreview(file: File): Promise<string> {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(file);
    });
  }

  /**
   * Create video thumbnail (placeholder for backward compatibility)
   */
  createVideoThumbnail(file: File): Promise<string> {
    return new Promise((resolve) => {
      const video = document.createElement('video');
      video.src = URL.createObjectURL(file);
      video.onloadedmetadata = () => {
        video.currentTime = 1;
        video.onseeked = () => {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(video, 0, 0);
          resolve(canvas.toDataURL());
          URL.revokeObjectURL(video.src);
        };
      };
    });
  }

  /**
   * Get media blob (placeholder for backward compatibility)
   */
  getMediaBlob(mediaUrl: string): Observable<Blob> {
    return this.http.get(mediaUrl, { responseType: 'blob' });
  }
}
