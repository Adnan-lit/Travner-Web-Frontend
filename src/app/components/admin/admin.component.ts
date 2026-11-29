import { Component, OnInit, inject } from '@angular/core';
import { CommonModule, NgOptimizedImage } from '@angular/common';
import { RouterModule } from '@angular/router';
import { AuthService } from '../../services/auth.service';
import { User } from '../../models/common.model';

@Component({
  selector: 'app-admin',
  standalone: true,
  imports: [CommonModule, RouterModule, NgOptimizedImage],
  templateUrl: './admin.component.html',
  styleUrls: ['./admin.component.css'],
})
export class AdminComponent implements OnInit {
  private authService = inject(AuthService);

  currentUser: User | null = null;
  isLoading = true;

  ngOnInit(): void {
    this.currentUser = this.authService.getCurrentUser();
    this.isLoading = false;
  }

  logout(): void {
    this.authService.logout();
  }
}
