import { Component, input, output, signal } from '@angular/core';

import { ATTACHMENT_ACCEPT, attachmentRejection } from '../../files/attachment-rules';
import { UiButtonComponent } from '../button/ui-button.component';

@Component({
  selector: 'ui-dropzone',
  imports: [UiButtonComponent],
  templateUrl: './ui-dropzone.component.html',
  styleUrl: './ui-dropzone.component.css',
})
export class UiDropzoneComponent {
  readonly id = input.required<string>();
  readonly label = input('Archivos');
  readonly hint = input('PDF, JPG, PNG, Word, Excel o TXT. Hasta 2 MB por archivo y 8 MB en total.');
  readonly accept = input(ATTACHMENT_ACCEPT);
  readonly multiple = input(true);
  readonly maxFiles = input(5);
  readonly disabled = input(false);
  readonly files = input<readonly File[]>([]);
  readonly filesChange = output<readonly File[]>();
  protected readonly dragging = signal(false);
  protected readonly notice = signal<string | null>(null);

  protected pick(event: Event): void {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.files) return;
    this.add(input.files);
    input.value = '';
  }

  protected drop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    if (this.disabled() || !event.dataTransfer) return;
    this.add(event.dataTransfer.files);
  }

  protected dragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.disabled()) this.dragging.set(true);
  }

  protected remove(index: number): void {
    this.notice.set(null);
    this.filesChange.emit(this.files().filter((_, item) => item !== index));
  }

  private add(list: FileList): void {
    const next = [...this.files()];
    const notices: string[] = [];
    for (const file of list) {
      if (next.some((item) => item.name === file.name && item.size === file.size)) continue;
      const rejection = attachmentRejection(file, next);
      if (rejection) {
        notices.push(`${file.name}: ${rejection}`);
        continue;
      }
      next.push(file);
    }
    this.notice.set(notices[0] ?? null);
    this.filesChange.emit(next);
  }
}
