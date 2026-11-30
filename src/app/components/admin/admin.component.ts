import { Component, OnInit, inject } from '@angular/core';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { User } from '../../models/common.model';
import { AvatarComponent } from '../../shared/avatar.component';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [RouterModule, AvatarComponent],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css'],
})
export class AdminComponent implements OnInit {
  private authService = inject(AuthService);

  currentUser: User | null = null;

  readonly sections = [
    {
      label: 'Overview',
      links: [
        { path: '/admin', label: 'Dashboard', icon: 'fa-gauge', exact: true },
        { path: '/admin/analytics', label: 'Analytics', icon: 'fa-chart-column', exact: false },
      ],
    },
    {
      label: 'Community',
      links: [
        { path: '/admin/users', label: 'Users', icon: 'fa-user-group', exact: false },
        { path: '/admin/posts', label: 'Posts', icon: 'fa-newspaper', exact: false },
        { path: '/admin/chat', label: 'Chat', icon: 'fa-comments', exact: false },
      ],
    },
    {
      label: 'Marketplace',
      links: [
        { path: '/admin/orders', label: 'Orders', icon: 'fa-receipt', exact: false },
        { path: '/admin/products', label: 'Products', icon: 'fa-box', exact: false },
      ],
    },
    {
      label: 'System',
      links: [{ path: '/admin/settings', label: 'Settings', icon: 'fa-sliders', exact: false }],
    },
  ];

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
  }

  get displayName(): string {
    const full = [this.currentUser?.firstName, this.currentUser?.lastName].filter((p) => !!p?.trim()).join(' ');
    return full || this.currentUser?.userName || 'Admin';
  }

  logout(): void {
    this.authService.logout();
  }
}
