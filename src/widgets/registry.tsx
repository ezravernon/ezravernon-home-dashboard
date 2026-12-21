"use client";

/**
 * Maps widget types (see catalog.ts) to their React components.
 * To add a widget: add its metadata to catalog.ts and its component here.
 */
import type { ComponentType } from "react";
import type { WidgetProps } from "./types";
import ClockWidget from "./clock/ClockWidget";
import CalendarWidget from "./calendar/CalendarWidget";
import AgendaWidget from "./calendar/AgendaWidget";

export const WIDGET_COMPONENTS: Record<string, ComponentType<WidgetProps>> = {
  clock: ClockWidget,
  calendar: CalendarWidget,
  agenda: AgendaWidget,
};
