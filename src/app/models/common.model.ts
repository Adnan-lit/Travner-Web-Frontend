// Type-safe interfaces for better type checking based on Travner API documentation

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  error?: string;
}

export interface User {
  id: string;
  userName: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  /** From the auth response; undefined when unknown. */
  emailVerified?: boolean;
  roles?: string[];
  bio?: string | null;
  profileImageUrl?: string | null;
  location?: string | null;
  createdAt?: string;
  lastLoginAt?: string;
  active?: boolean;
  isOnline?: boolean;
}

export interface AdminUser extends User {
  isActive: boolean;
  lastLoginAt?: string;
  lastLogin?: string; // Alternative property name
  profilePictureUrl?: string;
  role?: string; // For admin display
  roles?: string[]; // Array of roles
  status?: 'ACTIVE' | 'INACTIVE' | 'BANNED' | 'PENDING'; // User status
}

export interface SignupRequest {
  userName: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  bio?: string;
  location?: string;
}

export interface UpdateProfileRequest {
  firstName?: string;
  lastName?: string;
  email?: string;
  bio?: string;
  location?: string;
  profileImageUrl?: string;
}

export interface Post {
  id: string;
  title: string;
  content: string;
  location?: string;
  tags?: string[];
  authorId: string;
  authorUsername: string;
  published: boolean;
  upvotes: number;
  downvotes: number;
  commentCount: number;
  likes?: number;
  shares?: number;
  comments?: Comment[];
  views?: number;
  createdAt: string;
  updatedAt: string;
  author?: User;
  media?: MediaFile[];
  mediaUrls?: string[];
  status?: string;
}

export interface CreatePostRequest {
  title: string;
  content: string;
  location?: string;
  tags?: string[];
  published: boolean;
  mediaIds?: string[];
}

export interface UpdatePostRequest {
  title?: string;
  content?: string;
  location?: string;
  tags?: string[];
  published?: boolean;
  mediaIds?: string[];
}

export interface VoteRequest {
  isUpvote: boolean;
}

export interface Comment {
  id: string;
  postId: string;
  content: string;
  authorId: string;
  authorUsername: string;
  parentCommentId?: string;
  upvotes: number;
  downvotes: number;
  createdAt: string;
  updatedAt: string;
}

export interface CreateCommentRequest {
  content: string;
  parentCommentId?: string;
}

export interface SystemStats {
  totalUsers: number;
  activeUsers: number;
  adminUsers: number;
  newUsersToday: number;
  newUsersThisWeek: number;
  totalPosts: number;
  totalProducts: number;
}

// Public API interfaces
export interface HealthCheckResponse {
  status: string;
  timestamp: string;
}

// Chat interfaces
export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderUsername: string;
  content: string;
  kind: 'TEXT' | 'IMAGE' | 'FILE';
  attachments?: any[];
  replyTo?: string;
  createdAt: string;
  readBy: Array<{
    userId: string;
    readAt: string;
  }>;
}

export interface Conversation {
  id: string;
  type: 'DIRECT' | 'GROUP';
  title?: string;
  participants: Array<{
    id: string;
    username: string;
    firstName?: string;
    lastName?: string;
    profileImageUrl?: string;
    isOnline?: boolean;
  }>;
  lastMessage?: string;
  lastMessageAt?: string;
  unreadCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Message {
  id: string;
  conversationId: string;
  senderId: string;
  senderUsername: string;
  content: string;
  kind: 'TEXT' | 'IMAGE' | 'FILE';
  attachments?: any[];
  replyTo?: string;
  createdAt: string;
  readBy: Array<{
    userId: string;
    readAt: string;
  }>;
  isEdited?: boolean;
  status?: 'sent' | 'delivered' | 'read';
}

// Media interfaces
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

export interface UploadMediaRequest {
  files: File[];
  type: 'image' | 'video';
}

// Admin interfaces
export interface AdminPost {
  id: string;
  title: string;
  content: string;
  location?: string;
  tags?: string[];
  authorId: string;
  authorUsername: string;
  published: boolean;
  upvotes: number;
  downvotes: number;
  commentCount: number;
  createdAt: string;
  updatedAt: string;
  status: string;
}

export interface AdminProduct {
  id: string;
  name: string;
  description: string;
  price: number;
  category: string;
  stockQuantity: number;
  location: string;
  tags: string[];
  images: string[];
  sellerId: string;
  sellerUsername: string;
  isAvailable: boolean;
  status: string;
  createdAt: string;
  updatedAt: string;
}
