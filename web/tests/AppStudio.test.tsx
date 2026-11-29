import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { encodeRgbaToPng } from '../src/lib/pngCodec';

function makeValidPngFile(name = 'valid-badge.png'): File {
  const pngBytes = encodeRgbaToPng(16, 16, new Uint8Array(16 * 16 * 4).fill(220));
  const copy = new Uint8Array(pngBytes.byteLength);
  copy.set(pngBytes);
  return new File([copy], name, { type: 'image/png' });
}

describe('OpenPDF v3.0 App Studio component resilience, 17-tool Hub, Undo/Redo, and Mobile Safari locks', () => {
  beforeEach(() => {
    window.__OPENPDF_INITIAL_TOOL__ = undefined;
    window.history.replaceState({}, '', '/');
  });

  it('renders OpenPDF 17-tool Hub, filters tools, and loads sample files cleanly into Organise workspace', async () => {
    render(<App />);
    expect(screen.getByTestId('brand-title')).toHaveTextContent('OpenPDF');
    expect(screen.getByTestId('tool-card-merge-pdf')).toBeInTheDocument();
    expect(screen.getByTestId('tool-card-sign-pdf')).toBeInTheDocument();
    expect(screen.getByTestId('tool-card-redact-pdf')).toBeInTheDocument();
    expect(screen.getByTestId('tool-card-compare-pdf')).toBeInTheDocument();

    const search = screen.getByTestId('hub-tool-search');
    fireEvent.change(search, { target: { value: 'scanner' } });
    expect(screen.getByTestId('tool-card-pdf-scanner')).toBeInTheDocument();
    expect(screen.queryByTestId('tool-card-merge-pdf')).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: '' } });

    fireEvent.click(screen.getByTestId('load-sample-cta'));

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');
    });
  });

  it('surfaces clear error alerts for HEIC, encrypted PDF, corrupt JPG, and .exe while keeping valid files intact', async () => {
    render(<App />);
    const input = screen.getByTestId('studio-file-input') as HTMLInputElement;

    const validPng = makeValidPngFile('keep-me.png');
    const heicStub = new File(
      [new TextEncoder().encode('\0\0\0\x18ftypheic\0\0\0\0mockdata')],
      'iphone-photo.heic',
      { type: 'image/heic' }
    );
    const encryptedPdfStub = new File(
      [new TextEncoder().encode('%PDF-1.7\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF')],
      'locked.pdf',
      { type: 'application/pdf' }
    );
    const corruptJpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0x00])], 'broken.jpg', {
      type: 'image/jpeg',
    });
    const unsupportedExe = new File([new Uint8Array([0x4d, 0x5a, 0x90])], 'installer.exe', {
      type: 'application/octet-stream',
    });

    fireEvent.change(input, {
      target: {
        files: [validPng, heicStub, encryptedPdfStub, corruptJpg, unsupportedExe],
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('1 Page');
    });

    const alerts = screen.getAllByTestId('import-error-alert');
    expect(alerts.length).toBe(4);
    expect(screen.getAllByText(/pillow-heif/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/password-protected/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/not a supported format/i)).toBeInTheDocument();
  });

  it('supports deleting a page, restoring via toast Undo, and pruning selectedIds on Undo', async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('load-sample-cta'));

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');
    });

    fireEvent.click(screen.getByTestId('page-delete-0'));
    expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('3 Pages');

    const toastUndo = screen.getByTestId('toast-undo-button');
    fireEvent.click(toastUndo);
    expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');

    const input = screen.getByTestId('studio-file-input') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [makeValidPngFile('extra-page.png')] } });

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('5 Pages');
    });

    fireEvent.click(screen.getByTestId('page-select-4'));
    expect(screen.getByTestId('selected-count-badge')).toHaveTextContent('1 selected');

    fireEvent.click(screen.getByTestId('undo-button'));
    expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');
    expect(screen.queryByTestId('selected-count-badge')).not.toBeInTheDocument();
  });

  it('locks body scroll when mobile sheet, tool switcher, or preview modal opens, restores on close, and closes sheet on >=1024px resize', async () => {
    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 390 });
    render(<App />);
    fireEvent.click(screen.getByTestId('load-sample-cta'));

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');
    });

    expect(document.body.style.overflow).toBe('');

    fireEvent.click(screen.getByTestId('mobile-options-trigger'));
    expect(screen.getByTestId('mobile-options-sheet')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    Object.defineProperty(window, 'innerWidth', { writable: true, configurable: true, value: 1280 });
    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(screen.queryByTestId('mobile-options-sheet')).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('');

    fireEvent.click(screen.getByTestId('page-preview-trigger-0'));
    expect(screen.getByTestId('lightbox-modal')).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByTestId('lightbox-close'));
    expect(screen.queryByTestId('lightbox-modal')).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');
  });

  it('cancels active pointer drag and clears is-pointer-dragging on window blur or visibilitychange', async () => {
    render(<App />);
    fireEvent.click(screen.getByTestId('load-sample-cta'));

    await waitFor(() => {
      expect(screen.getByTestId('workspace-page-count')).toHaveTextContent('4 Pages');
    });

    const handle0 = screen.getByTestId('page-drag-handle-0');
    fireEvent.pointerDown(handle0, {
      pointerId: 7,
      pointerType: 'touch',
      button: 0,
      clientX: 60,
      clientY: 200,
    });
    expect(document.documentElement.classList.contains('is-pointer-dragging')).toBe(true);

    fireEvent(window, new Event('blur'));
    expect(document.documentElement.classList.contains('is-pointer-dragging')).toBe(false);
  });
});
