import { createContext, useContext, useEffect } from 'react';

/** Tells the bookmarks panel that a dialog inside it opened (+1) or closed (-1). */
type ReportDialog = (change: 1 | -1) => void;

/**
 * The bookmarks panel's count of the dialogs open inside it (the delete
 * confirm, the phone's row sheet). Mantine's Drawer and Modal each close on
 * the same Escape, so the panel stops closing on Escape while one is open:
 * Escape then closes only that dialog (QA of #450).
 */
export const PanelDialogsContext = createContext<ReportDialog | null>(null);

/** Counts this dialog as open inside the bookmarks panel while `open` is true. */
export function usePanelDialog(open: boolean) {
  // Only rendered inside the panel, which always provides it.
  const report = useContext(PanelDialogsContext)!;
  useEffect(() => {
    if (!open) return;
    report(1);
    return () => report(-1);
  }, [open, report]);
}
