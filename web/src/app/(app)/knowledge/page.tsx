import { BookOpen, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { serverApi } from "@/lib/server/session";
import type { DocumentSummary } from "@/lib/types";

import { KnowledgeSearch } from "./search";

export const metadata: Metadata = { title: "Knowledge" };

/** Whether search by meaning can find a document's passages, or only keyword search. */
function searchStatus(d: DocumentSummary): string {
  if (d.embedded === d.passages) return "Searchable by meaning and keywords";
  if (d.embedded === 0) return "Searchable by keywords only";
  return `${d.embedded} of ${d.passages} passages searchable by meaning`;
}

async function DocumentList() {
  const documents = await serverApi<DocumentSummary[]>("/knowledge/documents");
  if (documents.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-border-strong">
        <EmptyState
          icon={BookOpen}
          title="No documents yet"
          description="An administrator imports documents from the command line (app.cli import-documents)."
        />
      </div>
    );
  }
  return (
    <ul className="divide-y rounded-md border bg-background shadow-xs" aria-label="Documents">
      {documents.map((d) => (
        <li key={d.id}>
          <Link
            href={`/knowledge/${encodeURIComponent(d.id)}`}
            className="flex items-center gap-4 px-4 py-3 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/40"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{d.title}</p>
              <p className="text-xs text-muted-foreground">
                <span className="numeric">{d.id}</span>, version {d.version}, {d.passages} passages
              </p>
            </div>
            {d.audience === "engineer" ? <Badge variant="info">Engineers and admins</Badge> : null}
            <p className="hidden text-right text-xs text-muted-foreground sm:block">{searchStatus(d)}</p>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function KnowledgePage() {
  return (
    <PageContainer className="space-y-8">
      <PageHeader
        title="Knowledge"
        description="Search the maintenance documents. Results cite the document and section they come from."
      />
      <KnowledgeSearch />
      <section className="space-y-3" aria-labelledby="documents-heading">
        <div className="space-y-0.5">
          <h2 id="documents-heading" className="text-sm font-semibold">
            Documents
          </h2>
          <p className="text-xs text-muted-foreground">
            Demonstration documents written for ForgeSight. Not from any manufacturer. Not for real maintenance.
          </p>
        </div>
        <Suspense fallback={<Skeleton className="h-16 w-full" aria-busy="true" aria-label="Loading documents" />}>
          <DocumentList />
        </Suspense>
      </section>
    </PageContainer>
  );
}
