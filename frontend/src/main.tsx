import { StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { queryClient } from "@/app/query-client";
import { OrgProvider } from "@/app/org";
import { Shell } from "@/app/shell";
import { Welcome } from "@/app/welcome";
import { EnvironmentIndicator } from "@/components/environment-indicator";
// Route-level code splitting (D9): each feature loads when first opened; the shell, providers and shared components are in the entry.
const conversations = () => import("@/features/conversations/workspace");
const reviews = () => import("@/features/reviews/review-queue");
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) => () => load().then((m) => ({ Component: m[name] }));
// Pretendard (self-hosted, OFL-1.1; CSP font-src 'self' on /app only), then the theme.
import "@/assets/fonts/pretendard/pretendard-variable-dynamic-subset.css";
import "@/styles/globals.css";

const router = createBrowserRouter([
  { path: "/", element: <Shell />, errorElement: <p className="p-6">화면을 표시할 수 없습니다. 새로 고친 뒤 다시 시도하세요.</p>, children: [
    // Stage C: shell, Conversation Workspace (1-2), Document & Review Workspace (3), My Workspace and review queues (4), Project Documents
    // and Company Knowledge (5), Team, Sites and Administration (6),
    // Project Overview and the welcome gate (7, rendered by OrgProvider outside the router).
    { index: true, lazy: page(() => import("@/features/home/my-workspace"), "MyWorkspace") },
    { path: "reviews", lazy: page(reviews, "ReviewQueue") },
    { path: "conversations", lazy: page(conversations, "MyConversations") },
    { path: "conversations/new", lazy: page(conversations, "GlobalNew") },
    { path: "projects", lazy: page(() => import("@/features/projects/projects-page"), "ProjectsPage") },
    { path: "p/:projectId/conversations", lazy: page(conversations, "ProjectConversationsLayout"), children: [
      { index: true, lazy: page(conversations, "NewInProject") },
      { path: ":conversationId", lazy: page(conversations, "ConversationRoute") }
    ] },
    { path: "p/:projectId", lazy: page(() => import("@/features/projects/project-overview"), "ProjectOverviewPage") },
    { path: "p/:projectId/overview", lazy: page(() => import("@/features/projects/project-overview"), "ProjectOverviewPage") },
    { path: "p/:projectId/reviews", lazy: page(reviews, "ProjectReviewQueue") },
    { path: "p/:projectId/documents", lazy: page(() => import("@/features/documents/project-documents"), "ProjectDocumentsPage") },
    { path: "p/:projectId/transcripts/:versionId", lazy: page(() => import("@/features/documents/transcript"), "TranscriptPage") },
    { path: "knowledge", lazy: page(() => import("@/features/knowledge/knowledge-page"), "KnowledgePage") },
    { path: "p/:projectId/team", lazy: page(() => import("@/features/team/team-page"), "TeamPage") },
    { path: "p/:projectId/communications", lazy: page(() => import("@/features/records/records"), "CommunicationsPage") },
    { path: "p/:projectId/issues", lazy: page(() => import("@/features/records/operational"), "IssuesPage") },
    { path: "p/:projectId/qa", lazy: page(() => import("@/features/collab/qa"), "QaPage") },
    { path: "p/:projectId/monitoring", lazy: page(() => import("@/features/collab/monitoring"), "MonitoringPage") },
    { path: "p/:projectId/visits/:visitId", lazy: page(() => import("@/features/collab/monitoring"), "VisitPage") },
    { path: "p/:projectId/notes", lazy: page(() => import("@/features/collab/notes"), "NotesPage") },
    { path: "p/:projectId/timeline", lazy: page(() => import("@/features/records/timeline"), "TimelinePage") },
    { path: "admin/members", lazy: page(() => import("@/features/admin/members-page"), "MembersPage") },
    { path: "admin/usage", lazy: page(() => import("@/features/admin/usage-page"), "UsagePage") },
    { path: "admin/audit", lazy: page(() => import("@/features/admin/audit-page"), "AuditPage") },
    { path: "institutions", lazy: page(() => import("@/features/admin/institutions-page"), "InstitutionsPage") },
    { path: "c/:conversationId", lazy: page(conversations, "ConversationRedirect") },
    { path: "p/:projectId/d/:versionId", lazy: page(() => import("@/features/documents/document-workspace"), "DocumentRoute") },
    { path: "foundation", lazy: page(() => import("@/features/foundation/component-check"), "ComponentCheck") },
    { path: "*", element: <p className="p-6 text-muted-foreground">없는 화면입니다.</p> }
  ] }
], { basename: import.meta.env.BASE_URL.replace(/\/$/, "") });

// SD-01: a page restored from the browser's back/forward cache would show its last screen without any access check. The page is served
// with no-store (normally not restorable); if a browser restores it anyway, it is hidden when left and loaded again (fresh checks) on return.
window.addEventListener("pagehide", (e) => { if (e.persisted) document.documentElement.classList.add("mira-suspended"); });
window.addEventListener("pageshow", (e) => { if (e.persisted) window.location.reload(); });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* The page CSP (style-src 'self') blocks inline <style> elements; Base UI then relies on globals.css for the one rule it would inject. */}
    <CSPProvider disableStyleElements>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <EnvironmentIndicator />
          <OrgProvider fallback={(s) => <Welcome {...s} />}>
            <RouterProvider router={router} />
          </OrgProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </CSPProvider>
  </StrictMode>
);
