import { BookOpen, ChevronRight, FileText, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader, Section } from "@/components/page-header";
import { PageContainer } from "@/components/shell/page-container";
import { EmptyState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { serverApi } from "@/lib/server/session";
import type { DocumentSummary } from "@/lib/types";

import { KnowledgeSearch } from "./search";

export const metadata: Metadata = { title: "Knowledge" };

/** Said only when search by meaning cannot find every section of a document. */
function searchLimit(d: DocumentSummary): string | null {
  if (d.embedded === d.passages) return null;
  if (d.embedded === 0) return "searchable by keywords only";
  return `${d.embedded} of ${d.passages} searchable by meaning`;
}

async function DocumentList() {
  const documents = await serverApi<DocumentSummary[]>("/knowledge/documents");
  if (documents.length === 0) {
    return (
      <div className="panel">
        <EmptyState
          icon={BookOpen}
          title="No documents yet"
          description={
            <>
              An administrator imports them with <code className="code">app.cli import-documents</code>.
            </>
          }
        />
      </div>
    );
  }
  return (
    <ul className="panel divide-y overflow-hidden" aria-label="Documents">
      {documents.map((d) => (
        <li key={d.id}>
          <Link
            href={`/knowledge/${encodeURIComponent(d.id)}`}
            className="group flex items-center gap-4 px-5 py-3.5 transition-colors outline-none hover:bg-subtle focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:ring-inset"
          >
            <FileText
              className="size-4.5 shrink-0 text-muted-foreground transition-colors group-hover:text-brand"
              strokeWidth={1.8}
              aria-hidden
            />
            <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-medium">{d.title}</span>
              {d.audience === "engineer" ? (
                <Badge variant="neutral">
                  <Lock aria-hidden /> Engineers and admins
                </Badge>
              ) : null}
            </span>
            <span className="text-right text-meta text-muted-foreground max-sm:hidden">
              {[`${d.passages} sections`, searchLimit(d)].filter(Boolean).join(", ")}
            </span>
            <ChevronRight
              className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ListSkeleton() {
  return (
    <div className="panel divide-y" aria-busy="true" aria-label="Loading documents">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="px-5 py-4">
          <Skeleton className="h-4 w-64 max-w-full" />
        </div>
      ))}
    </div>
  );
}

export default function KnowledgePage() {
  return (
    <PageContainer className="space-y-10">
      <div className="space-y-6">
        <PageHeader title="Knowledge" description="Ask a question, and read the part of a guide that covers it." />
        <KnowledgeSearch />
      </div>
      <Section
        title="Documents"
        description="Written for this demonstration. Not from any manufacturer, and not for real maintenance."
      >
        <Suspense fallback={<ListSkeleton />}>
          <DocumentList />
        </Suspense>
      </Section>
    </PageContainer>
  );
}
