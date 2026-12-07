import * as React from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useOverlayController } from "./use-overlay-controller";

/** A panel built on the shared controller. */
function Panel({
  children,
  closeLabel,
  onClose,
  open,
  title
}: {
  children: React.ReactNode;
  closeLabel: string;
  onClose: () => void;
  open: boolean;
  title: string;
}) {
  const { panelRef } = useOverlayController<HTMLDivElement>({
    lockScroll: true,
    onClose,
    open,
    trapFocus: true
  });
  if (!open) return null;
  return (
    <div ref={panelRef} role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label={closeLabel} onClick={onClose} />
      {children}
    </div>
  );
}

function NestedMenus() {
  const [drawer, setDrawer] = React.useState(false);
  const [sheet, setSheet] = React.useState(false);
  return (
    <>
      <button onClick={() => setDrawer(true)}>Open navigation</button>
      <Panel
        open={drawer}
        onClose={() => setDrawer(false)}
        closeLabel="Close navigation"
        title="Navigation"
      >
        <button onClick={() => setSheet(true)}>Choose language</button>
        <a href="/casino">Games</a>
      </Panel>
      <Panel
        open={sheet}
        onClose={() => setSheet(false)}
        closeLabel="Close language"
        title="Language"
      >
        <button>English</button>
        <button>中文</button>
      </Panel>
    </>
  );
}

describe("nested overlays", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    document.body.style.overflow = "";
  });

  it("keeps Tab and Escape in the top layer and restores the parent focus and scroll lock", () => {
    render(<NestedMenus />);
    const trigger = screen.getByRole("button", { name: "Open navigation" });
    trigger.focus();
    fireEvent.click(trigger);
    const language = screen.getByRole("button", { name: "Choose language" });
    language.focus();
    fireEvent.click(language);

    const sheet = screen.getByRole("dialog", { name: "Language" });
    const last = within(sheet).getByRole("button", { name: "中文" });
    const first = within(sheet).getByRole("button", { name: "Close language" });
    last.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(last);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Language" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Navigation" })).toBeDefined();
    expect(document.activeElement).toBe(language);
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(document.body.style.overflow).toBe("");
  });
});
