// NSGo compatibility shims for the NSH-origin UI sources.
//
// NSGo 0.4.0 omits a few NSH 0.7.0 declarations the copied TSX still names.
// These are type-only aliases: they do not invent runtime behaviour. Where a
// function is missing (currentWindow), it maps to NSGo's Window module, which
// is the same native surface with a different call shape.

import "nsgo";

declare module "nsgo" {
  /** NSH's ref handle to a native view; NSGo refs are opaque command sinks. */
  export interface ViewRef {
    command?: (name: string, args?: unknown) => void;
    /** NSGo's measure is Promise-based, matching NSH. */
    measure: () => Promise<{ bounds: Bounds; pagePosition: Point } | null>;
    animateLayout?: (spec?: unknown) => void;
  }
  export type InputRef = ViewRef & {
    focus: () => void;
    blur?: () => void;
    setText?: (text: string) => void;
  };
  export type ListRef = ViewRef & {
    scrollToIndex: (options: { index: number; animated?: boolean; viewPosition?: number }) => void;
    scrollToOffset?: (offset: number) => void;
    /** NSH's scrollToEnd; NSGo reaches it via scrollToIndex on the last row. */
    scrollToEnd: (options?: { animated?: boolean }) => void;
  };
  export interface WheelEvent {
    deltaX: number;
    deltaY: number;
    /** NSH's single delta; NSGo splits it into deltaX/deltaY. */
    /** NSH wheel delta is a point; NSGo splits it into deltaX/deltaY. */
    delta: { x: number; y: number };
    clientX?: number;
    clientY?: number;
  }
  export interface KeyEvent {
    key: string;
    modifiers?: { shift?: boolean; alt?: boolean; ctrl?: boolean; meta?: boolean };
  }
}

declare module "nsgo/desktop" {
  import type { WindowModule } from "nsgo/desktop";
  /** NSH's currentWindow() returns the window object; NSGo exposes one global Window. */
  export declare function currentWindow(): WindowModule;
}

// NSH-origin components use a broader ViewProps surface than NSGo 0.4.0.
// These are type-only widenings: NSGo ignores props it does not render.
declare module "nsgo" {
  interface ViewProps {
    focusable?: boolean;
    role?: string;
    onKeyDown?: (event: any) => void;
    onTouchStart?: (event: any) => void;
    onTouchMove?: (event: any) => void;
    onTouchEnd?: (event: any) => void;
    onMouseEnter?: (...args: any[]) => any;
    onMouseLeave?: (...args: any[]) => any;
    pointerEvents?: string;
  }
  interface TextProps {
    numberOfLines?: number;
  }
  interface ImageProps {
    src?: any;
    resizeMode?: string;
  }
  interface ViewStyle {
    /** NSH accepts animated nodes in layout props; NSGo types them narrowly. */
    opacity?: any;
    translate?: any;
    scale?: any;
    rotate?: any;
    transform?: any;
    flex?: any;
    width?: any;
    height?: any;
  }
  interface MotionSpec {
    spring?: unknown;
    type?: string;
    damping?: number;
    stiffness?: number;
    mass?: number;
  }
}

declare module "nsgo/base" {
  interface ButtonProps {
    onMouseEnter?: (...args: any[]) => any;
    onMouseLeave?: (...args: any[]) => any;
    hoverStyle?: any;
    focusStyle?: any;
    activeStyle?: any;
    style?: any;
  }
  interface TextViewListItem {
    checked?: boolean;
  }
  interface TextViewProps {
    parse?: (...args: any[]) => any;
  }
}
