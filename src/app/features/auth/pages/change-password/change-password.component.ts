import { Component, inject, OnInit } from '@angular/core';
import { Router } from '@angular/router';

import { TicketsAuthService } from '../../../../core/auth/tickets-auth.service';
import { AuthLayoutComponent } from '../../../../layouts/auth-layout/auth-layout.component';
import { PasswordChangeComponent } from '../../components/password-change.component';

@Component({
  selector: 'app-tickets-change-password',
  imports: [AuthLayoutComponent, PasswordChangeComponent],
  templateUrl: './change-password.component.html',
})
export class TicketsChangePasswordComponent implements OnInit {
  private readonly auth = inject(TicketsAuthService);
  private readonly router = inject(Router);

  async ngOnInit(): Promise<void> {
    if (!this.auth.user()) {
      try { await this.auth.restore(); } catch { /* la sesión no se pudo recuperar */ }
    }
    if (!this.auth.user()) {
      await this.router.navigateByUrl('/login');
      return;
    }
    if (!this.auth.user()?.mustChangePassword) await this.router.navigateByUrl('/');
  }

  async done(): Promise<void> {
    await this.auth.logout();
    await this.router.navigate(['/login'], { queryParams: { password: 'changed' } });
  }
}
