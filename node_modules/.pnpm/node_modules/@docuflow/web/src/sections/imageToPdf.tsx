import ToolSettings from './ToolSettings';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'Image to PDF',
  description: 'Combine JPG and PNG images into a single PDF document.',
  command: 'image-to-pdf',
  accept: 'image/jpeg,image/png,.jpg,.jpeg,.png',
  multiple: true,
  maximumFiles: 6,
  fileHint: 'JPG or PNG images · select multiple files',
  settings: <ToolSettings name="orientation" label="Page orientation" options={['Portrait', 'Landscape']} help="Choose how images are placed on each page." />,
  processInBrowser: (files, settings) => processPdfInBrowser('image-to-pdf', files, settings),
};

export default function ImageToPdfSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}