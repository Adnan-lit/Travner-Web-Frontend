import { Component, inject, OnInit } from '@angular/core';

import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs/operators';
import { AuthService } from '../../../services/auth.service';
import { HttpErrorResponse } from '@angular/common/http';
import { User } from '../../../models/common.model';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './settings.component.html',
  styleUrls: ['./settings.component.css'],
})
export class SettingsComponent implements OnInit {
  private readonly authService = inject(AuthService);

  private readonly formBuilder = inject(FormBuilder);

  readonly passwordForm = this.formBuilder.group({
    currentPassword: ['', Validators.required],
    newPassword: ['', [Validators.required, Validators.minLength(6)]],
    confirmPassword: ['', Validators.required],
  });

  currentUser: User | null = null;
  saving = false;
  errorMessage = '';
  successMessage = '';

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
  }

  get rolesLabel(): string {
    return this.currentUser?.roles?.length ? this.currentUser.roles.join(', ') : 'Not available';
  }

  changePassword(): void {
    this.errorMessage = '';
    this.successMessage = '';

    if (this.passwordForm.invalid) {
      this.errorMessage = 'Please complete all password fields. New passwords need at least 6 characters.';
      this.passwordForm.markAllAsTouched();
      return;
    }

    const values = this.passwordForm.getRawValue();
    if (values.newPassword !== values.confirmPassword) {
      this.errorMessage = 'The new passwords do not match.';
      return;
    }

    const currentPassword = values.currentPassword ?? '';
    const newPassword = values.newPassword ?? '';
    this.saving = true;
    this.authService
      .changePassword(currentPassword, newPassword)
      .pipe(
        finalize(() => {
          this.saving = false;
        }),
      )
      .subscribe({
        next: () => {
          this.passwordForm.reset();
          // The server signs out every session after a password change.
          this.successMessage = 'Password changed. Signing you out so you can sign in with the new password…';
          setTimeout(() => this.authService.logout(), 1500);
        },
        error: (error: unknown) => {
          // Fixed, user-safe messages; raw backend text is never shown.
          this.errorMessage =
            error instanceof HttpErrorResponse && error.status === 400
              ? 'Your current password is incorrect, or the new password is not allowed.'
              : 'Could not change your password. Please try again.';
        },
      });
  }

  signOut(): void {
    this.authService.logout();
  }
}
