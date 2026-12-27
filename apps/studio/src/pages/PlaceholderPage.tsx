import { Empty, Page } from '../ui/index.js';

export function PlaceholderPage({ title }: { title: string }) {
  return (
    <Page title={title}>
      <Empty>The {title.toLowerCase()} library is not built yet. It is planned for Phase 4B.</Empty>
    </Page>
  );
}
