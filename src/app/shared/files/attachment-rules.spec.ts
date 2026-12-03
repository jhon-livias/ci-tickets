import { attachmentRejection, MAX_ATTACHMENT_BYTES } from './attachment-rules';

describe('attachment rules', () => {
  it('accepts the allowed extensions', () => {
    expect(attachmentRejection({ name: 'captura.PNG', size: 100 }, [])).toBeNull();
    expect(attachmentRejection({ name: 'informe.pdf', size: 100 }, [])).toBeNull();
  });

  it('rejects forbidden extensions and files over 2 MB', () => {
    expect(attachmentRejection({ name: 'virus.exe', size: 20 }, [])).toMatch(/Solo se admiten/);
    expect(attachmentRejection({ name: 'informe.exe.pdf', size: 20 }, [])).toMatch(/Solo se admiten/);
    expect(attachmentRejection({ name: 'grande.pdf', size: MAX_ATTACHMENT_BYTES + 1 }, [])).toMatch(/2 MB/);
  });

  it('rejects a batch that exceeds 8 MB', () => {
    expect(attachmentRejection({ name: 'b.pdf', size: MAX_ATTACHMENT_BYTES }, [{ size: 7 * 1024 * 1024 }])).toMatch(/8 MB/);
  });
});
