import PdfPagePreviews from './PdfPagePreviews';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'Merge PDF files',
  description: 'Preview the first page of each PDF, then combine them in the selected order.',
  command: 'merge',
  accept: '.pdf,application/pdf',
  multiple: true,
  minimumFiles: 2,
  maximumFiles: 6,
  fileHint: 'PDF files only · select two or more',
  processInBrowser: (files, settings) => processPdfInBrowser('merge', files, settings),
  preview: (files, onReadyChange) => (
    <PdfPagePreviews files={files} firstPageOnly onReadyChange={onReadyChange} />
  ),
};

export default function MergeSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}