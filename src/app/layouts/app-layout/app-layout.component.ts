import { Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

import { PasswordChangeComponent } from '../../features/auth/components/password-change.component';
import { TicketsAuthService } from '../../core/auth/tickets-auth.service';
import { homePathFor, resolveTicketsRole } from '../../core/auth/tickets-role';
import { TicketsCatalogService } from '../../features/tickets/data-access/tickets-catalog.service';
import { TicketsViewState } from '../../features/tickets/state/tickets-view.state';
import type { TicketsRole } from '../../features/tickets/models/ticket.model';
import { UiButtonComponent } from '../../shared/ui/button/ui-button.component';
import { UiDialogComponent } from '../../shared/ui/dialog/ui-dialog.component';
import { UiFieldComponent } from '../../shared/ui/field/ui-field.component';
import { UiSelectComponent, type UiSelectOption } from '../../shared/ui/select/ui-select.component';

interface NavItem {
  readonly label: string;
  readonly path: string;
  readonly children?: readonly { readonly label: string; readonly path: string }[];
}

@Component({
  selector: 'app-tickets-shell',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, UiSelectComponent, UiDialogComponent, UiFieldComponent, UiButtonComponent, PasswordChangeComponent],
  templateUrl: './app-layout.component.html',
})
export class AppLayoutComponent {
  private readonly router = inject(Router);
  private readonly auth = inject(TicketsAuthService);
  readonly sessionEnding = this.auth.sessionEnding;
  readonly renewing = signal(false);
  private readonly catalog = inject(TicketsCatalogService);
  private readonly viewState = inject(TicketsViewState);

  readonly menuOpen = signal(false);
  readonly profileOpen = signal(false);
  readonly notificationsOpen = signal(false);
  readonly ticketsOpen = signal(true);
  readonly profileDialog = signal(false);
  readonly profileEditing = signal(false);
  readonly phone = signal(this.catalog.contactPhone());
  readonly documentNumber = computed(() => this.catalog.contactDocument());
  readonly profileEmail = computed(() => this.catalog.contactEmail());
  readonly academicArea = this.viewState.academicArea;
  readonly displayName = computed(() => this.auth.user()?.displayName || this.auth.user()?.username || 'Usuario');
  readonly role = computed(() => resolveTicketsRole(this.auth.user()));
  readonly roleLabel = computed(() => {
    const role = this.role();
    const memberships = this.catalog.memberships();
    const codes = (kind: 'MANAGER' | 'COLLABORATOR') => memberships.filter((area) => area.enabled && area.kind === kind).map((area) => area.code);
    if (role === 'area_manager') {
      const managed = codes('MANAGER');
      return managed.length ? `Jefatura de ${managed.join(', ')}` : 'Jefatura';
    }
    if (role === 'assistant') {
      const assisted = codes('COLLABORATOR');
      return assisted.length ? `Asistente de ${assisted.join(', ')}` : 'Asistente';
    }
    return role === 'admin' ? 'Administrador del sistema' : 'Solicitante';
  });
  readonly mustChangePassword = computed(() => this.auth.user()?.mustChangePassword === true);
  readonly navItems = computed(() => navFor(this.role(), this.catalog.canSeeMine(), this.catalog.canSeeCreate(), this.catalog.canSeeQueue()));
  readonly showAreaFilter = computed(() => this.role() === 'requester' || this.catalog.myAreas().length > 0);
  readonly areaOptions = computed((): readonly UiSelectOption[] => {
    const mine = this.catalog.myAreas();
    if (mine.length) {
      return [
        { value: '', label: 'Todas las áreas' },
        ...mine.map((area) => ({ value: area.name, label: area.name })),
      ];
    }
    return [
      { value: '', label: 'Todas las áreas' },
      { value: 'DERECHO', label: 'Derecho' },
      { value: 'EDUCACION INICIAL', label: 'Educación Inicial' },
    ];
  });

  constructor() {
    void this.bootstrap();
  }

