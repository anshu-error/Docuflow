import PdfPagePreviews from './PdfPagePreviews';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'Split PDF',
  description: 'Preview pages to identify the ranges you want to split into separate PDFs.',
  command: 'split',
  accept: '.pdf,application/pdf',
  fileHint: 'PDF files only',
  processInBrowser: (files, settings) => processPdfInBrowser('split', files, settings),
  settings: <label className="setting-field"><span>Page ranges</span><input name="pageRanges" type="text" placeholder="e.g. 1-4, 5-8" /><small>Each range becomes a separate PDF. Leave blank for one PDF per page.</small></label>,
  preview: (files, onReadyChange) => <PdfPagePreviews files={files} onReadyChange={onReadyChange} />,
};

export default function SplitSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}