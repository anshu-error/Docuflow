import PdfPagePreviews from './PdfPagePreviews';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'Extract PDF pages',
  description: 'Preview the pages, then enter the page numbers or ranges to keep.',
  command: 'extract',
  accept: '.pdf,application/pdf',
  fileHint: 'PDF files only',
  processInBrowser: (files, settings) => processPdfInBrowser('extract', files, settings),
  settings: <label className="setting-field"><span>Pages to extract</span><input name="pageRanges" type="text" placeholder="e.g. 1-3, 5" /><small>Enter page numbers or ranges.</small></label>,
  preview: (files, onReadyChange) => <PdfPagePreviews files={files} onReadyChange={onReadyChange} />,
};

export default function ExtractSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}