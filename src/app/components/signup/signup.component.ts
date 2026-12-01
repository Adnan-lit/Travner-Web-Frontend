import { logger } from '../../core/logging/logger';
import { Component, OnInit, inject } from '@angular/core';
import {
  AbstractControl,
  FormBuilder,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Router, RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { SignupRequest } from '../../models/common.model';
import { LoaderComponent } from '../../shared/loader.component';

@Component({
  selector: 'app-signup',
  imports: [LoaderComponent, ReactiveFormsModule, RouterModule],
  templateUrl: './signup.component.html',
  styleUrls: ['../../shared/auth-layout.css', './signup.component.css'],
})
export class SignupComponent implements OnInit {
  private formBuilder = inject(FormBuilder);
  private router = inject(Router);
  private authService = inject(AuthService);

  signupForm!: FormGroup;
  isLoading = false;
  showPassword = false;
  showConfirmPassword = false;
  errorMessage = '';

  ngOnInit(): void {
    this.signupForm = this.formBuilder.group(
      {
        userName: ['', [Validators.required, Validators.minLength(3)]],
        firstName: ['', [Validators.required, Validators.minLength(2)]],
        lastName: ['', [Validators.required, Validators.minLength(2)]],
        email: ['', [Validators.required, Validators.email]],
        password: ['', [Validators.required, Validators.minLength(6)]],
        confirmPassword: ['', [Validators.required]],
        bio: ['', [Validators.maxLength(500)]],
        location: [''],
        acceptTerms: [false, [Validators.requiredTrue]],
      },
      { validators: this.passwordMatchValidator },
    );
  }

  passwordMatchValidator(control: AbstractControl): ValidationErrors | null {
    const password = control.get('password');
    const confirmPassword = control.get('confirmPassword');

    if (password && confirmPassword && confirmPassword.value && password.value !== confirmPassword.value) {
      confirmPassword.setErrors({ ...(confirmPassword.errors ?? {}), passwordMismatch: true });
      return { passwordMismatch: true };
    }
    if (confirmPassword?.hasError('passwordMismatch')) {
      const rest = { ...(confirmPassword.errors ?? {}) };
      delete rest['passwordMismatch'];
      confirmPassword.setErrors(Object.keys(rest).length ? rest : null);
    }
    return null;
  }

  get userName() {
    return this.signupForm.get('userName');
  }

  get firstName() {
    return this.signupForm.get('firstName');
  }

  get lastName() {
    return this.signupForm.get('lastName');
  }

  get email() {
    return this.signupForm.get('email');
  }

  get password() {
    return this.signupForm.get('password');
  }

  get confirmPassword() {
    return this.signupForm.get('confirmPassword');
  }

  get acceptTerms() {
    return this.signupForm.get('acceptTerms');
  }

  get bio() {
    return this.signupForm.get('bio');
  }

  /** Show a field's error once the user has touched it. */
  shows(control: AbstractControl | null): boolean {
    return !!control && control.invalid && (control.dirty || control.touched);
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  toggleConfirmPassword(): void {
    this.showConfirmPassword = !this.showConfirmPassword;
  }

  onSubmit(): void {
    if (this.signupForm.invalid) {
      this.signupForm.markAllAsTouched();
      return;
    }
    this.isLoading = true;
    this.errorMessage = '';

    const form = this.signupForm.value;
    const signupData: SignupRequest = {
      userName: form.userName,
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: form.email,
      password: form.password,
      // Optional fields stay empty rather than being filled with placeholder text.
      ...(form.bio?.trim() ? { bio: form.bio.trim() } : {}),
      ...(form.location?.trim() ? { location: form.location.trim() } : {}),
    };

    this.authService.signup(signupData).subscribe({
      next: () => {
        this.router.navigate(['/signin'], { queryParams: { registered: 1 } });
      },
      error: (error) => {
        this.isLoading = false;
        logger.error('signup.failed', error?.status);
        switch (error?.status) {
          case 400:
            this.errorMessage = 'Some details are not valid. Check the highlighted fields.';
            break;
          case 409:
            this.errorMessage = 'That username or email is already registered.';
            break;
          case 429:
            this.errorMessage = 'Too many attempts. Wait a minute and try again.';
            break;
          case 0:
            this.errorMessage = "We couldn't reach Travner. Check your connection and try again.";
            break;
          default:
            this.errorMessage = 'Sign up failed. Please try again.';
        }
      },
    });
  }
}
