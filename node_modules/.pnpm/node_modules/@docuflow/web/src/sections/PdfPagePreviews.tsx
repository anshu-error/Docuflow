import { useEffect, useState } from 'react';
import { renderPdfThumbnails, type PdfPageThumbnail } from './pdfRendering';

type PreviewEntry = PdfPageThumbnail & {
  fileIndex: number;
  fileName: string;
};

function PdfPagePreviews({
  files,
  firstPageOnly = false,
  onReadyChange,
}: {
  files: File[];
  firstPageOnly?: boolean;
  onReadyChange: (ready: boolean) => void;
}) {
  const [previews, setPreviews] = useState<PreviewEntry[]>([]);
  const [pageCounts, setPageCounts] = useState<number[]>([]);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [isRendering, setIsRendering] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setPreviews([]);
    setPageCounts([]);
    setProgress('');
    setError('');

    if (files.length === 0) {
      setIsRendering(false);
      onReadyChange(true);
      return () => controller.abort();
    }

    setIsRendering(true);
    onReadyChange(false);

    const renderFiles = async () => {
      try {
        for (const [fileIndex, file] of files.entries()) {
          if (controller.signal.aborted) return;
          setProgress(`Rendering ${fileIndex + 1} of ${files.length}: ${file.name}`);
          await renderPdfThumbnails(file, {
            firstPageOnly,
            signal: controller.signal,
            onDocumentLoaded: (pageCount) => {
              setPageCounts((current) => {
                const next = [...current];
                next[fileIndex] = pageCount;
                return next;
              });
            },
            onProgress: (pages) => {
              setPreviews((current) => [
                ...current.filter((preview) => preview.fileIndex !== fileIndex),
                ...pages.map((page) => ({ ...page, fileIndex, fileName: file.name })),
              ]);
            },
          });
        }

        if (!controller.signal.aborted) {
          setProgress('');
          setIsRendering(false);
          onReadyChange(true);
        }
      } catch (renderError) {
        if (!controller.signal.aborted) {
          console.error('PDF page preview rendering failed:', renderError);
          setError('Page previews could not be rendered. You can still continue with the selected PDF.');
          setProgress('');
          setIsRendering(false);
          onReadyChange(true);
        }
      }
    };

    void renderFiles();
    return () => controller.abort();
  }, [files, firstPageOnly, onReadyChange]);

  if (files.length === 0) {
    return <p className="pdf-preview-status">Add a PDF to see its page previews.</p>;
  }

  return (
    <div className="pdf-preview">
      {error && <p className="pdf-preview-status" role="status">{error}</p>}
      {isRendering && <p className="pdf-preview-status" role="status">{progress || 'Preparing page previews...'}</p>}
      {files.map((file, fileIndex) => {
        const filePages = previews.filter((preview) => preview.fileIndex === fileIndex);
        return (
          <section className="pdf-preview-file" key={`${file.name}-${file.size}-${fileIndex}`}>
            {files.length > 1 && <strong>{fileIndex + 1}. {file.name}</strong>}
            {!firstPageOnly && pageCounts[fileIndex] !== undefined && (
              <span className="pdf-preview-count">{pageCounts[fileIndex]} pages</span>
            )}
            <div className="pdf-preview-grid">
              {filePages.map((page) => (
                <div className="pdf-preview-card" key={page.pageNumber}>
                  <span className="pdf-preview-image">
                    <img src={page.imageUrl} alt={`Page ${page.pageNumber} of ${page.fileName}`} />
                  </span>
                  <span>PAGE {page.pageNumber}{firstPageOnly && pageCounts[fileIndex] ? ` / ${pageCounts[fileIndex]}` : ''}</span>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

export default PdfPagePreviews;
