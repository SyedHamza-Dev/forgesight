import { ArrowLeft, Info, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PassageText, sectionAnchor } from "@/components/passage-text";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { NotFound, serverApi } from "@/lib/server/session";
import type { DocumentDetail } from "@/lib/types";

export const metadata: Metadata = { title: "Document" };

function DocumentNotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="Document not found"
      description="This document does not exist, or your role cannot read it."
    />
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
    <div className="space-y-6">
      <PageHeader
        title={document.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2">
            <span className="numeric">{document.id}</span>
            <span>version {document.version}, imported</span>
            <Timestamp value={document.imported_at} seconds={false} />
          </span>
        }
        actions={document.audience === "engineer" ? <Badge variant="info">Engineers and admins</Badge> : null}
      />
      <div role="note" className="flex items-start gap-2 rounded-md border border-info/40 bg-info-subtle px-4 py-3 text-sm text-info-text">
        <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>{document.label}</p>
      </div>
      <div className="space-y-3">
        {document.passages.map((p) => (
          <section
            key={p.position}
            id={sectionAnchor(p.section)}
            aria-labelledby={`${sectionAnchor(p.section)}-heading`}
            className="scroll-mt-20 space-y-2 rounded-md border bg-background p-4 target:border-brand target:ring-3 target:ring-brand/20"
          >
            <h2 id={`${sectionAnchor(p.section)}-heading`} className="text-sm font-semibold">
              {p.section}
            </h2>
            <PassageText text={p.text} />
          </section>
        ))}
      </div>
    </div>
  );
}

export default async function DocumentPage({ params }: PageProps<"/knowledge/[id]">) {
  const { id } = await params;
  const documentId = /^[A-Za-z0-9-]{1,20}$/.test(id) ? id : null;
  return (
    <PageContainer className="space-y-4">
      <Link href="/knowledge" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Knowledge
      </Link>
      {documentId === null ? (
        <DocumentNotFound />
      ) : (
        <Suspense
          fallback={
            <div className="space-y-4" aria-busy="true" aria-label="Loading document">
              <Skeleton className="h-12 w-64" />
              <Skeleton className="h-48 w-full" />
            </div>
          }
        >
          <DocumentView id={documentId} />
        </Suspense>
      )}
    </PageContainer>
  );
}
