/**
 * la design system — barrel export
 * Import everything from "@/components/la"
 */

// Button
export { LaButton }          from "./la-button";
export type { LaButtonProps } from "./la-button";

// Responsive Editor (Dialog on tablet+, Drawer on mobile)
export { LaResponsiveEditor } from "./la-responsive-editor";

// Alert Dialog
export {
  LaAlertDialog,
  LaAlertDialogTrigger,
  LaAlertDialogPortal,
  LaAlertDialogOverlay,
  LaAlertDialogContent,
  LaAlertDialogHeader,
  LaAlertDialogFooter,
  LaAlertDialogMedia,
  LaAlertDialogTitle,
  LaAlertDialogDescription,
  LaAlertDialogAction,
  LaAlertDialogCancel,
} from "./la-alert-dialog";

// Input
export { LaInput }           from "./la-input";
export type { LaInputProps, LaInputStatus } from "./la-input";
export { LaTagInput }        from "./la-tag-input";
export type { LaTagInputProps } from "./la-tag-input";
export { LaSearchTextbar }   from "./la-search-textbar";
export type { LaSearchTextbarProps, LaSearchTextbarOption } from "./la-search-textbar";

// Amount
export { LaAmount, formatAmount } from "./la-amount";
export type { LaAmountProps, LaAmountStatus, LaAmountCurrency, LaAmountOption } from "./la-amount";

// Min Max
export { LaMinMax } from "./la-minmax";
export type { LaMinMaxProps, LaMinMaxValue } from "./la-minmax";

// Field
export { LaField, LaFieldGroup } from "./la-field";
export type { LaFieldProps }      from "./la-field";

// Badge
export { LaBadge }           from "./la-badge";
export type { LaBadgeProps }  from "./la-badge";

// Chip (dismissible filter pill)
export { LaChip, LaFilterChipStrip } from "./la-chip";
export type { LaChipProps, LaFilterChipStripProps, FilterItem } from "./la-chip";

// Card
export { LaCard } from "./la-card";
export type { LaCardProps } from "./la-card";

// Separator
export { LaSeparator }       from "./la-separator";
export type { LaSeparatorProps } from "./la-separator";

// Tabs
export { LaTabs, LaTabsList, LaTabsTrigger, LaTabsContent } from "./la-tabs";
export type { LaTabsTriggerProps } from "./la-tabs";

// Text
export { LaText }            from "./la-text";
export type { LaTextProps }   from "./la-text";

// Select
export { LaSelect }           from "./la-select";
export type { LaSelectProps, LaSelectStatus } from "./la-select";

// List Select (pick-one list primitive)
export { LaListSelect } from "./la-list-select";
export type { LaListSelectProps, LaListSelectOption, LaListSelectOptionGroup } from "./la-list-select";

// Responsive Select
export { LaSelectResponsive } from "./la-select-responsive";
export type { LaSelectResponsiveProps } from "./la-select-responsive";

// Radio
export { LaRadio }            from "./la-radio";
export type { LaRadioProps, LaRadioStatus } from "./la-radio";

// Section
export { default as LaSection } from "./la-section";
export { default as LaTokenRow } from "./la-token-row";

// Textarea
export { LaTextarea } from "./la-textarea";
export type { LaTextareaProps, LaTextareaStatus } from "./la-textarea";

// Switch
export { LaSwitch } from "./la-switch";
export type { LaSwitchProps } from "./la-switch";

// Skeleton
export { LaSkeleton } from "./la-skeleton";
export type { LaSkeletonProps } from "./la-skeleton";

// Avatar
export { LaAvatar } from "./la-avatar";
export type { LaAvatarProps } from "./la-avatar";
