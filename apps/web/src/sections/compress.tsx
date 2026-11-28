import { useState } from 'react';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

const config: ToolWorkspaceConfig = {
  title: 'Compress PDF',
  description: 'Reduce PDF file size privately in your browser.',
  command: 'compress',
  accept: '.pdf,application/pdf',
  fileHint: 'PDF files only',
  settings: <CompressionSettings />,
  privacyNote:
    'Compression runs in your browser. Only the finished PDF is uploaded when you are signed in.',
  processInBrowser: (files, settings) => processPdfInBrowser('compress', files, settings),
};

function CompressionSettings() {
  const [level, setLevel] = useState(50);

  return (
    <label className="setting-field">
      <span className="compression-setting-heading">
        <span>Compression level</span>
        <output>{level}%</output>
      </span>
      <input
        className="setting-range"
        type="range"
        name="compressionLevel"
        min="0"
        max="100"
        step="1"
        value={level}
        onChange={(event) => setLevel(Number(event.target.value))}
        aria-label="Compression level"
      />
      <small>
        Higher levels apply stronger image compression. The first use downloads
        the browser compression engine.
      </small>
    </label>
  );
}

export default function CompressSection({
  onBack,
  onSignIn,
  isAuthenticated = false,
}: {
  onBack: () => void;
  onSignIn: () => void;
  isAuthenticated?: boolean;
}) {
  return (
    <ToolWorkspace
      {...config}
      onBack={onBack}
      onSignIn={onSignIn}
      isAuthenticated={isAuthenticated}
    />
  );
}
