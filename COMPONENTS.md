# Components

The plugin uses the bb scaffold's React components under components/ui.

- ResourceCollectionPage and ResourceCollectionViewport provide keyboard-accessible tabs and scrollable results.
- ResourceToolbar, ResourceFilterMenu, ResourceSortMenu and ResourceCreateButton provide shared list controls.
- ResourceRow, ResourceMeta, Switch and ResourceOverflowMenu provide row controls. Dialog confirms deletion.
- StatusIcon, StatusLabel and AutomationMenu in views/shared.tsx are shared by views. AutomationMetadataItem pairs an icon with its tooltip and value.

- FailureDetails and RetryTime in views/metadata.tsx show the same recovery information across board and list.
