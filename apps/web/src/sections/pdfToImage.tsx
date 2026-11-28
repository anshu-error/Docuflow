import ToolSettings from './ToolSettings';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'PDF to images',
  description: 'Prepare pages from a PDF for export as image files.',
  command: 'pdf-to-image',
  accept: '.pdf,application/pdf',
  fileHint: 'PDF files only',
  settings: <ToolSettings name="imageFormat" label="Image format" options={['PNG', 'JPG']} help="Choose the format for exported pages." />,
  processInBrowser: (files, settings) => processPdfInBrowser('pdf-to-image', files, settings),
};

export default function PdfToImageSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}