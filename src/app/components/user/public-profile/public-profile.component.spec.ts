import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { PublicProfileComponent } from './public-profile.component';
import { UserService } from '../../../services/user.service';
import { PostService } from '../../../services/post.service';
import { AuthService } from '../../../services/auth.service';
import { ToastService } from '../../../services/toast.service';

describe('PublicProfileComponent', () => {
  let users: jasmine.SpyObj<UserService>;
  let toast: jasmine.SpyObj<ToastService>;

  const alex = { id: 'u-alex', userName: 'alex_chen', firstName: 'Alex', lastName: 'Chen' };
  const stats = { postsCount: 1, followersCount: 4, followingCount: 2, likesReceived: 0 };

  function create(currentUser = { id: 'u-john', userName: 'john_doe' }) {
    users = jasmine.createSpyObj<UserService>('UserService', [
      'getUserByUsername',
      'getUserStats',
      'isFollowing',
      'followUser',
      'unfollowUser',
      'getFollowers',
      'getFollowing',
    ]);
    users.getUserByUsername.and.returnValue(of(alex));
    users.getUserStats.and.returnValue(of(stats));
    users.isFollowing.and.returnValue(of(false));
    const posts = jasmine.createSpyObj<PostService>('PostService', ['getUserPosts']);
    posts.getUserPosts.and.returnValue(of({ success: true, data: [] }));
    toast = jasmine.createSpyObj<ToastService>('ToastService', ['error']);

    TestBed.configureTestingModule({
      imports: [PublicProfileComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { paramMap: of(convertToParamMap({ username: 'alex_chen' })) } },
        { provide: UserService, useValue: users },
        { provide: PostService, useValue: posts },
        { provide: AuthService, useValue: { getCurrentUser: () => currentUser } },
        { provide: ToastService, useValue: toast },
      ],
    });
    const fixture = TestBed.createComponent(PublicProfileComponent);
    fixture.detectChanges();
    return fixture.componentInstance;
  }

  it('loads the profile, stats and follow state for the username in the URL', () => {
    const component = create();

    expect(users.getUserByUsername).toHaveBeenCalledWith('alex_chen');
    expect(component.displayName()).toBe('Alex Chen');
    expect(component.stats()?.followersCount).toBe(4);
    expect(component.isSelf()).toBeFalse();
  });

  it('follows optimistically and keeps the new count when the request succeeds', () => {
    const component = create();
    users.followUser.and.returnValue(of(void 0));

    component.toggleFollow();

    expect(users.followUser).toHaveBeenCalledWith('u-alex');
    expect(component.following()).toBeTrue();
    expect(component.stats()?.followersCount).toBe(5);
  });

  it('rolls back and tells the user when following fails', () => {
    const component = create();
    users.followUser.and.returnValue(throwError(() => ({ status: 500 })));

    component.toggleFollow();

    expect(component.following()).toBeFalse();
    expect(component.stats()?.followersCount).toBe(4);
    expect(toast.error).toHaveBeenCalled();
  });

  it('recognises the signed-in user viewing their own page', () => {
    const component = create({ id: 'u-alex', userName: 'alex_chen' });

    expect(component.isSelf()).toBeTrue();
  });
});
