import { ModuleGate } from "@/components/dashboard/ModuleGate";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <ModuleGate perm="calendar.view" section="the Calendar">{children}</ModuleGate>;
}
