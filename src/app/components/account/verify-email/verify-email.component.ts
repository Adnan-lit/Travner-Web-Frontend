import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { AuthService } from '../../../services/auth.service';
import { accountErrorMessage } from '../account-errors';

type VerifyState = 'verifying' | 'verified' | 'failed';

@Component({
  selector: 'app-verify-email',
  imports: [RouterModule],
  styleUrls: ['../account-page.css'],
  template: `
    <div class="account-page">
      <div class="card account-card">
        @switch (state) {
          @case ('verifying') {
            <h1>Verifying your email…</h1>
          }
          @case ('verified') {
            <h1>Email verified</h1>
            <div class="message-container">
              <div class="success-message" role="status">Thanks! Your email address is confirmed.</div>
            </div>
            <div class="account-links">
              <a [routerLink]="isSignedIn ? '/dashboard' : '/signin'">
                {{ isSignedIn ? 'Go to your dashboard' : 'Sign in' }}
              </a>
            </div>
          }
          @case ('failed') {
            <h1>We couldn't verify your email</h1>
            <div class="message-container">
              <div class="error-message" role="alert">{{ errorMessage }}</div>
            </div>
            <p class="lead">Sign in and use “Resend email” on your dashboard to get a fresh link.</p>
            <div class="account-links">
              <a [routerLink]="isSignedIn ? '/dashboard' : '/signin'">
                {{ isSignedIn ? 'Go to your dashboard' : 'Sign in' }}
              </a>
            </div>
          }
        }
      </div>
    </div>
  `,
})
export class VerifyEmailComponent implements OnInit {
  private authService = inject(AuthService);
  private route = inject(ActivatedRoute);

  state: VerifyState = 'verifying';
  errorMessage = '';
  isSignedIn = false;

  ngOnInit(): void {
    this.isSignedIn = this.authService.isAuthenticated();
    const token = this.route.snapshot.queryParamMap.get('token');
    if (!token) {
      this.fail('This verification link is incomplete.');
      return;
    }
    this.authService.verifyEmail(token).subscribe({
      next: () => (this.state = 'verified'),
      error: (error) =>
        this.fail(accountErrorMessage(error, 'This verification link is invalid, expired or already used.')),
    });
  }

  private fail(message: string): void {
    this.errorMessage = message;
    this.state = 'failed';
  }
}
