import { User } from './common.model';
import { ApiResponse, ApiPaginationInfo } from './api-response.model';
import { Media } from './media.model';

// Use Media from media.model for consistency
export type { Media };

// Post models
export interface Post {
  id: string;
  title: string;
  content: string;
  author?: User;
  authorId?: string;
  authorName?: string;
  location?: string;
  tags?: string[];
  media?: Media[];
  mediaUrls?: string[];
  upvotes?: number;
  downvotes?: number;
  commentCount?: number;
  likes?: number;
  comments?: Comment[];
  views?: number;
  isLiked?: boolean;
  createdAt: string;
  updatedAt: string;
  status?: string;
}

export interface PostCreate {
  title: string;
  content: string;
  location?: string;
  tags?: string[];
  published?: boolean;
  mediaIds?: string[];
}

export interface PostUpdate {
  title?: string;
  content?: string;
  location?: string;
  tags?: string[];
  published?: boolean;
  mediaIds?: string[];
}

// Comment models
export interface Comment {
  id: string;
  content: string;
  author?: User;
  authorId?: string;
  authorName?: string;
  postId: string;
  upvotes?: number;
  downvotes?: number;
  isLiked?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CommentCreate {
  content: string;
  postId: string;
}

// API Response types
export type CommentListResponse = ApiResponse<Comment[]> & {
  pagination: ApiPaginationInfo;
};

// Admin post interfaces
export interface AdminPost extends Post {
  status: string;
  reportedCount?: number;
  violationType?: string;
}
