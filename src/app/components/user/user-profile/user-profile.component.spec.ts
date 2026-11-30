import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { UserProfileComponent } from './user-profile.component';
import { AuthService } from '../../../services/auth.service';
import { UserService } from '../../../services/user.service';
import { User } from '../../../models/common.model';
import { ToastService } from '../../../services/toast.service';
import { provideRouter } from '@angular/router';

describe('UserProfileComponent', () => {
  let fixture: ComponentFixture<UserProfileComponent>;
  let component: UserProfileComponent;
  let authService: jasmine.SpyObj<AuthService>;
  let userService: jasmine.SpyObj<UserService>;
  let toast: jasmine.SpyObj<ToastService>;

  const user: User = {
    id: 'user-1',
    userName: 'alice_01',
    firstName: 'Alice',
    lastName: 'Example',
    email: 'alice@example.com',
    roles: ['USER'],
  };

  beforeEach(async () => {
    authService = jasmine.createSpyObj<AuthService>(
      'AuthService',
      ['getCurrentUser', 'updateProfile', 'patchCurrentUser'],
      {
        currentUser$: of(user),
      },
    );
    authService.getCurrentUser.and.returnValue(user);
    authService.updateProfile.and.returnValue(of({ success: true, data: user }));
    userService = jasmine.createSpyObj<UserService>('UserService', ['getMyProfile', 'uploadProfileImage']);
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['success', 'error']);
    userService.getMyProfile.and.returnValue(of({ ...user, bio: 'Tea garden regular', location: 'Sylhet' }));

    await TestBed.configureTestingModule({
      imports: [UserProfileComponent],
      providers: [
        { provide: AuthService, useValue: authService },
        { provide: UserService, useValue: userService },
        { provide: ToastService, useValue: toast },
        provideRouter([]),
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(UserProfileComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('prefills the form from the saved profile, not just the session', () => {
    expect(userService.getMyProfile).toHaveBeenCalled();
    expect(component.profileForm.controls.firstName.value).toBe('Alice');
    expect(component.profileForm.controls.email.value).toBe('alice@example.com');
    expect(component.profileForm.controls.bio.value).toBe('Tea garden regular');
    expect(component.profileForm.controls.location.value).toBe('Sylhet');
  });

  it('submits trimmed profile fields', () => {
    component.profileForm.patchValue({
      firstName: '  Alicia ',
      lastName: ' Example ',
      bio: '  Loves trains  ',
    });

    component.profileForm.markAsDirty();
    component.saveProfile();

    expect(authService.updateProfile).toHaveBeenCalledWith({
      firstName: 'Alicia',
      lastName: 'Example',
      email: 'alice@example.com',
      bio: 'Loves trains',
      location: 'Sylhet',
    });
    expect(toast.success).toHaveBeenCalledWith('Profile saved', '');
  });

  it('shows a generic safe message when saving fails', () => {
    authService.updateProfile.and.returnValue(throwError(() => new Error('password=secret')));

    component.saveProfile();

    expect(component.errorMessage).toBe('Your profile could not be saved. Please try again.');
    expect(fixture.nativeElement.textContent).not.toContain('password=secret');
  });

  it('uploads a new photo and updates the signed-in user so the navbar follows', () => {
    userService.uploadProfileImage.and.returnValue(of({ imageUrl: '/api/media/abc' }));
    const file = new File(['x'], 'me.png', { type: 'image/png' });

    component.onPhotoPicked({ target: { files: [file], value: 'me.png' } } as unknown as Event);

    expect(userService.uploadProfileImage).toHaveBeenCalledWith(file);
    expect(component.user?.profileImageUrl).toBe('/api/media/abc');
    expect(authService.patchCurrentUser).toHaveBeenCalledWith({ profileImageUrl: '/api/media/abc' });
  });

  it('refuses non-image files before uploading', () => {
    const file = new File(['x'], 'notes.pdf', { type: 'application/pdf' });

    component.onPhotoPicked({ target: { files: [file], value: 'notes.pdf' } } as unknown as Event);

    expect(userService.uploadProfileImage).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
  });
});
