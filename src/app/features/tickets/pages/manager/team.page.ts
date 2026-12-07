import { Component, computed, inject, signal } from '@angular/core';

import { TicketsAuthService } from '../../../../core/auth/tickets-auth.service';
import { TicketsCatalogService } from '../../data-access/tickets-catalog.service';
import type { TeamMember } from '../../models/ticket.model';
import { UiAlertComponent } from '../../../../shared/ui/alert/ui-alert.component';
import { UiButtonComponent } from '../../../../shared/ui/button/ui-button.component';
import { UiConfirmComponent } from '../../../../shared/ui/confirm/ui-confirm.component';
import { UiDialogComponent } from '../../../../shared/ui/dialog/ui-dialog.component';
import { UiFieldComponent } from '../../../../shared/ui/field/ui-field.component';
import { UiFilterBarComponent } from '../../../../shared/ui/filter-bar/ui-filter-bar.component';
import { UiPageHeaderComponent } from '../../../../shared/ui/page-header/ui-page-header.component';
import { UiTableComponent, type UiTableColumn, type UiTableRow } from '../../../../shared/ui/table/ui-table.component';

@Component({
  selector: 'app-team-page',
  imports: [UiPageHeaderComponent, UiButtonComponent, UiFilterBarComponent, UiFieldComponent, UiTableComponent, UiDialogComponent, UiConfirmComponent, UiAlertComponent],
  templateUrl: './team.page.html',
})
export class TeamPage {
  private readonly catalog = inject(TicketsCatalogService);
  private readonly auth = inject(TicketsAuthService);
  readonly crumbs = [{ label: 'Atención UPRIT' }, { label: 'Equipo de TI' }];
  readonly nameQuery = signal('');
  readonly documentQuery = signal('');
  readonly selected = signal<TeamMember | null>(null);
  readonly removing = signal<TeamMember | null>(null);
  readonly fullName = signal('');
  readonly document = signal('');
  readonly roleTitle = signal('');
  readonly email = signal('');
  readonly phone = signal('');
  readonly functions = signal('');
  readonly schedule = signal('');
  readonly notice = signal<string | null>(null);
  readonly accountNotice = signal<string | null>(null);
  readonly linking = signal<string | null>(null);
  readonly submitted = signal(false);
  readonly managedAreas = computed(() => {
    const username = (this.auth.user()?.username ?? '').toLocaleLowerCase('es');
    const email = this.catalog.contactEmail().toLocaleLowerCase('es');
    const fromAccess = new Set(this.catalog.access().memberships.filter((item) => item.kind === 'MANAGER').map((item) => item.areaId));
    return this.catalog.areas().filter((area) => area.enabled && (
      fromAccess.has(area.id)
      || (username !== '' && area.managerEmail.toLocaleLowerCase('es') === username)
      || (email !== '' && area.managerEmail.toLocaleLowerCase('es') === email)
    ));
  });
  readonly managedLabel = computed(() => this.managedAreas().map((area) => `${area.code} · ${area.name}`).join(', '));
  readonly errors = computed(() => {
    if (!this.submitted() || this.selected()?.isManager) return { fullName: '', document: '', roleTitle: '', email: '', areaIds: '' };
    return {
      fullName: this.fullName().trim().length >= 3 ? '' : 'Escribe nombres y apellidos.',
      document: /^\d{8}$/.test(this.document().trim()) ? '' : 'El DNI debe tener 8 dígitos.',
      roleTitle: this.roleTitle().trim().length >= 3 ? '' : 'Escribe el cargo.',
      email: /@uprit\.edu\.pe$/iu.test(this.email().trim()) ? '' : 'Usa un correo institucional @uprit.edu.pe.',
      areaIds: this.managedAreas().length > 0 ? '' : 'No tienes un área a cargo para inscribir colaboradores.',
    };
  });
  readonly editing = signal(false);
  readonly creating = signal(false);
  readonly columns: readonly UiTableColumn[] = [
    { key: 'name', label: 'Nombres y apellidos' },
    { key: 'document', label: 'DNI' },
    { key: 'role', label: 'Cargo' },
    { key: 'email', label: 'Correo' },
  ];
  readonly rows = computed(() => {
    const mine = new Set(this.managedAreas().map((area) => area.id));
    const managerEmails = new Set(this.managedAreas().map((area) => area.managerEmail.toLocaleLowerCase('es')));
    const inArea = this.catalog.team().filter((member) => member.areaIds.some((id) => mine.has(id)) || managerEmails.has(member.email.toLocaleLowerCase('es')));
    const managers = inArea.filter((member) => member.isManager).sort((left, right) => left.fullName.localeCompare(right.fullName, 'es'));
    const staff = inArea.filter((member) => !member.isManager).filter((member) => {
      const name = member.fullName.toLocaleLowerCase('es');
      const query = this.nameQuery().trim().toLocaleLowerCase('es');
      const dni = this.documentQuery().trim();
      if (query && !name.includes(query)) return false;
      if (dni && !member.document.includes(dni)) return false;
      return true;
    }).sort((left, right) => left.fullName.localeCompare(right.fullName, 'es'));
    return [...managers, ...staff].map((member) => ({ id: member.id, name: member.fullName, document: member.document, role: member.roleTitle, email: member.email }));
  });

