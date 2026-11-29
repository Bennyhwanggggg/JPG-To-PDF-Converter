import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from '../src/App';

describe('App Interactive Studio Component', () => {
  it('renders privacy badge, toggles dark/light theme, loads sample files, and switches views', async () => {
    render(<App />);

    expect(
      screen.getByTestId('privacy-badge'),
    ).toHaveTextContent('100% Client-Side • Files Never Leave Your Browser');

    const themeBtn = screen.getByTestId('btn-theme-toggle');
    fireEvent.click(themeBtn);
    expect(document.documentElement.dataset.theme).toBeDefined();

    // Load sample files in Organize & Merge mode
    fireEvent.click(screen.getByTestId('hero-load-samples'));

    await waitFor(() => {
      expect(screen.getAllByTestId('page-card').length).toBeGreaterThanOrEqual(4);
    });

    // Switch to Document View and back to Page View
    fireEvent.click(screen.getByTestId('view-documents'));
    expect(screen.getAllByTestId('document-card').length).toBeGreaterThanOrEqual(2);

    fireEvent.click(screen.getByTestId('view-pages'));
    const initialCount = screen.getAllByTestId('page-card').length;

    // Rotate first card CW
    const rotateBtns = screen.getAllByTestId('btn-rotate-cw');
    fireEvent.click(rotateBtns[0]);
    expect(screen.getByTestId('rotation-badge')).toHaveTextContent('90°');

    // Duplicate first card
    fireEvent.click(screen.getAllByTestId('btn-duplicate-page')[0]);
    expect(screen.getAllByTestId('page-card')).toHaveLength(initialCount + 1);
  });

  it('shows friendly error toasts for corrupt files while keeping the studio interactive', async () => {
    render(<App />);

    const fileInput = screen.getByTestId('file-input') as HTMLInputElement;
    const badPdf = new File([new TextEncoder().encode('corrupt-bytes')], 'bad.pdf', {
      type: 'application/pdf',
    });

    fireEvent.change(fileInput, { target: { files: [badPdf] } });

    await waitFor(() => {
      expect(screen.getByTestId('toast-error')).toHaveTextContent(
        'bad.pdf appears corrupt or is not a valid PDF file.',
      );
    });

    // Studio remains interactive across all 4 tabs
    fireEvent.click(screen.getByTestId('tab-pdf-to-images'));
    expect(screen.getByText(/Render PDF Pages to High-DPI/i)).toBeInTheDocument();
  });
});
