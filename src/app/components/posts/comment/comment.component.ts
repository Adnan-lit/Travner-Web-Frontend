import { logger } from '../../../core/logging/logger';
import { RouterLink } from '@angular/router';
import { Component, Input, Output, EventEmitter, inject } from '@angular/core';

import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Comment, CommentCreate } from '../../../models/post.model';
import { AuthService } from '../../../services/auth.service';
import { CommentService } from '../../../services/comment.service';

import { AvatarComponent } from '../../../shared/avatar.component';

@Component({
  selector: 'app-comment',
  imports: [ReactiveFormsModule, RouterLink, AvatarComponent],
  templateUrl: './comment.component.html',
  styleUrl: './comment.component.css',
})
export class CommentComponent {
  private formBuilder = inject(FormBuilder);
  private commentService = inject(CommentService);
  private authService = inject(AuthService);

  @Input() comment: Comment | null = null;
  @Input() postId: string = '';
  @Input() isReply: boolean = false;

  get hasReplies(): boolean {
    return !!(this.comment as any)?.replies && (this.comment as any).replies.length > 0;
  }

  get replies(): Comment[] {
    return (this.comment as any)?.replies || [];
  }

  @Output() commentUpdated = new EventEmitter<Comment>();
  @Output() commentDeleted = new EventEmitter<string>();
  @Output() replyAdded = new EventEmitter<Comment>();

  commentForm: FormGroup;
  replyForm: FormGroup;
  isEditing: boolean = false;
  updating: boolean = false;
  showReplyForm: boolean = false;
  submittingReply: boolean = false;

  constructor() {
    this.commentForm = this.formBuilder.group({
      content: ['', [Validators.required, Validators.minLength(3)]],
    });

    this.replyForm = this.formBuilder.group({
      content: ['', [Validators.required, Validators.minLength(3)]],
    });
  }

  // Utility functions
  /** The API sends an author object; older payloads may only have authorName. */
  get authorDisplayName(): string {
    const author = this.comment?.author;
    const full = [author?.firstName, author?.lastName].filter((part) => !!part?.trim()).join(' ');
    return full || author?.userName || this.comment?.authorName || 'Traveller';
  }

  getInitials(name: string): string {
    return name
      .split(' ')
      .map((part) => part.charAt(0))
      .join('')
      .toUpperCase()
      .substring(0, 2);
  }

