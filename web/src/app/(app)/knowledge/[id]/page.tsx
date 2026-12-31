import { Info, Lock, SearchX } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PassageText, sectionAnchor } from "@/components/passage-text";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { When } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { NotFound, serverApi } from "@/lib/server/session";
import type { DocumentDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Document" };

const BACK = { href: "/knowledge", label: "Knowledge" };

function DocumentNotFound() {
  return (
    <div className="panel">
      <EmptyState
        icon={SearchX}
        title="Document not found"
        description="This document does not exist, or your role cannot read it."
      />
    </div>
  );
}

async function DocumentView({ id }: { id: string }) {
  let document: DocumentDetail;
  try {
    document = await serverApi<DocumentDetail>(`/knowledge/documents/${encodeURIComponent(id)}`);
  } catch (error) {
    if (error instanceof NotFound) return <DocumentNotFound />;
    throw error;
  }
  return (
    <div className="space-y-7">
      <PageHeader
        back={BACK}
        title={document.title}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span>
              <span className="code">{document.id}</span>, version {document.version}, imported{" "}
              <When value={document.imported_at} />
            </span>
            {document.audience === "engineer" ? (
              <Badge variant="neutral">
                <Lock aria-hidden /> Engineers and admins
              </Badge>
            ) : null}
          </span>
        }
      />
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <article className="panel p-2">
          {document.passages.map((p) => (
            // The section a link points to is lit, so the eye lands on it.
            <section
              key={p.position}
              id={sectionAnchor(p.section)}
              aria-labelledby={`${sectionAnchor(p.section)}-heading`}
              className="scroll-mt-20 space-y-3 rounded-lg px-5 py-5 transition-colors target:bg-brand-subtle target:shadow-[inset_3px_0_0_var(--brand)] sm:px-7"
            >
              <h2 id={`${sectionAnchor(p.section)}-heading`} className="display text-lg leading-snug font-semibold">
                {p.section}
              </h2>
              <PassageText text={p.text} className="max-w-[68ch] text-[0.9375rem]" />
            </section>
          ))}
        </article>
        <aside className="space-y-6 max-lg:order-first lg:sticky lg:top-9">
          <p role="note" className="flex items-start gap-2 text-meta text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
            {document.label}
          </p>
          <nav aria-label="Sections" className="max-lg:hidden">
            <ul className="border-l">
              {document.passages.map((p) => (
                <li key={p.position}>
                  <a
                    href={`#${sectionAnchor(p.section)}`}
                    className="-ml-px block border-l border-transparent py-1.5 pl-4 text-meta text-muted-foreground transition-colors outline-none hover:border-brand hover:text-foreground focus-visible:border-brand focus-visible:text-foreground"
                  >
                    {p.section}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-7" aria-busy="true" aria-label="Loading document">
      <div className="space-y-3">
        <Skeleton className="h-4 w-20" />
        <Skeleton className="h-8 w-80 max-w-full" />
        <Skeleton className="h-4 w-56" />
      </div>
      <Skeleton className="h-96 rounded-xl lg:mr-[17.5rem]" />
    </div>
  );
}

export default async function DocumentPage({ params }: PageProps<"/knowledge/[id]">) {
  const { id } = await params;
  const documentId = /^[A-Za-z0-9-]{1,20}$/.test(id) ? id : null;
  return (
    <PageContainer>
      {documentId === null ? (
        <DocumentNotFound />
      ) : (
        <Suspense fallback={<DetailSkeleton />}>
          <DocumentView id={documentId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
