import { ApiResponse, ApiPaginationInfo } from './api-response.model';
import { MediaFile } from './common.model';

// Extended Media interface that includes both MediaFile properties and legacy properties
export interface Media extends MediaFile {
  url?: string;
  createdAt?: string;
}

export interface UploadMediaRequest {
  files: File[];
  type: 'image' | 'video';
}

export type MediaListResponse = ApiResponse<Media[]> & {
  pagination: ApiPaginationInfo;
};
