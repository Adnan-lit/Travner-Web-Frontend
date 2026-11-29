import { Component, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { accountErrorMessage } from '../account-errors';

@Component({
  selector: 'app-reset-password',
  imports: [FormsModule, RouterModule],
  styleUrls: ['../account-page.css'],
  template: `
    <div class="account-page">
      <div class="card account-card">
        <h1>Choose a new password</h1>
        @if (!token) {
          <div class="message-container">
            <div class="error-message" role="alert">This reset link is incomplete.</div>
          </div>
          <div class="account-links"><a routerLink="/forgot-password">Request a new link</a></div>
        } @else {
          <p class="lead">You'll be signed out on every device and can sign in with the new password.</p>
          @if (errorMessage) {
            <div class="message-container">
              <div class="error-message" role="alert">{{ errorMessage }}</div>
            </div>
          }
          <form #form="ngForm" (ngSubmit)="form.valid && passwordsMatch() && submit()" novalidate>
            <div class="form-group">
              <label class="form-label" for="password">New password</label>
              <input
                id="password"
                name="password"
                type="password"
                class="form-input"
                autocomplete="new-password"
                required
                minlength="6"
                maxlength="128"
                [(ngModel)]="password"
                #passwordField="ngModel"
              />
              @if (passwordField.invalid && (passwordField.touched || form.submitted)) {
                <div class="form-error">Use at least 6 characters.</div>
              }
            </div>
            <div class="form-group">
              <label class="form-label" for="confirm">Confirm new password</label>
              <input
                id="confirm"
                name="confirm"
                type="password"
                class="form-input"
                autocomplete="new-password"
                required
                [(ngModel)]="confirm"
                #confirmField="ngModel"
              />
              @if (!passwordsMatch() && (confirmField.touched || form.submitted)) {
                <div class="form-error">Passwords don't match.</div>
              }
            </div>
            <button type="submit" class="btn btn-primary" [disabled]="submitting">
              {{ submitting ? 'Saving…' : 'Update password' }}
            </button>
          </form>
          <div class="account-links"><a routerLink="/forgot-password">Request a new link</a></div>
        }
      </div>
    </div>
  `,
})
export class ResetPasswordComponent implements OnInit {
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);

  token = '';
  password = '';
  confirm = '';
  submitting = false;
  errorMessage = '';

  ngOnInit(): void {
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
  }

  passwordsMatch(): boolean {
    return this.password === this.confirm;
  }

  submit(): void {
    this.submitting = true;
    this.errorMessage = '';
    this.authService.resetPassword(this.token, this.password).subscribe({
      next: () => {
        this.router.navigate(['/signin'], { queryParams: { reset: 'success' } });
      },
      error: (error) => {
        this.errorMessage = accountErrorMessage(error, 'This reset link is invalid or has expired. Request a new one.');
        this.submitting = false;
      },
    });
  }
}
