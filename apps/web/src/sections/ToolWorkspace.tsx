import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Check, FileText, Upload, X } from 'lucide-react';
import { apiFetch, apiRequest, ApiError, type DocumentRecord } from '../api';

export type ToolWorkspaceConfig = {
  title: string;
  description: string;
  command: string;
  accept: string;
  multiple?: boolean;
  minimumFiles?: number;
  maximumFiles?: number;
  fileHint: string;
  settings?: ReactNode;
  privacyNote?: ReactNode;
  processInBrowser: (files: File[], settings: FormData) => Promise<{
    buffer: Uint8Array;
    name: string;
    mimeType: string;
    details?: string;
  }>;
  preview?: (files: File[], onReadyChange: (ready: boolean) => void) => ReactNode;
};

type ToolWorkspaceProps = ToolWorkspaceConfig & {
  onBack: () => void;
  onSignIn: () => void;
  isAuthenticated?: boolean;
};

type ProcessedOutput =
  | { kind: 'guest'; name: string; url: string; details?: string }
  | { kind: 'library'; document: DocumentRecord; details?: string };

function ToolWorkspace({
  title,
  description,
  command,
  accept,
  multiple = false,
  minimumFiles = 1,
  maximumFiles = 6,
  fileHint,
  settings,
  privacyNote,
  processInBrowser,
  preview,
  onBack,
  onSignIn,
  isAuthenticated = false,
}: ToolWorkspaceProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [notice, setNotice] = useState('');
  const [requiresSignIn, setRequiresSignIn] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isPreviewReady, setIsPreviewReady] = useState(true);
  const [result, setResult] = useState<ProcessedOutput | null>(null);

  useEffect(() => {
    if (result?.kind === 'guest') return () => URL.revokeObjectURL(result.url);
  }, [result]);

  const addFiles = (selectedFiles: FileList | null) => {
    if (!selectedFiles) return;
    const incoming = Array.from(selectedFiles);
    const acceptedTypes = accept.split(',').map((type) => type.trim().toLowerCase());
    const validFiles = incoming.filter((file) => acceptedTypes.some((type) =>
      type.startsWith('.')
        ? file.name.toLowerCase().endsWith(type)
        : type.endsWith('/*')
          ? file.type.toLowerCase().startsWith(type.slice(0, -1))
          : file.type.toLowerCase() === type,
    ));
    if (validFiles.length !== incoming.length) {
      setNotice(`Only files matching ${fileHint} can be added.`);
    } else {
      setNotice('');
    }
    if (!multiple && validFiles.length > 1) {
      setNotice('This tool accepts one file at a time.');
    }
    if (validFiles.length === 0) return;
    setResult(null);
    const combined = multiple ? [...files, ...validFiles] : validFiles.slice(0, 1);
    const uniqueFiles = combined.filter((file, index) =>
      combined.findIndex((candidate) => candidate.name === file.name && candidate.size === file.size) === index,
    );
    if (uniqueFiles.length > maximumFiles) {
      setNotice(`This tool accepts up to ${maximumFiles} files.`);
      setFiles(uniqueFiles.slice(0, maximumFiles));
      return;
    }
    setFiles(uniqueFiles);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    addFiles(event.target.files);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    addFiles(event.dataTransfer.files);
  };

  const handleProcess = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNotice('');
    setRequiresSignIn(false);
    setIsProcessing(true);
    const formData = new FormData(event.currentTarget);

    try {
      const processed = await processInBrowser(files, formData);
      const outputBuffer = new ArrayBuffer(processed.buffer.byteLength);
      new Uint8Array(outputBuffer).set(processed.buffer);
      const blob = new Blob([outputBuffer], { type: processed.mimeType });
      if (isAuthenticated) {
        try {
          const saveBody = new FormData();
          saveBody.append('file', blob, processed.name);
          saveBody.append('operation', command);
          const response = await apiFetch('/api/documents/processed', {
            method: 'POST',
            body: saveBody,
          });
          const payload = await response.json() as { document: DocumentRecord };
          setResult({ kind: 'library', document: payload.document, details: processed.details });
          return;
        } catch (error) {
          setRequiresSignIn(error instanceof ApiError && error.status === 401);
          setNotice(
            `Could not save to your library. Your download is still ready. ${
              error instanceof Error ? error.message : 'Please try again.'
            }`,
          );
        }
      }

      setResult({
        kind: 'guest',
        name: processed.name,
        url: URL.createObjectURL(blob),
        details: processed.details,
      });
    } catch (error) {
      setRequiresSignIn(error instanceof ApiError && error.status === 401);
      setNotice(error instanceof Error ? error.message : 'This document could not be processed.');
    } finally {
      setIsProcessing(false);
    }
  };

  const formatSize = (size: number) => {
    if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  };

  const downloadGuestOutput = (output: Extract<ProcessedOutput, { kind: 'guest' }>) => {
    const link = document.createElement('a');
    link.href = output.url;
    link.download = output.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const downloadLibraryOutput = async (document: DocumentRecord) => {
    setIsDownloading(true);
    setNotice('');
    try {
      const { downloadUrl } = await apiRequest<{ downloadUrl: string }>(
        `/api/documents/${document.id}/download-url`,
      );
      window.location.assign(downloadUrl);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'The document could not be downloaded.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <main className="workspace-page">
      <header className="workspace-topbar">
        <button className="workspace-back" type="button" onClick={onBack}>
          <ArrowLeft size={16} /> Back to DocuFlow
        </button>
        <span className="workspace-brand"><span className="brand-mark">&gt;_</span> docuflow</span>
        <span className="workspace-status"><i /> PRIVATE WORKSPACE</span>
      </header>

      <div className="workspace-container">
        <div className="section-kicker"><span>$</span> docuflow run ./{command}</div>
        <div className="workspace-heading">
          <div>
            <h1>{title}</h1>
            <p>{description}</p>
          </div>
          <span className="workspace-step">STEP 01 <i /> ADD FILES</span>
        </div>

        <form className="workspace-layout" onSubmit={handleProcess}>
          <section className="workspace-panel">
            <h2><span>01</span> Choose your files</h2>
            <div
              className={`upload-zone ${isDragging ? 'upload-zone-active' : ''}`}
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
            >
              <span className="upload-icon"><Upload size={20} /></span>
              <strong>Drop files here</strong>
              <p>or choose from your device</p>
              <button className="button button-outline" type="button" onClick={() => inputRef.current?.click()}>
                browse files
              </button>
              <small>{fileHint}</small>
              <input ref={inputRef} type="file" accept={accept} multiple={multiple} onChange={handleFileChange} hidden />
            </div>

            {files.length > 0 && (
              <div className="selected-files" aria-live="polite">
                <div className="selected-files-heading">
                  <span>SELECTED FILES</span><span>{files.length} / {multiple ? maximumFiles : '1'}</span>
                </div>
                {files.length < minimumFiles && <p className="file-requirement">Select at least {minimumFiles} files to continue.</p>}
                {files.map((file, index) => (
                  <div className="selected-file" key={`${file.name}-${file.size}-${index}`}>
                    <span className="selected-file-icon"><FileText size={17} /></span>
                    <span className="selected-file-details"><strong>{file.name}</strong><small>{formatSize(file.size)}</small></span>
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                    >
                      <X size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {preview && preview(files, setIsPreviewReady)}
          </section>

          <aside className="workspace-panel workspace-options">
            <h2><span>02</span> Output settings</h2>
            <div className="workspace-settings">
              {settings ?? <p className="settings-default">Your files will be prepared for {title.toLowerCase()}.</p>}
            </div>
            <div className="privacy-note">
              <Check size={15} />
              <span>{privacyNote ?? 'Files stay on your device while processing. Only the finished output is uploaded when you save it to your library.'}</span>
            </div>
            <button
              className="button button-acid workspace-submit"
              type="submit"
              disabled={files.length < minimumFiles || isProcessing || !isPreviewReady}
            >
              {isProcessing ? 'processing...' : !isPreviewReady ? 'rendering pages...' : `prepare ${command}`}
            </button>
            {notice && <p className="workspace-notice" role="status">{notice}</p>}
            {requiresSignIn && (
              <button className="workspace-signin-link" type="button" onClick={onSignIn}>sign in to continue</button>
            )}
            {result && (
              <div className="workspace-result" role="status">
                <strong>{result.kind === 'library' ? 'Saved to your library' : 'Your file is ready'}</strong>
                <span>{result.kind === 'library' ? result.document.name : result.name}</span>
                {result.details && <small>{result.details}</small>}
                {result.kind === 'library' ? (
                  <button
                    className="button button-outline"
                    type="button"
                    disabled={isDownloading}
                    onClick={() => void downloadLibraryOutput(result.document)}
                  >
                    {isDownloading ? 'preparing download...' : 'download result'}
                  </button>
                ) : (
                  <a
                    className="button button-outline"
                    href={result.url}
                    download={result.name}
                    onClick={(event) => {
                      event.preventDefault();
                      downloadGuestOutput(result);
                    }}
                  >
                    download result
                  </a>
                )}
              </div>
            )}
          </aside>
        </form>
      </div>
    </main>
  );
}

export default ToolWorkspace;
