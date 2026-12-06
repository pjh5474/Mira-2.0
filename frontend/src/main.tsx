import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { CSPProvider } from "@base-ui/react/csp-provider";
import { TooltipProvider } from "@/components/ui/tooltip";
import { queryClient } from "@/app/query-client";
import { OrgProvider } from "@/app/org";
import { Shell } from "@/app/shell";
import { ErrorMessage, Loading } from "@/components/status";
import { WorkspaceCheck } from "@/features/workspace/workspace-check";
import { ConversationCheck } from "@/features/conversations/conversation-check";
import { ComponentCheck } from "@/features/foundation/component-check";
import "@/styles/globals.css";

const router = createBrowserRouter([
  { path: "/", element: <Shell />, errorElement: <p className="p-6">페이지를 표시할 수 없습니다.</p>, children: [
    { index: true, element: <WorkspaceCheck /> },
    { path: "c/:conversationId", element: <ConversationCheck /> },
    { path: "foundation", element: <ComponentCheck /> },
    { path: "*", element: <p className="text-sm text-muted-foreground">없는 화면입니다.</p> }
  ] }
], { basename: import.meta.env.BASE_URL.replace(/\/$/, "") });

function SignedOut({ loading, error }: { loading: boolean; error?: unknown }) {
  return <main className="p-6">{loading ? <Loading /> : error ? <ErrorMessage error={error} /> : <p className="text-sm">이 계정에 연결된 조직이 없습니다. 초대 수락은 기존 화면(/app)에서 합니다.</p>}</main>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {/* The page CSP (style-src 'self') blocks inline <style> elements; Base UI then relies on globals.css for the one rule it would inject. */}
    <CSPProvider disableStyleElements>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          <OrgProvider fallback={(s) => <SignedOut {...s} />}>
            <RouterProvider router={router} />
          </OrgProvider>
        </TooltipProvider>
      </QueryClientProvider>
    </CSPProvider>
  </StrictMode>
);
