import { Button, Modal } from "@max/ui";

import type { CalendarItem } from "@/workspace/calendar/types/calendar.types";
import type { WorkspaceModuleId } from "@/workspace/types/workspace.types";

export interface CalendarItemDetailModalProps {
  item: CalendarItem | null;
  onClose: () => void;
  onOpenModule: (moduleId: WorkspaceModuleId) => void;
}

const KIND_TO_MODULE: Record<CalendarItem["kind"], WorkspaceModuleId> = {
  event: "calendar",
  task: "tasks",
  goal: "goals",
  habit: "habits",
  focus: "focus",
};

const KIND_LABELS: Record<CalendarItem["kind"], string> = {
  event: "Calendar Event",
  task: "Task",
  goal: "Goal Deadline",
  habit: "Habit Schedule",
  focus: "Focus Session",
};

export function CalendarItemDetailModal({
  item,
  onClose,
  onOpenModule,
}: CalendarItemDetailModalProps) {
  if (!item) return null;
  const targetModule = KIND_TO_MODULE[item.kind];

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      size="sm"
      title={item.title}
      description={`${KIND_LABELS[item.kind]} · ${item.date}`}
      footer={
        <>
          <Button type="button" variant="outline" onClick={onClose}>
            Close
          </Button>
          {targetModule !== "calendar" && (
            <Button
              type="button"
              onClick={() => {
                onClose();
                onOpenModule(targetModule);
              }}
            >
              Open in {targetModule.replace("-", " ")}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-2.5 text-xs text-muted-foreground">
        <div>
          <strong className="text-foreground">Schedule:</strong> {item.timeLabel}
        </div>
        <div>
          <strong className="text-foreground">Details:</strong> {item.subtitle}
        </div>
        {item.sourceTask?.description && (
          <p className="rounded-md border border-border bg-background-secondary p-2.5 text-foreground">
            {item.sourceTask.description}
          </p>
        )}
        {item.sourceGoal?.description && (
          <p className="rounded-md border border-border bg-background-secondary p-2.5 text-foreground">
            {item.sourceGoal.description}
          </p>
        )}
        {item.sourceFocus?.notes && (
          <p className="rounded-md border border-border bg-background-secondary p-2.5 text-foreground">
            {item.sourceFocus.notes}
          </p>
        )}
      </div>
    </Modal>
  );
}