  private async bootstrap(): Promise<void> {
    await this.catalog.refresh();
    await this.catalog.loadProfile();
    this.phone.set(this.catalog.contactPhone());
    const mine = this.catalog.myAreas();
    if (mine.length === 1) this.academicArea.set(mine[0]?.name ?? '');
  }

  async continueSession(): Promise<void> {
    if (this.renewing()) return;
    this.renewing.set(true);
    const ok = await this.auth.renew();
    this.renewing.set(false);
    if (!ok) await this.endSession();
  }

  async endSession(): Promise<void> {
    await this.auth.logout();
    await this.router.navigateByUrl('/login');
  }

  async passwordChanged(): Promise<void> {
    await this.auth.logout();
    await this.router.navigate(['/login'], { queryParams: { password: 'changed' } });
  }

  toggleMenu(): void { this.menuOpen.update((value) => !value); }
  toggleTickets(): void { this.ticketsOpen.update((value) => !value); }
  toggleProfile(event: MouseEvent): void {
    event.stopPropagation();
    this.notificationsOpen.set(false);
    this.profileOpen.update((value) => !value);
  }
  toggleNotifications(event: MouseEvent): void {
    event.stopPropagation();
    this.profileOpen.set(false);
    this.notificationsOpen.update((value) => !value);
  }
  closePanels(): void { this.profileOpen.set(false); this.notificationsOpen.set(false); }
  openProfile(): void {
    this.phone.set(this.catalog.contactPhone());
    this.profileEditing.set(false);
    this.profileDialog.set(true);
    this.profileOpen.set(false);
  }
  async savePhone(): Promise<void> {
    try {
      await this.catalog.updatePhone(this.phone().trim());
      this.profileEditing.set(false);
      this.profileDialog.set(false);
    } catch {
      this.profileEditing.set(true);
    }
  }
  async logout(): Promise<void> {
    try {
      await this.auth.logout();
    } finally {
      await this.router.navigateByUrl('/login');
    }
  }
}

export { homePathFor };

const navFor = (
  role: TicketsRole,
  canSeeMine: boolean,
  canSeeCreate: boolean,
  canSeeQueue: boolean,
): readonly NavItem[] => {
  const requesterItems = [
    ...(canSeeMine ? [{ label: 'Mis tickets', path: '/mis-tickets' }] : []),
    ...(canSeeCreate ? [{ label: 'Crear ticket', path: '/crear' }] : []),
  ];
  if (role === 'requester') {
    return [
      ...requesterItems,
      ...(canSeeQueue ? [{ label: 'Cola de tickets', path: '/cola' }] : []),
      ...(canSeeQueue ? [{ label: 'Tickets resueltos', path: '/cerrados' }] : []),
    ];
  }
  if (role === 'assistant') {
    return [
      { label: 'Inicio', path: '/inicio' },
      ...requesterItems,
      ...(canSeeQueue ? [{ label: 'Cola de tickets', path: '/cola' }] : []),
      ...(canSeeQueue ? [{ label: 'Tickets resueltos', path: '/cerrados' }] : []),
    ];
  }
  if (role === 'area_manager') {
    const ticketChildren = [
      ...(canSeeQueue ? [{ label: 'Cola de tickets', path: '/cola' }] : []),
      ...(canSeeQueue ? [{ label: 'Tickets resueltos', path: '/historial' }] : []),
    ];
    return [
      { label: 'Inicio', path: '/inicio' },
      ...requesterItems,
      ...(ticketChildren.length
        ? [{ label: 'Tickets', path: ticketChildren[0].path, children: ticketChildren }]
        : []),
      { label: 'Equipo', path: '/equipo' },
      { label: 'Prioridades', path: '/prioridades' },
    ];
  }
  return [
    { label: 'Inicio', path: '/inicio' },
    { label: 'Áreas', path: '/areas' },
    { label: 'Organigrama', path: '/organigrama' },
    { label: 'Categorías', path: '/categorias' },
  ];
};
