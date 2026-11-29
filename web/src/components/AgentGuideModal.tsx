import React from 'react';
import type { OpenPdfToolSlug } from '../lib/openpdfCatalog';

export interface AgentGuideModalProps {
  open: boolean;
  activeToolSlug: OpenPdfToolSlug | null;
  onClose: () => void;
}

/**
 * Intentionally renders nothing (`null`).
 *
 * OpenPDF keeps its visible human UI 100% free of developer/agent buttons
 * ("Agents" / "Agent API" / "For AI Agents") while running `window.openpdf`,
 * WebMCP (`document.modelContext` / `navigator.modelContext`), `data-agent-*`
 * selectors, `/llms.txt`, `/.well-known/*`, and `/openapi.json` silently in
 * the background.
 */
export const AgentGuideModal: React.FC<AgentGuideModalProps> = () => null;
