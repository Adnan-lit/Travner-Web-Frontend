import { Component, DestroyRef, OnInit, inject } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { UserService } from '../../../services/user.service';
import { ToastService } from '../../../services/toast.service';
import { UpdateProfileRequest, User } from '../../../models/common.model';
import { AvatarComponent } from '../../../shared/avatar.component';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, AvatarComponent],
  templateUrl: './user-profile.component.html',
  styleUrls: ['./user-profile.component.css'],
})
export class UserProfileComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly userService = inject(UserService);
  private readonly toast = inject(ToastService);
  private readonly formBuilder = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);

  readonly profileForm = this.formBuilder.group({
    firstName: ['', [Validators.maxLength(80)]],
    lastName: ['', [Validators.maxLength(80)]],
    email: ['', [Validators.email]],
    bio: ['', [Validators.maxLength(500)]],
    location: ['', [Validators.maxLength(120)]],
  });

  user: User | null = null;
  saving = false;
  uploading = false;
  errorMessage = '';

  ngOnInit(): void {
    this.user = this.authService.getCurrentUser();
    this.patchForm(this.user);
    // The session only carries the identity; load the full profile so the form shows what is saved
    this.userService
      .getMyProfile()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (profile) => {
          this.user = { ...this.user, ...profile } as User;
          this.patchForm(this.user);
        },
        error: () => {
          this.errorMessage = 'Could not load your profile. Please refresh the page.';
        },
      });
  }

  get displayName(): string {
    const full = [this.user?.firstName, this.user?.lastName].filter((p) => !!p?.trim()).join(' ');
    return full || this.user?.userName || '';
  }

  get bioLength(): number {
    return this.profileForm.controls.bio.value?.length ?? 0;
  }

  onPhotoPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (!file.type.startsWith('image/')) {
      this.toast.error('Choose an image', 'JPEG, PNG, WebP or GIF');
      return;
    }
    if (file.size > MAX_PHOTO_BYTES) {
      this.toast.error('Photo is too large', 'Choose one under 5 MB');
      return;
    }
    this.uploading = true;
    this.userService
      .uploadProfileImage(file)
      .pipe(finalize(() => (this.uploading = false)))
      .subscribe({
        next: ({ imageUrl }) => {
          this.user = { ...this.user!, profileImageUrl: imageUrl };
          this.authService.patchCurrentUser({ profileImageUrl: imageUrl });
          this.toast.success('Photo updated', '');
        },
        error: (err: HttpErrorResponse) => {
          this.toast.error('Photo not saved', (err?.status === 400 && err.error?.message) || 'Please try again.');
        },
      });
  }

  saveProfile(): void {
    this.errorMessage = '';
    if (this.profileForm.invalid) {
      this.profileForm.markAllAsTouched();
      return;
    }
    const values = this.profileForm.getRawValue();
    const payload: UpdateProfileRequest = {
      firstName: values.firstName?.trim() || undefined,
      lastName: values.lastName?.trim() || undefined,
      email: values.email?.trim() || undefined,
      bio: values.bio?.trim() || undefined,
      location: values.location?.trim() || undefined,
    };
    this.saving = true;
    this.authService
      .updateProfile(payload)
      .pipe(finalize(() => (this.saving = false)))
      .subscribe({
        next: (response) => {
          this.user = { ...this.user, ...response.data } as User;
          this.patchForm(this.user);
          this.authService.patchCurrentUser({ firstName: this.user.firstName, lastName: this.user.lastName });
          this.profileForm.markAsPristine();
          this.toast.success('Profile saved', '');
        },
        error: () => {
          this.errorMessage = 'Your profile could not be saved. Please try again.';
        },
      });
  }

  private patchForm(user: User | null): void {
    this.profileForm.patchValue({
      firstName: user?.firstName ?? '',
      lastName: user?.lastName ?? '',
      email: user?.email ?? '',
      bio: user?.bio ?? '',
      location: user?.location ?? '',
    });
  }
}
