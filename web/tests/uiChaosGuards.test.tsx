import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { sanitizeHtmlForPreview } from '../src/components/StandaloneToolsWorkspace';
import { sanitizeOutputStem } from '../src/lib/pageRanges';
import { stampPageNumbers, stampWatermark, toRomanNumeral } from '../src/lib/pdfCropRotateStamp';
import { validateOpenablePdfFile } from '../src/lib/pdfEngine';
import { convertHtmlToPdfBytes } from '../src/lib/pdfScanHtmlCompare';

describe('UI Chaos & Resilience Guards (ErrorBoundary, XSS Sanitizer, Entity/NaN Clamping & Malformed PDF Rejection)', () => {
  it('ErrorBoundary catches unexpected render crashes and recovers in one click via Reset Workspace', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const CrashableChild: React.FC<{ crash: boolean }> = ({ crash }) => {
        if (crash) {
          throw new Error('Simulated child studio fault');
        }
        return <div data-testid="healthy-child">Workspace Healthy</div>;
      };

      const Wrapper: React.FC = () => {
        const [shouldCrash, setShouldCrash] = useState(true);
        return (
          <ErrorBoundary onReset={() => setShouldCrash(false)}>
            <CrashableChild crash={shouldCrash} />
          </ErrorBoundary>
        );
      };

      render(<Wrapper />);
      expect(screen.getByTestId('error-boundary-fallback')).toBeInTheDocument();
      expect(screen.getByTestId('error-boundary-message')).toHaveTextContent(
        'Simulated child studio fault'
      );

      fireEvent.click(screen.getByTestId('error-boundary-reset'));
      expect(screen.queryByTestId('error-boundary-fallback')).not.toBeInTheDocument();
      expect(screen.getByTestId('healthy-child')).toHaveTextContent('Workspace Healthy');
    } finally {
      spy.mockRestore();
    }
  });

  it('sanitizeHtmlForPreview strips scripts, slash-delimited on* attributes, javascript:/data:text/html URIs, external img src, and enforces CSP', () => {
    const hostileHtml = [
      '<h1>Preview Title</h1>',
      '<script>window.__xss = 1;</script>',
      '<svg/onload="window.__xss=1"><circle cx="10" cy="10" r="5"/></svg>',
      '<img src="x" onerror="window.__xss=1">',
      '<img src="https://evil.example/beacon.png">',
      '<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==">',
      '<a href="jav&#x09;ascript:window.__xss=1">Bad Link</a>',
      '<a href="data:text/html,<script>alert(1)</script>">Bad Data Link</a>',
      '<iframe srcdoc="<script>window.parent.__xss=1</script>"></iframe>',
      '<style>@import "https://evil.example/x.css"; body { background: url(https://evil.example/bg.png); }</style>',
    ].join('\n');

    const out = sanitizeHtmlForPreview(hostileHtml);

    expect(out).toContain("Content-Security-Policy");
    expect(out).toContain("default-src 'none'");
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<iframe');
    expect(out).not.toMatch(/onload\s*=/i);
    expect(out).not.toMatch(/onerror\s*=/i);
    expect(out).not.toMatch(/javascript:/i);
    expect(out).not.toContain('evil.example');
    expect(out).toContain('data:image/png;base64,');
    expect(out).toContain('Preview Title');
  });

  it('convertHtmlToPdfBytes survives out-of-range HTML numeric entities, NaN/Infinity margins, and 10,000-char inputs in both DOMParser and fallback tokenizer', async () => {
    const payload =
      '<h1>Entity &amp; Overflow Fuzz</h1>' +
      '<p>&#0; &#999999999; &#xFFFFFFFF; &#55296; <script>window.__xss=1</script></p>' +
      `<ol start="1e308"><li>${'A'.repeat(10_000)}</li></ol>`;

    const pdfBytes = await convertHtmlToPdfBytes(payload, {
      marginPt: Number.NaN,
    });
    const parsed = await PDFDocument.load(pdfBytes);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(2);

    // Also test the regex fallback tokenizer when DOMParser is absent
    const origDomParser = globalThis.DOMParser;
    try {
      // @ts-expect-error testing non-DOMParser fallback branch
      globalThis.DOMParser = undefined;
      const fallbackBytes = await convertHtmlToPdfBytes(
        '<p>&#0; &#999999999; &#x110000; &#xFFFFFFFF; Safe Text</p>',
        { marginPt: Infinity }
      );
      const parsedFallback = await PDFDocument.load(fallbackBytes);
      expect(parsedFallback.getPageCount()).toBe(1);
    } finally {
      globalThis.DOMParser = origDomParser;
    }
  });

  it('clamps NaN, negative, and Infinity numeric parameters in stampPageNumbers, stampWatermark, toRomanNumeral, and sanitizeOutputStem', async () => {
    const baseDoc = await PDFDocument.create();
    baseDoc.addPage([595.28, 841.89]);
    const baseBytes = new Uint8Array(await baseDoc.save());

    expect(toRomanNumeral(Number.NaN)).toBe('I');
    expect(toRomanNumeral(-99999)).toBe('I');
    expect(toRomanNumeral(Infinity)).toBe('I');
    expect(toRomanNumeral(999999)).toBe('MMMCMXCIX');

    const numbered = await stampPageNumbers(baseBytes, {
      startPage: Number.NaN,
      startNumber: Infinity,
      fontSize: -99999,
      marginPt: Infinity,
      format: 'roman-upper',
    });
    expect((await PDFDocument.load(numbered)).getPageCount()).toBe(1);

    const watermarked = await stampWatermark(baseBytes, {
      text: 'W'.repeat(10_000),
      opacity: Number.NaN,
      rotationDeg: Infinity,
      fontSize: -99999,
      marginPt: Number.NaN,
      placement: 'tile',
    });
    expect((await PDFDocument.load(watermarked)).getPageCount()).toBe(1);

    expect(sanitizeOutputStem('<img src=x onerror=window.__xss=1>.pdf')).toBe(
      'img-src=x-onerror=window.__xss=1'
    );
    expect(sanitizeOutputStem('../../etc/passwd.pdf')).toBe('etc-passwd');
    expect(sanitizeOutputStem('x'.repeat(10_000)).length).toBeLessThanOrEqual(120);
  });

  it('validateOpenablePdfFile cleanly rejects 0-byte, plain-text, truncated, encrypted, and non-PDF files', async () => {
    const zeroPdf = new File([new Uint8Array(0)], 'empty.pdf', { type: 'application/pdf' });
    await expect(validateOpenablePdfFile(zeroPdf)).rejects.toThrow(/empty/i);

    const htmlAsPdf = new File(['<html><body>not a pdf</body></html>'], 'fake.pdf', {
      type: 'application/pdf',
    });
    await expect(validateOpenablePdfFile(htmlAsPdf)).rejects.toThrow(/%PDF-|corrupt|decoded/i);

    const truncatedPdf = new File(['%PDF-1.4\n1 0 obj\n<< /Type /Catalog'], 'half.pdf', {
      type: 'application/pdf',
    });
    await expect(validateOpenablePdfFile(truncatedPdf)).rejects.toThrow(/corrupt|unreadable|damaged/i);

    const encryptedPdf = new File(
      ['%PDF-1.4\n1 0 obj << /Encrypt 2 0 R >> endobj\n%%EOF'],
      'secret.pdf',
      { type: 'application/pdf' }
    );
    await expect(validateOpenablePdfFile(encryptedPdf)).rejects.toThrow(/password-protected|encrypted/i);

    const exeFile = new File([new Uint8Array([0x4d, 0x5a, 0x90, 0x00])], 'setup.exe', {
      type: 'application/octet-stream',
    });
    await expect(validateOpenablePdfFile(exeFile)).rejects.toThrow(/not a supported format/i);
  });
});
