import { ArrowUpRight, FileText, LockKeyhole, ShieldCheck, UserRound } from 'lucide-react';

const tools = [
  'Merge PDFs',
  'Compress PDFs',
  'Split PDFs',
  'Organize pages',
  'Extract pages',
  'Images to PDF',
  'PDF to images',
];

export default function DeveloperSection() {
  return (
    <section className="developer-section" id="developers">
      <div className="container">
            <div className="developer-about-heading">
              <div className="section-kicker"><span>$</span> about docuflow</div>
              <h2>Documents, handled with care.</h2>
              <p className="developer-copy">
                DocuFlow is a browser-based PDF workspace for everyday document tasks. It brings
                practical PDF tools and a personal document library together in one focused place.
              </p>
            </div>

            <div className="developer-about-grid">
              <article className="developer-about-card">
                <span className="developer-about-icon"><FileText size={19} /></span>
                <span className="developer-profile-label">THE PROJECT</span>
                <h3>A simpler PDF workflow</h3>
                <p>
                  Merge, compress, split, extract and rearrange PDF pages, or convert between PDFs
                  and common image formats. Choose files, prepare the result, then download it.
                </p>
              </article>

              <article className="developer-about-card">
                <span className="developer-about-icon"><LockKeyhole size={19} /></span>
                <span className="developer-profile-label">PRIVACY BY DESIGN</span>
                <h3>Your files stay yours</h3>
                <p>
                  PDF operations run locally in your browser. Source files are not uploaded for
                  processing. Guest results stay on your device; signed-in users can save finished
                  outputs to their private library.
                </p>
              </article>

              <article className="developer-about-card">
                <span className="developer-about-icon"><ShieldCheck size={19} /></span>
                <span className="developer-profile-label">THE LIBRARY</span>
                <h3>A private place for results</h3>
                <p>
                  Accounts can review recent documents, track storage, download or delete files,
                  and create expiring share links. Library storage is limited to 50 MB per account;
                  saved files are retained for up to three days.
                </p>
              </article>
            </div>

            <div className="developer-about-bottom">
              <div className="developer-about-tools">
                <span className="developer-profile-label">AVAILABLE PDF TOOLS</span>
                <div className="developer-tool-list">
                  {tools.map((tool) => <span key={tool}>{tool}</span>)}
                </div>
                <p className="developer-tech-stack">
                  <span className="developer-profile-label">BUILT WITH</span>
                  React, TypeScript and Vite · Node.js and Express · PostgreSQL and Prisma ·
                  Backblaze B2 object storage
                </p>
              </div>

              <aside className="developer-contact-card">
                <span className="developer-about-icon"><UserRound size={19} /></span>
                <span className="developer-profile-label">THE DEVELOPER</span>
                <h3>Anshu Kumar</h3>
                <a href="mailto:anshuk22291@gmail.com">
                  anshuk22291@gmail.com <ArrowUpRight size={14} />
                </a>
                <small>Questions or feedback about DocuFlow are welcome.</small>
              </aside>
            </div>
      </div>
    </section>
  );
}