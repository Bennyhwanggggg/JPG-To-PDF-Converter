import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, ExternalLink, Terminal, X } from 'lucide-react';
import { OPENPDF_SITE_ORIGIN, type OpenPdfToolSlug } from '../lib/openpdfCatalog';

interface AgentGuideModalProps {
  open: boolean;
  activeToolSlug: OpenPdfToolSlug | null;
  onClose: () => void;
}

interface CodeBlockCardProps {
  label: string;
  code: string;
  testId: string;
}

const CodeBlockCard: React.FC<CodeBlockCardProps> = ({ label, code, testId }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API may be blocked in unprivileged headless contexts
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200/90 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-950/70">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">{label}</span>
        <button
          type="button"
          data-testid={testId}
          onClick={() => void handleCopy()}
          aria-label={`Copy ${label}`}
          className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-xl bg-slate-900 p-3 font-mono text-[11px] leading-relaxed text-slate-100">
        <code>{code}</code>
      </pre>
    </div>
  );
};

export const AgentGuideModal: React.FC<AgentGuideModalProps> = ({
  open,
  activeToolSlug,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const sampleSlug = activeToolSlug ?? 'compress-pdf';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    } else if (dialog.open) {
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }
  }, [open]);

  const handleDialogClick = (event: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog || event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    const inside =
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height &&
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width;
    if (!inside) {
      onClose();
    }
  };

  const sdkSnippet = `// 100% client-side in-memory execution (zero server uploads)
const tools = window.openpdf.listTools();
const layout = await window.openpdf.inspectPdf(pdfBytes);
const result = await window.openpdf.run('${sampleSlug}', {
  file: pdfBytes,
  level: 'recommended',
});`;

  const playwrightSnippet = `await page.goto('${OPENPDF_SITE_ORIGIN}/${sampleSlug}/?sample=1');
await page.locator('[data-agent-action="export"]').first().click();`;

  const cliSnippet = `pip install -e .
imgpdf merge part1.pdf part2.pdf -o merged.pdf
imgpdf pdf2img input.pdf --format png --dpi 300 -o ./pages/`;

  return (
    <dialog
      ref={dialogRef}
      id="openpdf-agent-guide-dialog"
      data-testid="agent-guide-modal"
      closedby="any"
      aria-labelledby="agent-guide-title"
      onClose={onClose}
      onClick={handleDialogClick}
      className="m-auto max-h-[88dvh] w-[calc(100%-1.25rem)] max-w-2xl overflow-y-auto rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
    >
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200/90 bg-white/95 px-4 py-3.5 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-600/10 text-rose-600 dark:bg-rose-500/20 dark:text-rose-300">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="agent-guide-title" className="truncate text-base font-bold sm:text-lg">
              OpenPDF for AI Agents &amp; Developers
            </h2>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              Is Agentic Ready · window.openpdf SDK · WebMCP · Zero Server Uploads
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="agent-guide-close"
          onClick={onClose}
          aria-label="Close AI Agent guide"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'llms.txt', href: '/llms.txt' },
            { label: 'llms-full.txt', href: '/llms-full.txt' },
            { label: 'agent-tools.json', href: '/agent-tools.json' },
            { label: 'openapi.json', href: '/openapi.json' },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-[44px] items-center justify-between gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-[11px] font-semibold text-slate-800 transition hover:border-rose-300 hover:bg-rose-50/50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:border-rose-700"
            >
              <span className="truncate font-mono">{item.label}</span>
              <ExternalLink className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </a>
          ))}
        </div>

        <CodeBlockCard
          label="1. LLM Discovery Index (llms.txt)"
          code={`${OPENPDF_SITE_ORIGIN}/llms.txt`}
          testId="copy-llms-url"
        />

        <CodeBlockCard
          label="2. Headless In-Browser Agent SDK (window.openpdf)"
          code={sdkSnippet}
          testId="copy-sdk-snippet"
        />

        <CodeBlockCard
          label="3. URL Deep-Link + Deterministic Playwright Selectors (data-agent-*)"
          code={playwrightSnippet}
          testId="copy-playwright-snippet"
        />

        <CodeBlockCard
          label="4. Companion Python CLI (imgpdf)"
          code={cliSnippet}
          testId="copy-cli-snippet"
        />

        <div className="flex items-start gap-2.5 rounded-2xl border border-emerald-200 bg-emerald-50/80 p-3.5 text-xs text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <p>
            <strong>WebMCP Active:</strong> On browsers supporting{' '}
            <code className="font-mono">document.modelContext</code> or{' '}
            <code className="font-mono">navigator.modelContext</code>, all 17{' '}
            <code className="font-mono">openpdf_*</code> tools and{' '}
            <code className="font-mono">openpdf_inspect_pdf</code> are registered automatically.
            Every page also serves a clean Markdown twin at{' '}
            <code className="font-mono">/&lt;tool-slug&gt;/index.md</code>.
          </p>
        </div>
      </div>
    </dialog>
  );
};
