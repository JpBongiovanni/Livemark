import { createFileRoute } from "@tanstack/react-router";
import { HelpPage } from "@/components/studio/help-page";

export const Route = createFileRoute("/help")({ component: Help });

function Help() {
  return <HelpPage />;
}