  formatDate(dateString: string): string {
    if (!dateString) return '';

    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - date.getTime());
    const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      const diffHours = Math.floor(diffTime / (1000 * 60 * 60));
      if (diffHours === 0) {
        const diffMinutes = Math.floor(diffTime / (1000 * 60));
        return diffMinutes === 0 ? 'just now' : `${diffMinutes} minute${diffMinutes === 1 ? '' : 's'} ago`;
      }
      return `${diffHours} hour${diffHours === 1 ? '' : 's'} ago`;
    } else if (diffDays < 7) {
      return `${diffDays} day${diffDays === 1 ? '' : 's'} ago`;
    } else {
      return date.toLocaleDateString();
    }
  }

  // Permission checks
  canModifyComment(): boolean {
    if (!this.comment) return false;

    const currentUser = this.authService.getCurrentUser();
    if (!currentUser) return false;

    // Handle complex ID structure from API
    let currentUserId: string | number | null = null;
    if (currentUser.id != null) {
      if (typeof currentUser.id === 'object' && 'timestamp' in currentUser.id) {
        currentUserId = (currentUser.id as any).timestamp;
      } else {
        currentUserId = currentUser.id;
      }
    }

    return String(currentUserId) === String(this.comment.authorId) || this.authService.isAdmin();
  }

  // Comment actions
  startEditing(): void {
    if (!this.comment) return;

    this.commentForm.patchValue({
      content: this.comment.content,
    });

    this.isEditing = true;
  }

  cancelEdit(): void {
    this.isEditing = false;
  }

  updateComment(): void {
    if (this.commentForm.invalid || !this.comment) return;

    this.updating = true;
    const commentUpdate = {
      content: this.commentForm.value.content,
    };

    this.commentService.updateComment(this.postId, this.comment.id, commentUpdate.content).subscribe({
      next: (response: any) => {
        // Handle the ApiResponse structure
        if (response && response.success && response.data) {
          this.isEditing = false;
          this.updating = false;

          // Update the local comment with new data
          Object.assign(this.comment as Comment, response.data);

          // Emit event to notify parent
          this.commentUpdated.emit(response.data);
        } else {
          this.updating = false;
          logger.error('Failed to update comment');
        }
      },
      error: (error) => {
        logger.error('Error updating comment:', error);
        this.updating = false;
      },
    });
  }

  deleteComment(): void {
    if (!this.comment || !confirm('Are you sure you want to delete this comment?')) return;

    this.commentService.deleteComment(this.postId, this.comment.id).subscribe({
      next: () => {
        // Emit event to notify parent
        this.commentDeleted.emit(this.comment?.id);
      },
      error: (error) => {
        logger.error('Error deleting comment:', error);
      },
    });
  }

  // Voting
  upvoteComment(): void {
    if (!this.comment) return;

    this.commentService.voteComment(this.postId, this.comment.id, true).subscribe({
      next: (response: any) => {
        // Handle the ApiResponse structure
        if (response && response.success && response.data) {
          // Update the local comment with new data
          Object.assign(this.comment as Comment, response.data);

          // Emit event to notify parent
          this.commentUpdated.emit(response.data);
        }
      },
      error: (error) => {
        logger.error('Error upvoting comment:', error);
      },
    });
  }

  downvoteComment(): void {
    if (!this.comment) return;

    this.commentService.voteComment(this.postId, this.comment.id, false).subscribe({
      next: (response: any) => {
        // Handle the ApiResponse structure
        if (response && response.success && response.data) {
          // Update the local comment with new data
          Object.assign(this.comment as Comment, response.data);

          // Emit event to notify parent
          this.commentUpdated.emit(response.data);
        }
      },
      error: (error) => {
        logger.error('Error downvoting comment:', error);
      },
    });
  }

  // Reply handling
  toggleReplyForm(): void {
    this.showReplyForm = !this.showReplyForm;

    if (this.showReplyForm) {
      this.replyForm.reset();
    }
  }

  submitReply(): void {
    if (!this.comment || this.replyForm.invalid) return;

    this.submittingReply = true;
    const replyData: CommentCreate = {
      content: this.replyForm.value.content,
      postId: this.postId,
    };

    this.commentService.createComment(this.postId, replyData).subscribe({
      next: (response: any) => {
        // Handle the ApiResponse structure
        if (response && response.success && response.data) {
          const newReply = response.data;
          this.submittingReply = false;
          this.showReplyForm = false;
          this.replyForm.reset();

          // Initialize replies array if it doesn't exist
          // Initialize replies array if it doesn't exist
          if (!(this.comment as any)!.replies) {
            (this.comment as any)!.replies = [];
          }

          // Add the new reply to the local comment
          (this.comment as any)!.replies!.push(newReply);

          // Emit event to notify parent
          this.replyAdded.emit(newReply);
        } else {
          this.submittingReply = false;
          logger.error('Failed to add reply');
        }
      },
      error: (error) => {
        logger.error('Error posting reply:', error);
        this.submittingReply = false;
      },
    });
  }

  // Event handlers from child comments
  onCommentUpdated(updatedComment: Comment): void {
    // Pass the event up to the parent
    this.commentUpdated.emit(updatedComment);
  }

  onCommentDeleted(commentId: string): void {
    // Remove the deleted comment from the replies
    if ((this.comment as any)?.replies) {
      const index = (this.comment as any).replies.findIndex((reply: any) => reply.id === commentId);
      if (index !== -1) {
        (this.comment as any).replies.splice(index, 1);
      }
    }

    // Pass the event up to the parent
    this.commentDeleted.emit(commentId);
  }
}
