import { ListIcon } from "lucide-react";
import { useGT } from "gt-react";
import { create } from "zustand";

import { SidebarMenuButton, SidebarMenuItem } from "../components/ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../components/ui/tooltip";

/**
 * Fork: lifts the sidebar's workspace filter, so a thread of another workspace (or one
 * that lost its tab) can be found and opened here. Per window, not persisted.
 */
export const useAllThreadsStore = create<{ readonly showAll: boolean }>(() => ({
  showAll: false,
}));

export function AllThreadsToggle() {
  const gt = useGT();
  const showAll = useAllThreadsStore((state) => state.showAll);
  const label = showAll ? gt`Show this workspace's chats` : gt`Show all chats`;
  return (
    <SidebarMenuItem className="shrink-0">
      <Tooltip>
        <TooltipTrigger
          render={
            <SidebarMenuButton
              aria-label={label}
              aria-pressed={showAll}
              isActive={showAll}
              onClick={() => useAllThreadsStore.setState({ showAll: !showAll })}
              size="icon"
            >
              <ListIcon />
            </SidebarMenuButton>
          }
        />
        <TooltipPopup side="top">{label}</TooltipPopup>
      </Tooltip>
    </SidebarMenuItem>
  );
}
