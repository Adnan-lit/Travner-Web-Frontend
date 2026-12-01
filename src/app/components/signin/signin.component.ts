import { Component, OnInit, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { LoaderComponent } from '../../shared/loader.component';

/** Fixed notices for known query keys; free text from the URL is never displayed. */
const NOTICES: Record<string, string> = {
  registered: 'Your account is ready. We sent a link to confirm your email address.',
  reset: 'Your password was updated. Sign in with the new password.',
};

@Component({
  selector: 'app-signin',
  imports: [LoaderComponent, ReactiveFormsModule, RouterModule],
  templateUrl: './signin.component.html',
  styleUrls: ['../../shared/auth-layout.css'],
})
export class SigninComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private authService = inject(AuthService);

  signinForm!: FormGroup;
  isLoading = false;
  showPassword = false;
  errorMessage = '';
  successMessage = '';
  /** Only same-site paths are honoured, so a link can't redirect off Travner. */
  private returnUrl: string | null = null;

  ngOnInit(): void {
    this.signinForm = this.formBuilder.group({
      username: ['', [Validators.required, Validators.minLength(3)]],
      password: ['', [Validators.required, Validators.minLength(6)]],
    });

    const params = this.route.snapshot.queryParamMap;
    if (params.get('registered') === '1') {
      this.successMessage = NOTICES['registered'];
    } else if (params.get('reset') === 'success') {
      this.successMessage = NOTICES['reset'];
    }
    const returnUrl = params.get('returnUrl');
    if (returnUrl && returnUrl.startsWith('/') && !returnUrl.startsWith('//')) {
      this.returnUrl = returnUrl;
    }
  }

  get username() {
    return this.signinForm.get('username');
  }

  get password() {
    return this.signinForm.get('password');
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  onSubmit(): void {
    if (this.signinForm.invalid) {
      this.signinForm.markAllAsTouched();
      return;
    }
    this.isLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    const { username, password } = this.signinForm.value;
    this.authService.login(username, password).subscribe({
      next: () => {
        this.router.navigateByUrl(this.returnUrl ?? this.authService.getRedirectUrl());
      },
      error: (error) => {
        this.isLoading = false;
        this.errorMessage = messageFor(error?.status);
      },
    });
  }
}

function messageFor(status: number | undefined): string {
  switch (status) {
    case 0:
      return "We couldn't reach Travner. Check your connection and try again.";
    case 401:
      return 'That username and password do not match.';
    case 403:
      return 'This account is disabled. Contact support if you think this is a mistake.';
    case 429:
      return 'Too many attempts. Wait a minute and try again.';
    default:
      return 'Sign in failed. Please try again.';
  }
}
