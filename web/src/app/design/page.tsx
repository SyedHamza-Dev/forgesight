import {
  Activity,
  BellRing,
  Boxes,
  Loader2,
  MoreHorizontal,
  Plus,
  ScrollText,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { Wordmark } from "@/components/brand-mark";
import { PageHeader } from "@/components/page-header";
import { Reading } from "@/components/reading";
import { NavItem, NavSection } from "@/components/shell/nav";
import { EmptyState, ErrorState, ForbiddenState } from "@/components/states";
import { Timestamp } from "@/components/timestamp";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

import { ChartDemos } from "./chart-demos";
import { MachineCheckbox, OverlayDemos, RoleSelect } from "./demos";

export const metadata: Metadata = { title: "Design system" };

const SECTIONS = [
  "Colour",
  "Typography",
  "Space, corners, elevation",
  "Buttons",
  "Form controls",
  "Badges",
  "Table",
  "Navigation",
  "States",
  "Overlays",
  "Data and evidence",
  "Charts",
] as const;

function Section({
  index,
  title,
  note,
  children,
}: {
  index: number;
  title: (typeof SECTIONS)[number];
  note?: string;
  children: ReactNode;
}) {
  return (
    <section id={`s${index}`} className="scroll-mt-6 space-y-5 border-t pt-8">
      <div className="flex items-baseline gap-3">
        <span className="numeric text-xs text-muted-foreground">{String(index).padStart(2, "0")}</span>
        <div className="space-y-1">
          <h2 className="text-base font-semibold tracking-tight">{title}</h2>
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

function Swatch({ token, label }: { token: string; label?: string }) {
  return (
    <div className="space-y-1.5">
      <div
        className="h-10 rounded-sm ring-1 ring-black/5 ring-inset"
        style={{ background: `var(--${token})` }}
      />
      <p className="text-xs font-medium">{label ?? token}</p>
      <p className="numeric text-[11px] text-muted-foreground">--{token}</p>
    </div>
  );
}

function SwatchGroup({ title, tokens }: { title: string; tokens: string[] }) {
  return (
    <div className="space-y-3">
      <p className="text-xs font-medium text-muted-foreground">{title}</p>
      <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-9">
        {tokens.map((t) => (
          <Swatch key={t} token={t} />
        ))}
      </div>
    </div>
  );
}

function Frame({ label, children, className }: { label?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-md border bg-background", className)}>
      {label ? (
        <p className="border-b bg-subtle px-3 py-1.5 text-xs text-muted-foreground">{label}</p>
      ) : null}
      {children}
    </div>
  );
}

const TYPE_SCALE = [
  { name: "Display", spec: "30 / 600", className: "text-3xl font-semibold tracking-tight", sample: "Maintenance investigation" },
  { name: "Title", spec: "24 / 600", className: "text-2xl font-semibold tracking-tight", sample: "Air compressor" },
  { name: "Page title", spec: "20 / 600", className: "text-xl font-semibold tracking-tight", sample: "Users" },
  { name: "Section", spec: "16 / 600", className: "text-base font-semibold tracking-tight", sample: "Machine assignments" },
  { name: "Body", spec: "14 / 400", className: "text-sm", sample: "Readings are replayed from a public dataset recorded in 2020." },
  { name: "Meta", spec: "13 / 400", className: "text-meta text-muted-foreground", sample: "Last event 2020-06-05 10:00:00 UTC" },
  { name: "Caption", spec: "12 / 500", className: "text-xs font-medium text-muted-foreground", sample: "Role" },
  { name: "Numeric", spec: "Mono 14", className: "numeric text-sm whitespace-pre", sample: "8.92 bar    63.4 °C    4.71 A" },
];

const SAMPLE_USERS = [
  { name: "Admin", email: "admin@example.com", role: "admin", machines: [] as string[], active: true, created: "2026-12-25T14:52:10Z" },
  { name: "Engineer", email: "engineer@example.com", role: "engineer", machines: ["compressor-001"], active: true, created: "2026-12-25T15:30:02Z" },
  { name: "Operator", email: "operator@example.com", role: "operator", machines: ["compressor-001"], active: false, created: "2026-12-25T15:41:47Z" },
];

const ROLE_TONE = { admin: "brand", engineer: "info", operator: "neutral" } as const;

export default function DesignSystemPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-10 lg:px-10">
      <PageHeader
        title="Design system"
        description="Tokens and components that every ForgeSight screen is built from. Development only; sample values are for layout."
        actions={<Wordmark className="text-sm" />}
      />

      <nav aria-label="Sections" className="flex flex-wrap gap-x-4 gap-y-1 py-5 text-meta text-muted-foreground">
        {SECTIONS.map((s, i) => (
          <a key={s} href={`#s${i + 1}`} className="hover:text-foreground">
            <span className="numeric mr-1 text-xs">{String(i + 1).padStart(2, "0")}</span>
            {s}
          </a>
        ))}
      </nav>

      <div className="space-y-12">
        <Section index={1} title="Colour" note="Cool neutrals carry the interface. Teal marks focus, selection and links. Status colours describe status and nothing else.">
          <SwatchGroup title="Neutrals" tokens={["background", "subtle", "muted", "accent", "border", "border-strong", "muted-foreground", "foreground", "primary"]} />
          <SwatchGroup title="Brand" tokens={["brand-subtle", "brand", "brand-text", "ring"]} />
          <SwatchGroup title="Status: subtle / solid / text" tokens={["ok-subtle", "ok", "ok-text", "warning-subtle", "warning", "warning-text", "critical-subtle", "critical", "critical-text"]} />
          <SwatchGroup title="Information and AI-generated content" tokens={["info-subtle", "info", "info-text", "generated-subtle", "generated", "generated-text"]} />
        </Section>

        <Section index={2} title="Typography" note="IBM Plex Sans for text, IBM Plex Mono with tabular figures for readings, IDs and times. Body text is 14px.">
          <Frame>
            <dl className="divide-y">
              {TYPE_SCALE.map((t) => (
                <div key={t.name} className="grid grid-cols-[8rem_5rem_1fr] items-baseline gap-4 px-4 py-3">
                  <dt className="text-xs font-medium">{t.name}</dt>
                  <dd className="numeric text-xs text-muted-foreground">{t.spec}</dd>
                  <dd className={cn("truncate", t.className)}>{t.sample}</dd>
                </div>
              ))}
            </dl>
          </Frame>
        </Section>

        <Section index={3} title="Space, corners, elevation" note="A 4px grid. Corners stop at 8px. Only floating layers cast a shadow.">
          <div className="grid gap-6 lg:grid-cols-3">
            <Frame label="Spacing (px)" className="p-0">
              <div className="space-y-2 p-4">
                {[4, 8, 12, 16, 24, 32, 48].map((n) => (
                  <div key={n} className="flex items-center gap-3">
                    <span className="numeric w-6 text-right text-xs text-muted-foreground">{n}</span>
                    <div className="h-2 rounded-xs bg-brand/70" style={{ width: n * 3 }} />
                  </div>
                ))}
              </div>
            </Frame>
            <Frame label="Corner radius">
              <div className="grid grid-cols-4 gap-3 p-4">
                {[
                  ["xs", "3", "rounded-xs"],
                  ["sm", "4", "rounded-sm"],
                  ["md", "6", "rounded-md"],
                  ["xl", "8", "rounded-xl"],
                ].map(([name, px, cls]) => (
                  <div key={name} className="space-y-1.5 text-center">
                    <div className={cn("mx-auto size-12 border-2 border-border-strong bg-subtle", cls)} />
                    <p className="numeric text-xs text-muted-foreground">{px}px</p>
                  </div>
                ))}
              </div>
            </Frame>
            <Frame label="Elevation" className="flex flex-col [&>div]:flex-1">
              <div className="grid h-full grid-cols-3 content-start gap-4 bg-subtle p-4">
                {[
                  ["Flat", "border"],
                  ["Menu", "shadow-md"],
                  ["Dialog", "shadow-lg"],
                ].map(([name, cls]) => (
                  <div key={name} className={cn("flex h-16 items-end rounded-md bg-background p-2 text-xs text-muted-foreground", cls)}>
                    {name}
                  </div>
                ))}
              </div>
            </Frame>
          </div>
        </Section>

        <Section index={4} title="Buttons" note="One primary action per view. Destructive actions are solid only inside a confirmation.">
          <Frame>
            <div className="space-y-5 p-5">
              <div className="flex flex-wrap items-center gap-2">
                <Button><Plus /> New user</Button>
                <Button variant="outline">Outline</Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="destructive-subtle">Disable</Button>
                <Button variant="destructive">Delete permanently</Button>
                <Button variant="link">Link</Button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button size="sm">Small</Button>
                <Button>Default</Button>
                <Button size="lg">Large</Button>
                <Button variant="outline" size="icon" aria-label="Search"><Search /></Button>
                <Button disabled>Disabled</Button>
                <Button disabled><Loader2 className="animate-spin" /> Saving</Button>
              </div>
            </div>
          </Frame>
        </Section>

        <Section index={5} title="Form controls" note="Labels sit above fields. Errors say what to do, next to the field.">
          <Frame>
            <div className="grid gap-6 p-5 md:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="d-email">Email</Label>
                <Input id="d-email" type="email" placeholder="name@example.com" />
                <p className="text-xs text-muted-foreground">Used to sign in.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="d-password">Password</Label>
                <Input id="d-password" type="password" defaultValue="short" aria-invalid aria-describedby="d-password-error" />
                <p id="d-password-error" className="text-xs text-critical-text">Use 12 to 128 characters.</p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="d-role">Role</Label>
                <RoleSelect id="d-role" />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="d-disabled">Disabled field</Label>
                <Input id="d-disabled" disabled defaultValue="compressor-001" />
              </div>
              <div className="grid gap-2">
                <p className="text-sm font-medium">Assigned machines</p>
                <MachineCheckbox />
              </div>
            </div>
          </Frame>
        </Section>

        <Section index={6} title="Badges" note="Tags, not pills. Each tone keeps one meaning across the product.">
          <Frame>
            <dl className="divide-y">
              {[
                ["Role", <><Badge variant="neutral">Operator</Badge><Badge variant="info">Engineer</Badge><Badge variant="brand">Admin</Badge></>],
                ["Account", <><Badge variant="ok"><span className="size-1.5 rounded-full bg-ok" />Active</Badge><Badge variant="neutral"><span className="size-1.5 rounded-full bg-muted-foreground/60" />Disabled</Badge></>],
                ["Audit outcome", <><Badge variant="ok">allowed</Badge><Badge variant="critical">denied</Badge><Badge variant="warning">failed</Badge></>],
                ["Alert severity (M3)", <><Badge variant="info">Info</Badge><Badge variant="warning">Warning</Badge><Badge variant="critical">Critical</Badge></>],
                ["AI output (M5)", <><Badge variant="generated"><Sparkles />Generated, not verified</Badge></>],
              ].map(([label, badges]) => (
                <div key={label as string} className="grid grid-cols-[10rem_1fr] items-center gap-4 px-4 py-3">
                  <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
                  <dd className="flex flex-wrap gap-2">{badges}</dd>
                </div>
              ))}
            </dl>
          </Frame>
        </Section>

        <Section index={7} title="Table" note="36px header, 40px rows. Identifiers and times in mono. Row actions at the end.">
          <Frame>
            <Table>
              <TableCaption className="mb-3 text-xs">Sample rows for layout only.</TableCaption>
              <TableHeader>
                <TableRow>
                  <TableHead>User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Machines</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                  <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {SAMPLE_USERS.map((u) => (
                  <TableRow key={u.email}>
                    <TableCell>
                      <p className="font-medium">{u.name}</p>
                      <p className="text-xs text-muted-foreground">{u.email}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant={ROLE_TONE[u.role as keyof typeof ROLE_TONE]} className="capitalize">{u.role}</Badge>
                    </TableCell>
                    <TableCell className="numeric text-meta">
                      {u.machines.length ? u.machines.join(", ") : <span className="text-muted-foreground">All (admin)</span>}
                    </TableCell>
                    <TableCell>
                      {u.active ? (
                        <Badge variant="ok"><span className="size-1.5 rounded-full bg-ok" />Active</Badge>
                      ) : (
                        <Badge variant="neutral"><span className="size-1.5 rounded-full bg-muted-foreground/60" />Disabled</Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground"><Timestamp value={u.created} seconds={false} /></TableCell>
                    <TableCell>
                      <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${u.name}`}><MoreHorizontal /></Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Frame>
        </Section>

        <Section index={8} title="Navigation" note="Sidebar groups by job. People only see sections their role can use; the server enforces it regardless.">
          <Frame className="grid min-h-80 grid-cols-[14.5rem_1fr]">
            <aside className="flex flex-col gap-6 border-r bg-subtle p-3">
              <Wordmark className="px-2 pt-1 text-sm" />
              <NavSection label="Operations">
                <NavItem href="#s8" icon={Boxes} label="Machines" />
                <NavItem href="#s8" icon={BellRing} label="Alerts" />
              </NavSection>
              <NavSection label="Admin">
                <NavItem href="#s8" icon={Users} label="Users" active />
                <NavItem href="#s8" icon={ScrollText} label="Audit log" />
              </NavSection>
            </aside>
            <div className="p-6">
              <p className="pb-3 text-xs text-muted-foreground">Admin / Users</p>
              <PageHeader title="Users" description="3 users" actions={<Button size="sm"><Plus /> New user</Button>} />
              <p className="pt-4 text-xs text-muted-foreground">
                Machines and Alerts appear in the real sidebar only when their milestones ship.
              </p>
            </div>
          </Frame>
        </Section>

        <Section index={9} title="States" note="Every screen has all four. Errors carry the request ID that matches the audit log.">
          <div className="grid gap-4 md:grid-cols-2">
            <Frame label="Loading">
              <div className="space-y-3 p-5">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="flex items-center gap-3">
                    <Skeleton className="h-4 w-1/3" />
                    <Skeleton className="h-4 w-16" />
                    <Skeleton className="ml-auto h-4 w-24" />
                  </div>
                ))}
              </div>
            </Frame>
            <Frame label="Empty">
              <EmptyState icon={ScrollText} title="No audit entries yet" description="Sign-ins and administrative actions appear here as they happen." className="py-8" />
            </Frame>
            <Frame label="Error">
              <ErrorState title="Could not load users" description="The server did not respond." requestId="7734a8a283ee4bbf81835a18c8a54af2" action={<Button variant="outline" size="sm">Try again</Button>} className="py-8" />
            </Frame>
            <Frame label="Forbidden">
              <ForbiddenState className="py-8" />
            </Frame>
          </div>
        </Section>

        <Section index={10} title="Overlays" note="Dialogs for focused tasks, confirmation before anything that cannot be undone, toasts for results.">
          <Frame>
            <div className="p-5">
              <OverlayDemos />
            </div>
          </Frame>
        </Section>

        <Section index={11} title="Data and evidence" note="Preview for later milestones, with sample values. Observed data, model output and AI text never share a style.">
          <Frame label="Readings (M2)">
            <div className="grid grid-cols-2 gap-6 p-5 sm:grid-cols-4">
              <Reading label="Reservoir pressure" value={8.92} unit="bar" digits={2} />
              <Reading label="Oil temperature" value={63.4} unit="°C" />
              <Reading label="Motor current" value={4.71} unit="A" digits={2} />
              <Reading label="Air dryer pressure" value={null} unit="bar" />
            </div>
          </Frame>
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="rounded-md border bg-background">
              <div className="flex items-center gap-2 border-b px-4 py-2.5">
                <Activity className="size-4 text-muted-foreground" />
                <p className="text-sm font-medium">Observed facts</p>
              </div>
              <ul className="space-y-2 p-4 text-sm">
                <li className="flex gap-2"><span className="numeric text-xs text-muted-foreground">E1</span>Reservoir pressure fell below 7.0 bar for 14 min.</li>
                <li className="flex gap-2"><span className="numeric text-xs text-muted-foreground">E2</span>Compressor ran 3.1× longer than the March median.</li>
              </ul>
            </div>
            <div className="rounded-md border border-dashed border-border-strong bg-subtle">
              <div className="flex items-center justify-between border-b border-dashed border-border-strong px-4 py-2.5">
                <p className="text-sm font-medium">Model estimate</p>
                <span className="numeric text-xs text-muted-foreground">isolation-forest v1</span>
              </div>
              <div className="flex items-end gap-6 p-4">
                <Reading label="Anomaly score" value={0.91} unit="" digits={2} />
                <Reading label="Threshold" value={0.8} unit="" digits={2} />
              </div>
            </div>
            <div className="rounded-md border border-generated/30 bg-generated-subtle/60">
              <div className="flex items-center justify-between border-b border-generated/20 px-4 py-2.5">
                <p className="text-sm font-medium">Hypothesis</p>
                <Badge variant="generated"><Sparkles />Generated, not verified</Badge>
              </div>
              <p className="p-4 text-sm">
                The pattern is consistent with an air leak <span className="numeric rounded-xs bg-background px-1 text-xs ring-1 ring-border">E1</span>{" "}
                <span className="numeric rounded-xs bg-background px-1 text-xs ring-1 ring-border">E2</span>. This is not a diagnosis; an inspection is needed to confirm.
              </p>
            </div>
          </div>
        </Section>

        <Section index={12} title="Charts" note="2px lines on a hairline grid. One y-axis per chart. Gaps stay broken. Thresholds are dashed and carry their name and value. Every chart has a table view.">
          <div className="flex items-center gap-2 rounded-md border border-dashed border-border-strong bg-subtle px-3 py-2 text-xs text-muted-foreground">
            <Badge variant="neutral">Sample</Badge>
            Synthetic shapes for design only. Not MetroPT-3 data and not model output.
          </div>
          <SwatchGroup title="Series, in fixed order" tokens={["series-1", "series-2", "series-3", "chart-grid", "chart-axis"]} />
          <ChartDemos />
        </Section>
      </div>
    </div>
  );
}
