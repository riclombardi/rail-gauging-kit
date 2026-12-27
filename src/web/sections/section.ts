// A section of the application: what is opened from the menu on the left (track parameters, settings and, later, the calculation environments and the
// contour library). Each section paints in its own container, which the application hides when switching to another: so it keeps what it was doing.
// Sections are independent of each other.

export interface Section {
  readonly id: string;
  /** Paints the section in its container. Called once. */
  mount(): void;
  /** Removes what the section painted and the listeners it set, so that it can be created again (for example, in another language). */
  unmount(): void;
  /** The section comes into view: it may refresh what it takes from others (for example, the libraries). Optional. */
  onShow?(): void;
  /** Window title while the section is in view. */
  windowTitle(): string;
  /** When closing the application: false if the user decides not to close (for example, because of unsaved changes). */
  canClose(): Promise<boolean>;
}

/** Menu entry: its icon and how the section is created in a container. */
export interface MenuEntry {
  id: string;
  /** Key of the menu text and of the section title. */
  text: string;
  icon: () => SVGSVGElement;
  create: (container: HTMLElement) => Section;
  /** A horizontal line in the menu, below this entry, that separates it from the following ones. */
  separatorAfter?: boolean;
  /** A smaller line below the text of the entry, such as the version of the application. */
  detail?: () => Promise<string>;
}
