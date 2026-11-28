import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { renderPdfThumbnails, type PdfPageThumbnail } from './pdfRendering';
import ToolWorkspace, { type ToolWorkspaceConfig } from './ToolWorkspace';
import { processPdfInBrowser } from './browserPdfOperations';

function PageOrganizer({
  file,
  onReadyChange,
}: {
  file: File | undefined;
  onReadyChange: (ready: boolean) => void;
}) {
  const [previews, setPreviews] = useState<PdfPageThumbnail[]>([]);
  const [pageOrder, setPageOrder] = useState<number[]>([]);
  const [selectedPage, setSelectedPage] = useState<number | null>(null);
  const [isRendering, setIsRendering] = useState(false);
  const [renderProgress, setRenderProgress] = useState('');
  const [renderError, setRenderError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    setPreviews([]);
    setPageOrder([]);
    setSelectedPage(null);
    setRenderError('');
    setRenderProgress('');

    if (!file) {
      setIsRendering(false);
      onReadyChange(true);
      return;
    }

    setIsRendering(true);
    onReadyChange(false);

    const renderPages = async () => {
      try {
        const renderedPreviews = await renderPdfThumbnails(file, {
          signal: controller.signal,
          onDocumentLoaded: (pageCount) => {
            const initialOrder = Array.from({ length: pageCount }, (_, index) => index + 1);
            setPageOrder(initialOrder);
            setSelectedPage(initialOrder[0] ?? null);
          },
          onProgress: (pages, pageCount) => {
            setPreviews(pages);
            setRenderProgress(`Rendering ${pages.length} of ${pageCount} pages...`);
          },
        });

        if (!cancelled) {
          setPreviews(renderedPreviews);
          setRenderProgress('');
          onReadyChange(true);
        }
      } catch (error) {
        if (!cancelled) {
          console.error('PDF page preview rendering failed:', error);
          setRenderError('Could not render this PDF. Enter the page order manually below.');
          onReadyChange(true);
        }
      } finally {
        if (!cancelled) setIsRendering(false);
      }
    };

    void renderPages();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [file, onReadyChange]);

  const moveSelectedPage = (direction: -1 | 1) => {
    if (selectedPage === null) return;
    setPageOrder((current) => {
      const currentIndex = current.indexOf(selectedPage);
      const destinationIndex = currentIndex + direction;
      if (currentIndex < 0 || destinationIndex < 0 || destinationIndex >= current.length) return current;
      const next = [...current];
      [next[currentIndex], next[destinationIndex]] = [next[destinationIndex], next[currentIndex]];
      return next;
    });
  };

  const selectedIndex = selectedPage === null ? -1 : pageOrder.indexOf(selectedPage);
  const previewByPage = new Map(previews.map((preview) => [preview.pageNumber, preview.imageUrl]));

  if (!file) {
    return <p className="organizer-status">Add a PDF to preview and rearrange its pages.</p>;
  }

  return (
    <div className="pdf-preview">
      {renderError ? (
        <label className="setting-field">
          <span>New page order</span>
          <input name="pageOrder" type="text" placeholder="e.g. 3, 1, 2" required />
          <small>{renderError} List every page number exactly once.</small>
        </label>
      ) : (
        <>
          <input type="hidden" name="pageOrder" value={pageOrder.join(', ')} />
          <div className="organizer-heading">
            <div>
              <strong>Pages in order</strong>
              <small>Select a page, then move it left or right.</small>
            </div>
            <span>{pageOrder.length} PAGES</span>
          </div>
          <div className="organizer-controls">
            <button
              className="button button-outline"
              type="button"
              onClick={() => moveSelectedPage(-1)}
              disabled={selectedIndex <= 0 || isRendering}
              aria-label="Move selected page left"
            >
              <ChevronLeft size={15} /> Move left
            </button>
            <button
              className="button button-outline"
              type="button"
              onClick={() => moveSelectedPage(1)}
              disabled={selectedIndex < 0 || selectedIndex >= pageOrder.length - 1 || isRendering}
              aria-label="Move selected page right"
            >
              Move right <ChevronRight size={15} />
            </button>
          </div>
          {isRendering && <p className="organizer-status" role="status">{renderProgress || 'Preparing page previews...'}</p>}
          <div className="pdf-preview-grid" aria-label="PDF pages in current order">
            {pageOrder.map((pageNumber, index) => (
              <button
                className={`pdf-preview-card ${selectedPage === pageNumber ? 'pdf-preview-card-selected' : ''}`}
                type="button"
                key={pageNumber}
                onClick={() => setSelectedPage(pageNumber)}
                aria-pressed={selectedPage === pageNumber}
                aria-label={`Select page ${pageNumber}, position ${index + 1}`}
              >
                <span className="pdf-preview-image">
                  {previewByPage.has(pageNumber)
                    ? <img src={previewByPage.get(pageNumber)} alt={`Preview of page ${pageNumber}`} />
                    : <span className="pdf-preview-placeholder">Rendering</span>}
                </span>
                <span>PAGE {pageNumber}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

const config: ToolWorkspaceConfig = {
  title: 'Organize PDF pages',
  description: 'Preview every page, then select and move pages left or right.',
  command: 'organize',
  accept: '.pdf,application/pdf',
  fileHint: 'PDF files only',
  processInBrowser: (files, settings) => processPdfInBrowser('organize', files, settings),
  preview: (files, onReadyChange) => <PageOrganizer file={files[0]} onReadyChange={onReadyChange} />,
};

export default function OrganizeSection({ onBack, onSignIn, isAuthenticated = false }: { onBack: () => void; onSignIn: () => void; isAuthenticated?: boolean }) {
  return <ToolWorkspace {...config} onBack={onBack} onSignIn={onSignIn} isAuthenticated={isAuthenticated} />;
}