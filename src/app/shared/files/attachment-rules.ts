export const MAX_ATTACHMENTS = 5;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 8 * 1024 * 1024;
export const ATTACHMENT_ACCEPT = '.pdf,.png,.jpg,.jpeg,.doc,.docx,.xls,.xlsx,.txt';

const ALLOWED = new Set(['pdf', 'png', 'jpg', 'jpeg', 'doc', 'docx', 'xls', 'xlsx', 'txt']);
const BLOCKED = new Set(['exe', 'bat', 'cmd', 'com', 'js', 'mjs', 'msi', 'dll', 'sh', 'ps1', 'html', 'htm', 'svg', 'zip', 'rar', '7z']);

export const attachmentRejection = (
  file: { readonly name: string; readonly size: number },
  current: readonly { readonly size: number }[],
): string | null => {
  const parts = file.name.trim().toLowerCase().split('.');
  const extension = parts.length > 1 ? parts[parts.length - 1] ?? '' : '';
  if (!ALLOWED.has(extension) || parts.slice(0, -1).some((part) => BLOCKED.has(part))) {
    return 'Solo se admiten PDF, imágenes JPG o PNG, Word, Excel y TXT.';
  }
  if (file.size > MAX_ATTACHMENT_BYTES) return 'Cada archivo puede pesar hasta 2 MB.';
  const total = current.reduce((sum, item) => sum + item.size, 0) + file.size;
  if (current.length >= MAX_ATTACHMENTS) return `Puedes adjuntar hasta ${MAX_ATTACHMENTS} archivos.`;
  if (total > MAX_TOTAL_ATTACHMENT_BYTES) return 'Los archivos juntos superan 8 MB.';
  return null;
};

export const readAttachment = (file: File): Promise<{ fileName: string; mimeType: string; contentBase64: string }> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const contentBase64 = result.includes(',') ? result.slice(result.indexOf(',') + 1) : result;
      resolve({ fileName: file.name, mimeType: file.type || 'application/octet-stream', contentBase64 });
    };
    reader.onerror = () => reject(new Error('No pudimos leer el archivo.'));
    reader.readAsDataURL(file);
  });