  dialogTitle(member: TeamMember): string {
    if (member.isManager) return 'Responsable del área';
    if (!member.id) return 'Crear colaborador';
    return this.editing() ? 'Editar colaborador' : 'Ver colaborador';
  }

  openCreate(): void {
    this.creating.set(true);
    this.editing.set(true);
    this.selected.set({ id: '', fullName: '', document: '', roleTitle: '', email: '', phone: '', functions: '', schedule: '', isManager: false, areaIds: [] });
    this.fill(this.selected());
  }

  open(row: UiTableRow, edit: boolean): void {
    const member = this.catalog.team().find((item) => item.id === String(row['id'] ?? ''));
    if (!member) return;
    this.creating.set(false);
    this.editing.set(edit);
    this.selected.set(member);
    this.fill(member);
  }

  confirmRemoveMember(): void {
    const member = this.selected();
    if (member && !member.isManager) {
      this.removing.set(member);
      this.selected.set(null);
    }
  }

  confirmRemove(row: UiTableRow): void {
    const member = this.catalog.team().find((item) => item.id === String(row['id'] ?? ''));
    if (member && !member.isManager) this.removing.set(member);
  }

  async save(): Promise<void> {
    const current = this.selected();
    if (!current) return;
    this.submitted.set(true);
    if (Object.values(this.errors()).some(Boolean)) {
      this.notice.set('Revisa los datos marcados para continuar.');
      return;
    }
    const confirmed = this.acceptExisting;
    this.acceptExisting = false;
    const existing = current.isManager || current.id ? null : this.existingCollaborator();
    if (existing && this.alreadyInMyArea(existing)) {
      this.linking.set(null);
      this.notice.set('Ese colaborador ya está en tu área.');
      return;
    }
    const elsewhere = existing ? this.otherAreaLabels(existing) : '';
    if (existing && elsewhere && !confirmed) {
      this.linking.set(`${existing.fullName} ya está inscrito en ${elsewhere}. ¿Deseas agregarlo también a ${this.managedLabel()}?`);
      return;
    }
    this.linking.set(null);
    try {
      const result = await this.catalog.saveMember({
        id: current.id || existing?.id || crypto.randomUUID(),
        fullName: this.fullName().trim(),
        document: this.document().trim(),
        roleTitle: current.isManager ? current.roleTitle : this.roleTitle().trim(),
        email: this.email().trim(),
        phone: this.phone().trim(),
        functions: this.functions().trim(),
        schedule: this.schedule().trim(),
        isManager: current.isManager,
        areaIds: this.managedAreas().map((area) => area.id),
      }, confirmed);
      this.accountNotice.set(current.isManager ? null : accountMessage(result.accountCreated, result.username));
      this.selected.set(null);
      this.notice.set(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No pudimos guardar al colaborador.';
      if (message.includes('ya está en otra área')) {
        await this.catalog.refresh();
        const again = this.existingCollaborator();
        const labels = again ? this.otherAreaLabels(again) : '';
        if (again && labels) {
          this.linking.set(`${again.fullName} ya está inscrito en ${labels}. ¿Deseas agregarlo también a ${this.managedLabel()}?`);
          return;
        }
      }
      this.notice.set(message);
    }
  }

  confirmLink(): void {
    this.acceptExisting = true;
    void this.save();
  }

  cancelLink(): void {
    this.acceptExisting = false;
    this.linking.set(null);
  }

  async remove(): Promise<void> {
    const member = this.removing();
    try {
      if (member) await this.catalog.removeMember(member.id);
      this.removing.set(null);
    } catch (error) {
      this.removing.set(null);
      this.notice.set(error instanceof Error ? error.message : 'No pudimos eliminar al colaborador.');
    }
  }

  private fill(member: TeamMember | null): void {
    this.fullName.set(member?.fullName ?? '');
    this.document.set(member?.document ?? '');
    this.roleTitle.set(member?.roleTitle ?? '');
    this.email.set(member?.email ?? '');
    this.phone.set(member?.phone ?? '');
    this.functions.set(member?.functions ?? '');
    this.schedule.set(member?.schedule ?? '');
    this.notice.set(null);
    this.submitted.set(false);
    this.acceptExisting = false;
    this.linking.set(null);
  }

  private acceptExisting = false;

  private existingCollaborator(): TeamMember | null {
    const document = this.document().trim();
    const email = this.email().trim().toLocaleLowerCase('es');
    return this.catalog.team().find((member) => !member.isManager && (
      member.document === document || member.email.toLocaleLowerCase('es') === email
    )) ?? null;
  }

  private alreadyInMyArea(member: TeamMember): boolean {
    const mine = new Set(this.managedAreas().map((area) => area.id));
    return member.areaIds.some((id) => mine.has(id));
  }

  private otherAreaLabels(member: TeamMember): string {
    const mine = new Set(this.managedAreas().map((area) => area.id));
    return member.areaIds
      .filter((id) => !mine.has(id))
      .map((id) => {
        const area = this.catalog.areas().find((item) => item.id === id);
        return area ? `${area.code} · ${area.name}` : 'otra área';
      })
      .join(', ');
  }
}

const accountMessage = (created: boolean, username: string): string => created
  ? `Se creó la cuenta ${username}. La contraseña inicial es su DNI. En el primer ingreso debe cambiarla y activar el doble factor.`
  : `La cuenta ${username} ya existía y quedó inscrita también en tu área.`;
