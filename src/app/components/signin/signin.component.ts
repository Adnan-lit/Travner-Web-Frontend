import { logger } from '../../core/logging/logger';
import { Component, OnInit, OnDestroy, AfterViewInit, ElementRef, Renderer2, inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterModule, ActivatedRoute } from '@angular/router';

import { HttpClientModule } from '@angular/common/http';
import { AuthService } from '../../services/auth.service';

@Component({
  selector: 'app-signin',
  imports: [ReactiveFormsModule, RouterModule, HttpClientModule],
  templateUrl: './signin.component.html',
  styleUrl: './signin.component.css',
})
export class SigninComponent implements OnInit, OnDestroy, AfterViewInit {
  private formBuilder = inject(FormBuilder);
  private router = inject(Router);
  private route = inject(ActivatedRoute);
  private el = inject(ElementRef);
  private renderer = inject(Renderer2);
  private authService = inject(AuthService);

  signinForm!: FormGroup;
  isLoading = false;
  showPassword = false;
  errorMessage = '';
  successMessage = '';
  returnUrl = '/dashboard';
  private particles: HTMLElement[] = [];

  ngOnInit(): void {
    this.initializeForm();
    this.createParticles();

    // Check for success message and return URL from route params
    this.route.queryParams.subscribe((params) => {
      if (params['message']) {
        this.successMessage = params['message'];
        // Clear the success message after 5 seconds
        setTimeout(() => {
          this.successMessage = '';
        }, 5000);
      }
      if (params['reset'] === 'success') {
        this.successMessage = 'Your password was updated. Sign in with the new password.';
      }
      if (params['returnUrl']) {
        this.returnUrl = params['returnUrl'];
        logger.debug('🔐 Signin: Return URL set to:', this.returnUrl);
      }
    });
  }

  ngAfterViewInit(): void {
    this.initializeAnimations();
  }

  ngOnDestroy(): void {
    this.removeParticles();
  }

  private createParticles(): void {
    const particleContainer = this.renderer.createElement('div');
    this.renderer.addClass(particleContainer, 'particles');
    this.renderer.appendChild(this.el.nativeElement, particleContainer);

    for (let i = 0; i < 20; i++) {
      const particle = this.renderer.createElement('div');
      this.renderer.addClass(particle, 'particle');

      const size = Math.random() * 4 + 2;
      const animationDuration = Math.random() * 10 + 15;
      const delay = Math.random() * 5;

      this.renderer.setStyle(particle, 'left', Math.random() * 100 + '%');
      this.renderer.setStyle(particle, 'width', size + 'px');
      this.renderer.setStyle(particle, 'height', size + 'px');
      this.renderer.setStyle(particle, 'animation-duration', animationDuration + 's');
      this.renderer.setStyle(particle, 'animation-delay', delay + 's');

      this.renderer.appendChild(particleContainer, particle);
      this.particles.push(particle);
    }
  }

  private removeParticles(): void {
    const particleContainer = this.el.nativeElement.querySelector('.particles');
    if (particleContainer) {
      this.renderer.removeChild(this.el.nativeElement, particleContainer);
    }
  }

  private initializeAnimations(): void {
    // Animate form elements on load
    const formElements = this.el.nativeElement.querySelectorAll('.form-group, .auth-header, .auth-footer');
    formElements.forEach((element: HTMLElement, index: number) => {
      this.renderer.setStyle(element, 'opacity', '0');
      this.renderer.setStyle(element, 'transform', 'translateY(30px)');

      setTimeout(() => {
        this.renderer.setStyle(element, 'transition', 'all 0.6s cubic-bezier(0.4, 0, 0.2, 1)');
        this.renderer.setStyle(element, 'opacity', '1');
        this.renderer.setStyle(element, 'transform', 'translateY(0)');
      }, index * 100);
    });
  }

  private initializeForm(): void {
    this.signinForm = this.formBuilder.group({
      username: ['', [Validators.required, Validators.minLength(3)]],
      password: ['', [Validators.required, Validators.minLength(6)]],
      rememberMe: [false],
    });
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
    if (this.signinForm.valid) {
      this.isLoading = true;
      this.errorMessage = '';
      this.successMessage = '';

      const formData = this.signinForm.value;

      this.authService.login(formData.username, formData.password).subscribe({
        next: () => {
          this.isLoading = false;
          this.successMessage = 'Login successful! Redirecting...';

          // Navigate to appropriate URL based on user role
          setTimeout(() => {
            this.router.navigate([this.authService.getRedirectUrl()]);
          }, 1000);
        },
        error: (error) => {
          this.isLoading = false;

          // Handle different error scenarios with improved error messages
          if (error.status === 0) {
            this.errorMessage = 'Network error. Please check your connection and try again.';
          } else if (error.status === 401) {
            this.errorMessage = 'Invalid username or password. Please check your credentials and try again.';
          } else if (error.status === 403) {
            this.errorMessage = 'Access denied. Your account may be disabled. Please contact support.';
          } else if (error.status === 404) {
            this.errorMessage = 'Username not found. Please check your username or create a new account.';
          } else if (error.status === 429) {
            this.errorMessage = 'Too many requests. Please try again later.';
          } else if (error.status === 500) {
            this.errorMessage = 'Server error. Please try again later.';
          } else {
            this.errorMessage = 'Sign in failed. Please check your credentials and try again.';
          }
        },
      });
    } else {
      // Mark all fields as touched to show validation errors
      Object.keys(this.signinForm.controls).forEach((key) => {
        const control = this.signinForm.get(key);
        control?.markAsTouched();
      });
    }
  }

  signInWithGoogle(): void {
    logger.debug('Sign in with Google');
    // Implement Google OAuth logic here
    // Placeholder for future OAuth implementation
    this.showSuccessMessage('Google Sign-In integration coming soon!');
  }

  signInWithFacebook(): void {
    logger.debug('Sign in with Facebook');
    // Implement Facebook OAuth logic here
    // Placeholder for future OAuth implementation
    this.showSuccessMessage('Facebook Sign-In integration coming soon!');
  }

  private showSuccessMessage(message: string): void {
    this.successMessage = message;
    setTimeout(() => {
      this.successMessage = '';
    }, 3000);
  }
}
