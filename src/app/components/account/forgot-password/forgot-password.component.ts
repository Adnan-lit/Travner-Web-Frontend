import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { accountErrorMessage } from '../account-errors';

@Component({
  selector: 'app-forgot-password',
  imports: [FormsModule, RouterModule],
  styleUrls: ['../account-page.css'],
  template: `
    <div class="account-page">
      <div class="card account-card">
        <h1>Forgot your password?</h1>
        @if (sent) {
          <div class="message-container">
            <div class="success-message" role="status">
              If an account uses {{ submittedEmail }}, we've emailed a link to reset the password. It expires in 30
              minutes.
            </div>
          </div>
        } @else {
          <p class="lead">Enter your account email and we'll send you a link to choose a new password.</p>
          @if (errorMessage) {
            <div class="message-container">
              <div class="error-message" role="alert">{{ errorMessage }}</div>
            </div>
          }
          <form #form="ngForm" (ngSubmit)="form.valid && submit()" novalidate>
            <div class="form-group">
              <label class="form-label" for="email">Email</label>
              <input
                id="email"
                name="email"
                type="email"
                class="form-input"
                autocomplete="email"
                required
                email
                [(ngModel)]="email"
                #emailField="ngModel"
              />
              @if (emailField.invalid && (emailField.touched || form.submitted)) {
                <div class="form-error">Enter a valid email address.</div>
              }
            </div>
            <button type="submit" class="btn btn-primary" [disabled]="submitting">
              {{ submitting ? 'Sending…' : 'Send reset link' }}
            </button>
          </form>
        }
        <div class="account-links"><a routerLink="/signin">Back to sign in</a></div>
      </div>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private authService = inject(AuthService);

  email = '';
  submittedEmail = '';
  submitting = false;
  sent = false;
  errorMessage = '';

  submit(): void {
    this.submitting = true;
    this.errorMessage = '';
    const email = this.email.trim().toLowerCase();
    this.authService.forgotPassword(email).subscribe({
      next: () => {
        this.submittedEmail = email;
        this.sent = true;
        this.submitting = false;
      },
      error: (error) => {
        this.errorMessage = accountErrorMessage(error, 'Enter a valid email address.');
        this.submitting = false;
      },
    });
  }
}
