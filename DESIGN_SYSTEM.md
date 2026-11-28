# Design system

Proposed for visual review in Iteration 01.

| Role | Value |
| --- | --- |
| Canvas / secondary | `#000000` / `#080808` |
| Surface / raised / hover | `#101010` / `#171717` / `#1C1C1C` |
| Border / strong border | `#262626` / `#333333` |
| Text / secondary / muted | `#F5F5F5` / `#A3A3A3` / `#808080` |
| Primary action / text | `#FFFFFF` / `#000000` |

Use installed Helvetica Neue Light (300) for body text and Helvetica Neue Regular (400) for headings, with Helvetica and Arial as fallbacks. Keep the shared Medium (500) weight for control labels. Use the shared typography, spacing, radius, elevation and motion tokens for equivalent controls across every view. Honor reduced motion and verify contrast under actual component states.

Use shared button, icon button, input, select, modal, tooltip, navigation, status and empty-state primitives. Custom dropdowns supply keyboard traversal, search where needed, escape dismissal and focus return. Custom error dialogs identify the failing operation, keep data entered by the user and give a recovery action. Do not use native browser alerts for product workflows.

Home shows provider and session status. Assistant presents conversation with a composer and explicit context attachments. Sessions expose mode and capture controls. History and Knowledge share searchable lists and detail views. Settings expose provider setup, storage, permission state and shortcuts. The floating assistant shares rendering and controls with the full workspace.

## Iteration 01 implementation

The renderer uses one token sheet for text, color, spacing, component dimensions, focus, border, layer and motion values. The Workspace and Components views share button and navigation treatments. The compact assistant and showcase share the same select control. Styled dialog and popover primitives use the Chromium top layer for modality or viewport placement. CSS defines reduced-motion and forced-color variants.

Keep interaction geometry stable. Use opacity and color for page, dialog, dropdown and pressed states. Reserve space for inline feedback and loading controls. Restore focus without scrolling the parent view, and scroll only the dropdown list when revealing its active option.
